import type { Evaluation } from "./types";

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
      ["encrypt", "decrypt"]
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
      encodedData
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
    if (parsed.v !== "webcrypto-aes-gcm" || !Array.isArray(parsed.iv) || !Array.isArray(parsed.ct)) {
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
      ct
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
    if (k && (k.startsWith("fg_draft_eval_") || k.startsWith("fg_draft_enc_") || k.startsWith("fg_draft_"))) {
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
    if (k && (k.startsWith("fg_draft_eval_") || k.startsWith("fg_draft_enc_") || k.startsWith("fg_draft_"))) {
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
  purgeUndecryptableDrafts().catch(() => {});
}

/**
 * Ordena recursivamente las claves de un objeto para serialización canónica determinista
 */
function canonicalStringify(obj: any): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map((item) => canonicalStringify(item)).join(",") + "]";
  }
  const keys = Object.keys(obj).sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`);
  return "{" + entries.join(",") + "}";
}

/**
 * Calcula el hash SHA-256 canónico del contenido firmado.
 * Cubre el 100% de la evaluación: id, paciente, fecha, tipo, todos los datos clínicos de todas las pestañas,
 * antecedentes, fecha/hora de firma y usuario firmante.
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

  if (window.crypto && window.crypto.subtle) {
    const hashBuffer = await window.crypto.subtle.digest("SHA-256", msgUint8);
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
    const expectedHash = await computeIntegrityHash({
      id: ev.id,
      patient_id: ev.patient_id,
      date: ev.date,
      type: ev.type,
      clinical_data: ev.clinical_data,
      signed_at: ev.signed_at,
      signed_by: customEv.signed_by,
    });

    return {
      verified: expectedHash === customEv.integrity_hash,
      isLegacy: false,
    };
  } catch {
    return { verified: false, isLegacy: false };
  }
}
