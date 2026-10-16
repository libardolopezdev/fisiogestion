import { SCHEMA, TableName, db } from "./db";
import { decrypt } from "./crypto";
import {
  computeClinicalIntegrityHash,
  decryptDocument,
  canonicalJsonStringify,
} from "./e2eeCrypto";
import { getOperationalDek } from "./cryptoSession";
import { verifyEvaluationIntegrity, verifyEncounterIntegrity } from "./draftSecurity";

export interface Phase0Diagnostics {
  tableCounts: Record<TableName, number>;
  totalRecords: number;
  allIdsAreUuid: boolean;
  invalidIdCount: number;
  maxDocBytes: number;
  maxDocTable: string;
  maxDocPctOf1MiB: string;
  verifiedAt: string;
}

export interface LiveParitySummary {
  totalLiveCompared: number;
  matchedHashes: number;
  mismatchedHashes: number;
  parity100Pct: boolean;
}

export interface Phase0BackupEnvelope {
  format: "fgenc";
  v: 1;
  algorithm: "PBKDF2-SHA256/AES-GCM-256";
  iterations: number;
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  created_at: string;
  diagnostics: Phase0Diagnostics;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AAD_PHASE0 = new TextEncoder().encode("fisiogestion-phase0-backup");
const MIN_ITERATIONS = 600000;

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    const b = bytes[i];
    if (typeof b === "number") {
      binary += String.fromCharCode(b);
    }
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export { canonicalJsonStringify };

export async function computeSha256Hex(text: string): Promise<string> {
  const buffer = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Recopila todos los datos de IndexedDB, los descifra en memoria con la clave actual,
 * genera métricas diagnósticas (sin revelar datos de pacientes), y re-cifra el archivo
 * completo con una contraseña provista por el usuario usando PBKDF2 (>= 600.000) y AES-GCM.
 * Exige confirmar la contraseña para evitar errores tipográficos en el respaldo.
 */
export async function createPhase0Backup(
  password: string,
  confirmPassword?: string,
): Promise<{
  blob: Blob;
  fileName: string;
  jsonText: string;
  diagnostics: Phase0Diagnostics;
}> {
  if (!password || password.length < 8) {
    throw new Error("La contraseña de respaldo debe tener al menos 8 caracteres.");
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    throw new Error("Las contraseñas de respaldo no coinciden.");
  }
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API no está disponible en este entorno.");
  }

  const tableNames = Object.keys(SCHEMA) as TableName[];
  const tableCounts: Record<TableName, number> = {} as any;
  const decryptedDump: Record<TableName, unknown[]> = {} as any;

  let totalRecords = 0;
  let invalidIdCount = 0;
  let maxDocBytes = 0;
  let maxDocTable = "";

  let dek: CryptoKey | null = null;
  try {
    dek = getOperationalDek();
  } catch {
    dek = null;
  }

  for (const t of tableNames) {
    const rawRows = (await db().table(t).toArray()) as Array<
      { id: string; data?: string; cipher_text?: string; iv?: string } & Record<string, unknown>
    >;
    tableCounts[t] = rawRows.length;
    totalRecords += rawRows.length;
    const records: unknown[] = [];

    for (const r of rawRows) {
      // Validar formato UUID en id
      if (!UUID_REGEX.test(r.id)) {
        invalidIdCount++;
      }
      // Validar claves foráneas indexadas si existen
      const fkFields = ["patient_id", "plan_id", "appointment_id", "encounter_id"];
      for (const fk of fkFields) {
        const val = r[fk];
        if (typeof val === "string" && val.length > 0 && !UUID_REGEX.test(val)) {
          invalidIdCount++;
        }
      }

      // Descifrar el registro en memoria
      let plainObj: Record<string, unknown>;
      if (r.cipher_text && r.iv) {
        if (!dek) {
          throw new Error(
            "Bóveda criptográfica bloqueada: ingrese su contraseña maestra para generar el respaldo.",
          );
        }
        plainObj = await decryptDocument<Record<string, unknown>>(
          dek,
          t,
          r.id,
          { cipher_text: r.cipher_text, iv: r.iv, v: 1 },
          r,
        );
      } else if (r.data) {
        plainObj = decrypt<Record<string, unknown>>(r.data);
      } else {
        plainObj = r as Record<string, unknown>;
      }
      records.push(plainObj);

      // Medir tamaño del documento en bytes
      const docBytes = new TextEncoder().encode(JSON.stringify(plainObj)).length;
      if (docBytes > maxDocBytes) {
        maxDocBytes = docBytes;
        maxDocTable = t;
      }
    }

    decryptedDump[t] = records;
  }

  const ONE_MIB = 1048576;
  const maxDocPct = ((maxDocBytes / ONE_MIB) * 100).toFixed(2) + "%";

  const diagnostics: Phase0Diagnostics = {
    tableCounts,
    totalRecords,
    allIdsAreUuid: invalidIdCount === 0,
    invalidIdCount,
    maxDocBytes,
    maxDocTable: maxDocTable || "ninguna",
    maxDocPctOf1MiB: maxDocPct,
    verifiedAt: new Date().toISOString(),
  };

  const payload = {
    app: "FisioGestion",
    version: 1,
    exported_at: diagnostics.verifiedAt,
    tables: decryptedDump,
  };

  const plaintextBytes = new TextEncoder().encode(JSON.stringify(payload));

  // Generar sal criptográfica e IV
  const salt = window.crypto.getRandomValues(new Uint8Array(32));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  // Derivar clave de respaldo PBKDF2 (600.000 iteraciones)
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  const backupKey = await window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: MIN_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );

  // Cifrar con AES-GCM y AAD
  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: AAD_PHASE0,
    },
    backupKey,
    plaintextBytes,
  );

  const envelope: Phase0BackupEnvelope = {
    format: "fgenc",
    v: 1,
    algorithm: "PBKDF2-SHA256/AES-GCM-256",
    iterations: MIN_ITERATIONS,
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(ciphertextBuffer),
    created_at: diagnostics.verifiedAt,
    diagnostics,
  };

  const jsonText = JSON.stringify(envelope, null, 2);
  const blob = new Blob([jsonText], { type: "application/json" });
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `fisiogestion-fase0-respaldo-cifrado-${dateStr}.fgenc`;

  recordFgencBackupTimestamp(diagnostics.verifiedAt);

  return { blob, fileName, jsonText, diagnostics };
}

export const FGENC_LAST_BACKUP_KEY = "fg_last_fgenc_backup";

/**
 * Registra la fecha/hora en que se generó un respaldo .fgenc en localStorage
 * y notifica a la aplicación mediante el evento personalizado "fg-fgenc-backup".
 */
export function recordFgencBackupTimestamp(isoString: string = new Date().toISOString()): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(FGENC_LAST_BACKUP_KEY, isoString);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("fg-fgenc-backup"));
    }
  }
}

/**
 * Obtiene la fecha/hora en formato ISO del último respaldo .fgenc generado, o null si nunca se ha hecho.
 */
export function getLastFgencBackup(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(FGENC_LAST_BACKUP_KEY);
}

/**
 * Determina si han pasado más de 24 horas desde el último respaldo .fgenc
 * (o si nunca se ha generado ninguno).
 */
export function isFgencBackupStale(): boolean {
  const last = getLastFgencBackup();
  if (!last) return true;
  const lastTime = new Date(last).getTime();
  if (isNaN(lastTime)) return true;
  const elapsedMs = Date.now() - lastTime;
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  return elapsedMs > TWENTY_FOUR_HOURS_MS;
}

/**
 * Solicita almacenamiento persistente al navegador usando navigator.storage.persist().
 * Evita que el navegador elimine la base IndexedDB "fisiogestion" bajo presión de espacio en disco.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.storage &&
    typeof navigator.storage.persist === "function"
  ) {
    try {
      const isAlreadyPersisted =
        typeof navigator.storage.persisted === "function"
          ? await navigator.storage.persisted()
          : false;

      if (isAlreadyPersisted) {
        return true;
      }

      return await navigator.storage.persist();
    } catch (err) {
      console.warn("No se pudo solicitar almacenamiento persistente:", err);
      return false;
    }
  }
  return false;
}

/**
 * Prueba de restauración en memoria (Sandbox aislado).
 * Descifra el archivo .fgenc en memoria, verifica su integridad estructural y de tablas,
 * y realiza una comparación estricta de conteo y HASH (SHA-256 canónico) por registro contra
 * la base viva en IndexedDB en modo SOLO LECTURA.
 * SIN escribir jamás en la base IndexedDB "fisiogestion".
 */
export async function testRestoreBackupInMemory(
  fileContent: string,
  password: string,
): Promise<{
  success: boolean;
  diagnostics: Phase0Diagnostics;
  verifiedTableCounts: Record<string, number>;
  totalVerifiedRecords: number;
  liveParity: LiveParitySummary;
}> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API no disponible.");
  }

  let envelope: Phase0BackupEnvelope;
  try {
    envelope = JSON.parse(fileContent);
  } catch {
    throw new Error("El archivo no es un formato JSON válido.");
  }

  if (envelope.format !== "fgenc" || envelope.v !== 1) {
    throw new Error("Formato de archivo inválido: se esperaba un archivo .fgenc v1.");
  }

  if (!envelope.iterations || envelope.iterations < MIN_ITERATIONS) {
    throw new Error(
      `Parámetros inseguros: el archivo requiere al menos ${MIN_ITERATIONS} iteraciones.`,
    );
  }

  const salt = base64ToBuffer(envelope.salt);
  const iv = base64ToBuffer(envelope.iv);
  const ciphertext = base64ToBuffer(envelope.ciphertext);

  // Derivar clave con la contraseña proporcionada
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  const backupKey = await window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: envelope.iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: AAD_PHASE0,
      },
      backupKey,
      ciphertext,
    );
  } catch {
    throw new Error("Error al descifrar el respaldo: contraseña incorrecta o archivo corrupto.");
  }

  const decryptedText = new TextDecoder().decode(decryptedBuffer);
  const parsed = JSON.parse(decryptedText);

  if (!parsed.tables || typeof parsed.tables !== "object") {
    throw new Error("El contenido descifrado no contiene la estructura de tablas esperada.");
  }

  const verifiedTableCounts: Record<string, number> = {};
  let totalVerified = 0;
  let totalLiveCompared = 0;
  let matchedHashes = 0;
  let mismatchedHashes = 0;

  // Comparación contra la base viva en SOLO LECTURA
  for (const t of Object.keys(SCHEMA) as TableName[]) {
    const backupList = (parsed.tables[t] ?? []) as Array<{ id: string } & Record<string, unknown>>;
    if (!Array.isArray(backupList)) {
      throw new Error(`La tabla ${t} no se encuentra en el volcado descifrado.`);
    }
    verifiedTableCounts[t] = backupList.length;
    totalVerified += backupList.length;

    let liveDek: CryptoKey | null = null;
    try {
      liveDek = getOperationalDek();
    } catch {
      liveDek = null;
    }

    // Leer registros vivos de IndexedDB (SOLO LECTURA)
    const liveRawRows = (await db().table(t).toArray()) as Array<
      { id: string; data?: string; cipher_text?: string; iv?: string } & Record<string, unknown>
    >;
    const liveHashMap = new Map<string, string>();

    for (const liveRow of liveRawRows) {
      let plainLive: Record<string, unknown>;
      if (liveRow.cipher_text && liveRow.iv) {
        if (liveDek) {
          plainLive = await decryptDocument<Record<string, unknown>>(
            liveDek,
            t,
            liveRow.id,
            { cipher_text: liveRow.cipher_text, iv: liveRow.iv, v: 1 },
            liveRow,
          );
        } else {
          plainLive = liveRow;
        }
      } else if (liveRow.data) {
        plainLive = decrypt<Record<string, unknown>>(liveRow.data);
      } else {
        plainLive = liveRow;
      }
      const liveHash = await computeSha256Hex(canonicalJsonStringify(plainLive));
      liveHashMap.set(liveRow.id, liveHash);
    }

    for (const backupItem of backupList) {
      totalLiveCompared++;
      const backupHash = await computeSha256Hex(canonicalJsonStringify(backupItem));
      const expectedLiveHash = liveHashMap.get(backupItem.id);

      if (expectedLiveHash && expectedLiveHash === backupHash) {
        matchedHashes++;
      } else {
        mismatchedHashes++;
      }
    }
  }

  const liveParity: LiveParitySummary = {
    totalLiveCompared,
    matchedHashes,
    mismatchedHashes,
    parity100Pct: mismatchedHashes === 0 && matchedHashes === totalLiveCompared,
  };

  return {
    success: true,
    diagnostics: envelope.diagnostics,
    verifiedTableCounts,
    totalVerifiedRecords: totalVerified,
    liveParity,
  };
}

/**
 * Verificación de solo lectura sobre la base local IndexedDB "fisiogestion":
 * Recalcula el integrity_hash de cada registro firmado en evaluations y encounters
 * usando la función clínica existente y compara con el hash guardado.
 * Retorna un reporte numérico estricto ("N de N registros firmados coinciden"),
 * sin revelar ningún contenido de pacientes.
 */
export async function verifyLocalSignedRecordsIntegrity(): Promise<{
  totalSignedRecords: number;
  matchingSignedRecords: number;
  evaluationsSummary: { totalSigned: number; matching: number };
  encountersSummary: { totalSigned: number; matching: number };
  message: string;
}> {
  let liveDek: CryptoKey | null = null;
  try {
    liveDek = getOperationalDek();
  } catch {
    liveDek = null;
  }

  // Registros firmados y cifrados que no se pueden leer porque la bóveda está bloqueada.
  let lockedUnreadable = 0;

  const evalRows = (await db().table("evaluations").toArray()) as Array<
    { id: string; data?: string; cipher_text?: string; iv?: string } & Record<string, unknown>
  >;
  let totalSignedEvals = 0;
  let matchingEvals = 0;

  for (const r of evalRows) {
    let plain: any;
    let decryptFailed = false;
    if (r.cipher_text && r.iv) {
      if (liveDek) {
        try {
          plain = await decryptDocument<any>(
            liveDek,
            "evaluations",
            r.id,
            { cipher_text: r.cipher_text, iv: r.iv, v: 1 },
            r,
          );
        } catch {
          decryptFailed = true;
          plain = r;
        }
      } else {
        if (r.is_locked && r.integrity_hash) lockedUnreadable++;
        continue;
      }
    } else if (r.data) {
      plain = decrypt<any>(r.data);
    } else {
      plain = r;
    }

    if (plain?.is_locked && plain?.integrity_hash) {
      totalSignedEvals++;
      if (!decryptFailed) {
        const check = await verifyEvaluationIntegrity(plain);
        if (check.verified) {
          matchingEvals++;
        }
      }
    }
  }

  const encRows = (await db().table("encounters").toArray()) as Array<
    { id: string; data?: string; cipher_text?: string; iv?: string } & Record<string, unknown>
  >;
  let totalSignedEncs = 0;
  let matchingEncs = 0;

  for (const r of encRows) {
    let plain: any;
    let decryptFailed = false;
    if (r.cipher_text && r.iv) {
      if (liveDek) {
        try {
          plain = await decryptDocument<any>(
            liveDek,
            "encounters",
            r.id,
            { cipher_text: r.cipher_text, iv: r.iv, v: 1 },
            r,
          );
        } catch {
          decryptFailed = true;
          plain = r;
        }
      } else {
        if (r.is_locked && r.integrity_hash) lockedUnreadable++;
        continue;
      }
    } else if (r.data) {
      plain = decrypt<any>(r.data);
    } else {
      plain = r;
    }

    if (plain?.is_locked && plain?.integrity_hash) {
      totalSignedEncs++;
      if (!decryptFailed) {
        const check = await verifyEncounterIntegrity(plain);
        if (check.verified) {
          matchingEncs++;
        }
      }
    }
  }

  const totalSigned = totalSignedEvals + totalSignedEncs;
  const matchingSigned = matchingEvals + matchingEncs;
  const message =
    lockedUnreadable > 0
      ? `${lockedUnreadable} registro(s) firmado(s) cifrado(s) no se pudieron verificar: desbloquea la bóveda e inténtalo de nuevo. ${matchingSigned} de ${totalSigned} coinciden entre los verificables`
      : `${matchingSigned} de ${totalSigned} coinciden`;

  return {
    totalSignedRecords: totalSigned,
    matchingSignedRecords: matchingSigned,
    evaluationsSummary: { totalSigned: totalSignedEvals, matching: matchingEvals },
    encountersSummary: { totalSigned: totalSignedEncs, matching: matchingEncs },
    message,
  };
}
