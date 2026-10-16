import type { Evaluation, Encounter } from "./types";

const DB_NAME = "fg_crypto_store";
const STORE_NAME = "session_keys";
const KEY_RECORD_ID = "active_draft_cryptokey";
const MAX_DRAFT_AGE_MS = 24 * 60 * 60 * 1000; // 24 horas

let cachedCryptoKey: CryptoKey | null = null;

/**
 * Abre o inicializa la base de datos IndexedDB para almacenar la CryptoKey no exportable.
 */
function openCryptoDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB no disponible"));
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error abriendo IndexedDB de seguridad"));
  });
}

/**
 * Obtiene o genera una CryptoKey AES-GCM nativa de WebCrypto NO EXPORTABLE (extractable: false).
 * La clave reside en la memoria segura del motor criptográfico del navegador y en el almacén IndexedDB
 * (mediante Structured Clone nativo), sin exponer jamás sus bytes planos a JavaScript ni a sessionStorage.
 */
export async function getDraftCryptoKey(): Promise<CryptoKey | null> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) return null;
  if (cachedCryptoKey) return cachedCryptoKey;

  try {
    const db = await openCryptoDB();
    const existingKey = await new Promise<CryptoKey | undefined>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(KEY_RECORD_ID);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => resolve(undefined);
    });

    if (existingKey) {
      cachedCryptoKey = existingKey;
      return existingKey;
    }

    // Generar CryptoKey AES-GCM con extractable: false
    const newKey = await window.crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false, // NO EXPORTABLE: ningún script ni extensión puede extraer los bytes
      ["encrypt", "decrypt"],
    );

    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(newKey, KEY_RECORD_ID);
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });

    cachedCryptoKey = newKey;
    return newKey;
  } catch (err) {
    console.error("Error al obtener/generar CryptoKey no exportable:", err);
    return null;
  }
}

/**
 * Destruye la CryptoKey tanto de la memoria activa como del almacenamiento interno.
 */
export async function destroyDraftSessionKey(): Promise<void> {
  cachedCryptoKey = null;
  if (typeof window === "undefined" || !window.indexedDB) return;
  try {
    const db = await openCryptoDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(KEY_RECORD_ID);
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });
  } catch (err) {
    console.warn("Error destruyendo CryptoKey:", err);
  }
}

interface EncryptedDraftEnvelope {
  v: "webcrypto-aes-gcm";
  iv: number[];
  ct: number[];
  savedAt: number;
}

/**
 * Guarda un borrador cifrado con la CryptoKey no exportable (AES-GCM 256).
 */
export async function saveEncryptedDraft<T>(key: string, data: T): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const cryptoKey = await getDraftCryptoKey();
    if (!cryptoKey || !window.crypto || !window.crypto.subtle) return;

    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const rawPayload = JSON.stringify({ payload: data, savedAt: Date.now() });
    const encodedData = new TextEncoder().encode(rawPayload);

    const cipherBuffer = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      encodedData,
    );

    const envelope: EncryptedDraftEnvelope = {
      v: "webcrypto-aes-gcm",
      iv: Array.from(iv),
      ct: Array.from(new Uint8Array(cipherBuffer)),
      savedAt: Date.now(),
    };

    localStorage.setItem(key, JSON.stringify(envelope));
  } catch (err) {
    console.error("Error cifrando borrador con WebCrypto:", err);
  }
}

/**
 * Carga y descifra un borrador. Si caducó (> 24h), no se puede descifrar o es inválido,
 * lo elimina de localStorage y devuelve null.
 */
export async function loadEncryptedDraft<T>(key: string): Promise<T | null> {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(key);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<EncryptedDraftEnvelope>;
    if (
      parsed.v !== "webcrypto-aes-gcm" ||
      !Array.isArray(parsed.iv) ||
      !Array.isArray(parsed.ct)
    ) {
      // Formato antiguo o texto plano sin cifrar -> eliminar inmediatamente
      localStorage.removeItem(key);
      return null;
    }

    if (typeof parsed.savedAt === "number" && Date.now() - parsed.savedAt > MAX_DRAFT_AGE_MS) {
      // Caducado (>24 horas) -> eliminar
      localStorage.removeItem(key);
      return null;
    }

    const cryptoKey = await getDraftCryptoKey();
    if (!cryptoKey || !window.crypto || !window.crypto.subtle) {
      localStorage.removeItem(key);
      return null;
    }

    const iv = new Uint8Array(parsed.iv);
    const ct = new Uint8Array(parsed.ct);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      cryptoKey,
      ct,
    );

    const decryptedText = new TextDecoder().decode(decryptedBuffer);
    const content = JSON.parse(decryptedText) as { payload: T };
    return content.payload;
  } catch (err) {
    // Si no se puede descifrar (clave destruida o sesión caducada), eliminar por seguridad
    console.warn(`Borrador ${key} no se pudo descifrar. Eliminando.`);
    localStorage.removeItem(key);
    return null;
  }
}

/**
 * Elimina un borrador específico de localStorage.
 */
export function removeEncryptedDraft(key: string): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(key);
}

/**
 * Elimina todos los borradores en localStorage (fg_draft_*)
 */
export function purgeAllDrafts(): void {
  if (typeof window === "undefined") return;
  const toDelete: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (
      k &&
      (k.startsWith("fg_draft_eval_") || k.startsWith("fg_draft_enc_") || k.startsWith("fg_draft_"))
    ) {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) {
    localStorage.removeItem(k);
  }
}

/**
 * Al iniciar la app: busca borradores y elimina cualquier borrador que no se pueda descifrar
 * (o que esté en texto plano antiguo o haya expirado).
 */
export async function purgeUndecryptableDrafts(): Promise<void> {
  if (typeof window === "undefined") return;
  const draftKeys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (
      k &&
      (k.startsWith("fg_draft_eval_") || k.startsWith("fg_draft_enc_") || k.startsWith("fg_draft_"))
    ) {
      draftKeys.push(k);
    }
  }

  for (const k of draftKeys) {
    try {
      const res = await loadEncryptedDraft(k);
      if (!res) {
        // loadEncryptedDraft ya elimina si no se puede descifrar
        localStorage.removeItem(k);
      }
    } catch {
      localStorage.removeItem(k);
    }
  }
}

// Ejecutar limpieza al iniciar
if (typeof window !== "undefined") {
  purgeUndecryptableDrafts().catch(() => { });
}

/**
 * Serialización canónica determinista: ordena recursivamente todas las claves de objetos,
 * formatea arrays de manera canónica y maneja tipos primitivos de forma consistente.
 * Omite propiedades con valor `undefined` alineándose estrictamente con la especificación JSON.
 */
export function canonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj) ?? "null";
  }
  if (Array.isArray(obj)) {
    return (
      "[" +
      obj.map((item) => (item === undefined ? "null" : canonicalStringify(item))).join(",") +
      "]"
    );
  }
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(rec[k])}`);
  return "{" + entries.join(",") + "}";
}

export const canonicalJsonStringify = canonicalStringify;

function getSubtleCrypto(): SubtleCrypto | null {
  if (typeof window !== "undefined" && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle;
  }
  if (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
}

/**
 * Serializador canónico heredado: conserva el comportamiento previo donde las propiedades
 * con valor `undefined` se serializaban como `"\"clave\":undefined"` mediante interpolación de cadenas.
 * Se utiliza EXCLUSIVAMENTE como fallback en la ruta de verificación heredada de evaluaciones previas.
 */
function legacyCanonicalStringify(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map((item) => legacyCanonicalStringify(item)).join(",") + "]";
  }
  const rec = obj as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${legacyCanonicalStringify(rec[k])}`);
  return "{" + entries.join(",") + "}";
}

/**
 * Lista fija y explícita de claves que estaban presentes con valor `undefined` en memoria
 * al momento de firmar evaluaciones en la versión previa de Clinical.tsx (líneas 209-258).
 *
 * En dicha versión, el formulario creaba explícitamente estas 41 claves de antecedentes leyendo
 * de `data.*` (las cuales quedaban en undefined si el usuario no las completaba) y agregaba
 * `downton_score: undefined` para evaluaciones distintas de "Fisioterapia_General".
 *
 * El serializador canónico previo incluía `"clave":undefined`, pero al guardarse en Firestore y Dexie
 * JSON.stringify las omitía silenciosamente. Esta constante permite verificar la autenticidad
 * inalterada de documentos firmados bajo dicha versión previa, sin recalcular ni mutar ningún dato.
 */
export const LEGACY_SNAPSHOT_UNDEFINED_KEYS = [
  "ant_personales",
  "ant_personales_ninguno",
  "ant_quirurgicos",
  "ant_quirurgicos_ninguno",
  "ant_alergicos",
  "ant_alergicos_ninguno",
  "ant_farmacologicos",
  "ant_farmacologicos_ninguno",
  "peso",
  "talla",
  "imc",
  "obs_aplica",
  "obs_embarazo_actual",
  "obs_partos",
  "obs_cesareas",
  "obs_abortos",
  "obs_gestaciones",
  "obs_forceps",
  "obs_forceps_detalle",
  "obs_episiotomia",
  "obs_episiotomia_detalle",
  "obs_menarca",
  "obs_ciclo_dias",
  "obs_fum",
  "obs_fum_no_aplica",
  "obs_anticonceptivos",
  "obs_anticonceptivo_otro",
  "obs_observaciones",
  "inf_aplica",
  "inf_tipo_parto",
  "inf_a_termino",
  "inf_peso_nacer",
  "inf_talla_nacer",
  "inf_complicaciones",
  "inf_enuresis",
  "inf_infecciones",
  "inf_cirugias",
  "inf_control_esfinteres",
  "inf_observaciones",
  "ant_obstetricos",
  "ant_infantiles",
] as const;

/**
 * Reconstruye la estructura de datos clínicos tal como existía en memoria en la versión previa
 * al firmar en Clinical.tsx (líneas 254-258), inyectando ÚNICAMENTE las claves fijas que estaban
 * en undefined si no están presentes en el documento descifrado.
 */
export function reconstructLegacyEvaluationData(clinicalData: unknown): Record<string, unknown> {
  const clinical = (clinicalData && typeof clinicalData === "object" ? clinicalData : {}) as Record<
    string,
    unknown
  >;
  const snapshot = (
    clinical["antecedentes_snapshot"] && typeof clinical["antecedentes_snapshot"] === "object"
      ? clinical["antecedentes_snapshot"]
      : {}
  ) as Record<string, unknown>;

  const legacySnapshot: Record<string, unknown> = { ...snapshot };
  for (const k of LEGACY_SNAPSHOT_UNDEFINED_KEYS) {
    if (!(k in snapshot)) legacySnapshot[k] = undefined;
  }

  const legacyClinical: Record<string, unknown> = {
    ...clinical,
    downton_score: "downton_score" in clinical ? clinical["downton_score"] : undefined,
  };

  if ("antecedentes_snapshot" in clinical || Object.keys(snapshot).length > 0) {
    legacyClinical["antecedentes_snapshot"] = legacySnapshot;
  }

  return legacyClinical;
}

/**
 * Calcula el hash heredado para evaluaciones previas reconstruyendo la lista fija de claves undefined
 */
export async function computeLegacyEvaluationIntegrityHash(payload: {
  id: string;
  patient_id: string;
  date: string;
  type: string;
  clinical_data: unknown;
  signed_at: string | null;
  signed_by?: string | undefined;
}): Promise<string> {
  const legacyData = reconstructLegacyEvaluationData(payload.clinical_data);
  const legacyPayload = {
    ...payload,
    clinical_data: legacyData,
  };
  const canonical = legacyCanonicalStringify(legacyPayload);
  const msgUint8 = new TextEncoder().encode(canonical);
  const subtle = getSubtleCrypto();

  if (subtle) {
    const hashBuffer = await subtle.digest("SHA-256", msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  let hash = 0;
  for (let i = 0; i < canonical.length; i++) {
    hash = (hash << 5) - hash + canonical.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(64, "0");
}

/**
 * Calcula el hash SHA-256 canónico del contenido firmado de una evaluación.
 * Omite propiedades undefined garantizando coincidencia antes y después de persistir.
 */
export async function computeIntegrityHash(payload: {
  id: string;
  patient_id: string;
  date: string;
  type: string;
  clinical_data: unknown;
  signed_at: string | null;
  signed_by?: string | undefined;
}): Promise<string> {
  const canonical = canonicalStringify(payload);
  const msgUint8 = new TextEncoder().encode(canonical);
  const subtle = getSubtleCrypto();

  if (subtle) {
    const hashBuffer = await subtle.digest("SHA-256", msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Fallback seguro
  let hash = 0;
  for (let i = 0; i < canonical.length; i++) {
    hash = (hash << 5) - hash + canonical.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(64, "0");
}

/**
 * Verifica la integridad del registro firmado de una evaluación.
 * 1. Ejecuta primero la verificación estándar canónica.
 * 2. Solo si falla, intenta la verificación heredada con la lista fija de claves undefined.
 * 3. Si el contenido fue manipulado en cualquier campo, falla en ambas rutas.
 */
export async function verifyEvaluationIntegrity(ev: Evaluation): Promise<{
  verified: boolean;
  isLegacy: boolean;
}> {
  const customEv = ev as Evaluation & {
    integrity_hash?: string;
    signed_by?: string;
  };

  if (!ev.signed_at || !customEv.integrity_hash) {
    return { verified: true, isLegacy: true };
  }

  try {
    // 1. Verificación estándar canónica (sin claves undefined)
    const expectedHash = await computeIntegrityHash({
      id: ev.id,
      patient_id: ev.patient_id,
      date: ev.date,
      type: ev.type,
      clinical_data: ev.clinical_data,
      signed_at: ev.signed_at,
      signed_by: customEv.signed_by,
    });

    if (expectedHash === customEv.integrity_hash) {
      return {
        verified: true,
        isLegacy: false,
      };
    }

    // 2. Verificación heredada: solo se intenta si el hash estándar falla
    const legacyHash = await computeLegacyEvaluationIntegrityHash({
      id: ev.id,
      patient_id: ev.patient_id,
      date: ev.date,
      type: ev.type,
      clinical_data: ev.clinical_data,
      signed_at: ev.signed_at,
      signed_by: customEv.signed_by,
    });

    if (legacyHash === customEv.integrity_hash) {
      return {
        verified: true,
        isLegacy: true,
      };
    }

    return { verified: false, isLegacy: false };
  } catch {
    return { verified: false, isLegacy: false };
  }
}

/**
 * Calcula el hash SHA-256 canónico de una evolución firmada (encounters).
 */
export async function computeEncounterIntegrityHash(payload: {
  id: string;
  patient_id: string;
  appointment_id?: string | null;
  date: string;
  eva_pain_score: number;
  quick_observations: string[];
  free_note: string;
  signed_at: string | null;
}): Promise<string> {
  const canonical = canonicalStringify({
    id: payload.id,
    patient_id: payload.patient_id,
    appointment_id: payload.appointment_id || "",
    date: payload.date,
    eva_pain_score: payload.eva_pain_score,
    quick_observations: payload.quick_observations,
    free_note: payload.free_note,
    signed_at: payload.signed_at,
  });
  const msgUint8 = new TextEncoder().encode(canonical);
  const subtle = getSubtleCrypto();

  if (subtle) {
    const hashBuffer = await subtle.digest("SHA-256", msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  let hash = 0;
  for (let i = 0; i < canonical.length; i++) {
    hash = (hash << 5) - hash + canonical.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(64, "0");
}

/**
 * Verifica la integridad del registro firmado de una evolución (encounters).
 */
export async function verifyEncounterIntegrity(en: Encounter): Promise<{
  verified: boolean;
  isLegacy: boolean;
}> {
  const customEn = en as Encounter & {
    integrity_hash?: string | null;
    signed_by?: string | null;
  };

  if (!en.signed_at || !customEn.integrity_hash) {
    return { verified: true, isLegacy: true };
  }

  try {
    // 1. Verificación canónica estándar de evolución
    const expectedHash = await computeEncounterIntegrityHash({
      id: en.id,
      patient_id: en.patient_id,
      appointment_id: en.appointment_id,
      date: en.date,
      eva_pain_score: en.eva_pain_score,
      quick_observations: en.quick_observations,
      free_note: en.free_note,
      signed_at: en.signed_at,
    });

    if (expectedHash === customEn.integrity_hash) {
      return { verified: true, isLegacy: false };
    }

    // 2. Ruta heredada de evolución: si fue firmada con formato computeClinicalIntegrityHash
    const legacyHash = await computeIntegrityHash({
      id: en.id,
      patient_id: en.patient_id,
      date: en.date,
      type: "Evolución",
      clinical_data: {
        appointment_id: en.appointment_id,
        subjective: (en as unknown as Record<string, unknown>)["subjective"] ?? undefined,
        objective: (en as unknown as Record<string, unknown>)["objective"] ?? undefined,
        assessment: (en as unknown as Record<string, unknown>)["assessment"] ?? undefined,
        plan: (en as unknown as Record<string, unknown>)["plan"] ?? undefined,
        eva_pain_score: en.eva_pain_score,
        quick_observations: en.quick_observations,
        free_note: en.free_note,
      },
      signed_at: en.signed_at,
      signed_by: customEn.signed_by ?? undefined,
    });

    if (legacyHash === customEn.integrity_hash) {
      return { verified: true, isLegacy: true };
    }

    return { verified: false, isLegacy: false };
  } catch {
    return { verified: false, isLegacy: false };
  }
}
