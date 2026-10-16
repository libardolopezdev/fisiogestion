import Dexie from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { useState, useEffect } from "react";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  getDocs,
  collection,
  serverTimestamp,
} from "firebase/firestore";
import { getFirestoreInstance } from "./firebase";
import {
  encryptDocument,
  decryptDocument,
  buildFirestoreEncryptedDocument,
} from "./e2eeCrypto";
import { getOperationalDek } from "./cryptoSession";
import { uid } from "./format";

export type TableName =
  | "patients"
  | "patient_plans"
  | "appointments"
  | "evaluations"
  | "encounters"
  | "encounter_corrections"
  | "payments";

export const SCHEMA: Record<TableName, string> = {
  patients: "id, is_active",
  patient_plans: "id, patient_id, status",
  appointments: "id, patient_id, plan_id, start_time, status",
  evaluations: "id, patient_id, is_locked, date",
  encounters: "id, patient_id, appointment_id, is_locked, date",
  encounter_corrections: "id, encounter_id",
  payments: "id, patient_id, plan_id, date",
};

export const CLEAR_FIELD_KEYS: Record<TableName, string[]> = {
  patients: ["id", "is_active", "created_at"],
  patient_plans: ["id", "patient_id", "status", "created_at"],
  appointments: ["id", "patient_id", "plan_id", "start_time", "status", "modality", "created_at"],
  evaluations: ["id", "patient_id", "type", "date", "is_locked", "signed_at", "signed_by", "integrity_hash", "created_at"],
  encounters: ["id", "patient_id", "appointment_id", "date", "is_locked", "signed_at", "integrity_hash", "created_at"],
  encounter_corrections: ["id", "encounter_id", "author", "created_at"],
  payments: ["id", "patient_id", "plan_id", "appointment_id", "date", "created_at"],
};

const LOCKABLE: TableName[] = ["evaluations", "encounters"];
const APPEND_ONLY: TableName[] = ["encounter_corrections"];

export type EncryptedFirestoreDoc = {
  id: string;
  cipher_text: string;
  iv: string;
  created_at: string;
  updated_at?: any;
} & Record<string, unknown>;

export interface RescueDraft {
  id: string;
  collection: string;
  original_id: string;
  cipher_text: string;
  iv: string;
  created_at: string;
  error_message?: string;
}

let _db: Dexie | null = null;

export function db(): Dexie {
  if (!_db) {
    const d = new Dexie("fisiogestion_encrypted_cache");
    d.version(1).stores(SCHEMA as unknown as { [k: string]: string });
    d.version(2).stores({
      rescue_drafts: "id, collection, original_id, created_at",
    });
    _db = d;
  }
  return _db;
}

/** Verifica si un registro está bloqueado/firmado */
export function assertEditable(existing: { is_locked?: boolean } | undefined) {
  if (existing?.is_locked) {
    throw new Error("Registro firmado: no se puede modificar ni eliminar. Agregue una corrección.");
  }
}

/** Extrae únicamente los campos en claro autorizados por las reglas para una colección */
function extractClearRecord(t: TableName, obj: Record<string, unknown>): Record<string, unknown> {
  const allowed = CLEAR_FIELD_KEYS[t] || ["id"];
  const out: Record<string, unknown> = {};

  for (const k of allowed) {
    if (k in obj && obj[k] !== undefined) {
      out[k] = obj[k];
    } else {
      out[k] = null;
    }
  }

  // Valores predeterminados requeridos por las reglas
  if (t === "patients" && typeof out["is_active"] !== "boolean") {
    out["is_active"] = true;
  }
  if ((t === "evaluations" || t === "encounters") && typeof out["is_locked"] !== "boolean") {
    out["is_locked"] = false;
  }

  return out;
}

export async function getRow<T>(t: TableName, id: string): Promise<T | undefined> {
  if (!id) return undefined;

  let row = (await db().table(t).get(id)) as EncryptedFirestoreDoc | undefined;

  // Si no está en la caché local, intentar leerlo de Firestore
  if (!row) {
    try {
      const snap = await getDoc(doc(getFirestoreInstance(), t, id));
      if (snap.exists()) {
        row = { id: snap.id, ...snap.data() } as EncryptedFirestoreDoc;
        await db().table(t).put(row);
      }
    } catch {
      // Modo sin conexión o error de red
    }
  }

  if (!row || !row.cipher_text || !row.iv) return undefined;

  const dek = getOperationalDek();
  return (await decryptDocument<any>(dek, t, row.id, { cipher_text: row.cipher_text, iv: row.iv, v: 1 }, row)) as T;
}

export async function listRows<T>(t: TableName, field?: string, value?: string): Promise<T[]> {
  const tbl = db().table(t);

  // Intentar sincronizar siempre con Firestore para reflejar cambios de otros dispositivos
  try {
    const snapshot = await getDocs(collection(getFirestoreInstance(), t));
    if (!snapshot.empty) {
      const firestoreRows = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      })) as EncryptedFirestoreDoc[];
      await db().table(t).bulkPut(firestoreRows);
    }
  } catch {
    // Modo sin conexión o error de red: continuar con la caché local
  }

  const rows = (
    field && value !== undefined
      ? await tbl.where(field).equals(value).toArray()
      : await tbl.toArray()
  ) as EncryptedFirestoreDoc[];

  let dek: CryptoKey;
  try {
    dek = getOperationalDek();
  } catch {
    // Si la sesión está bloqueada, retornar vacío hasta que se desbloquee
    return [];
  }

  const decryptedList: T[] = [];
  for (const r of rows) {
    if (r.cipher_text && r.iv) {
      try {
        const dec = (await decryptDocument<any>(dek, t, r.id, { cipher_text: r.cipher_text, iv: r.iv, v: 1 }, r)) as T;
        decryptedList.push(dec);
      } catch (err) {
        console.warn(`Error al descifrar documento ${t}/${r.id}:`, err);
      }
    }
  }

  return decryptedList;
}

export async function saveRow<T extends { id?: string }>(
  t: TableName,
  obj: T
): Promise<T & { id: string }> {
  const id = obj.id && obj.id.trim().length > 0 ? obj.id : uid();
  const existing = obj.id ? await getRow<{ is_locked?: boolean; patient_id?: string; created_at?: string }>(t, obj.id) : undefined;

  // 1. Validaciones de Inmutabilidad
  if (APPEND_ONLY.includes(t) && existing) {
    throw new Error("Las correcciones no se pueden editar.");
  }
  if (LOCKABLE.includes(t)) {
    assertEditable(existing);
  }

  // Inmutabilidad de id, patient_id y created_at en update
  if (existing) {
    if (existing.patient_id && (obj as any).patient_id && existing.patient_id !== (obj as any).patient_id) {
      throw new Error("patient_id es inmutable y no se puede modificar.");
    }
  }

  // 2. Validación de preexistencia y bloqueo para encounter_corrections
  if (t === "encounter_corrections") {
    const encounterId = (obj as any).encounter_id;
    if (!encounterId) {
      throw new Error("La corrección exige un encounter_id.");
    }
    const targetEncounter = await getRow<{ is_locked?: boolean }>("encounters", encounterId);
    if (!targetEncounter) {
      throw new Error("Crear una corrección exige que la evolución exista.");
    }
    if (!targetEncounter.is_locked) {
      throw new Error("Crear una corrección exige que la evolución esté firmada.");
    }
  }

  const nowIso = new Date().toISOString();
  const createdAt = existing?.created_at || (obj as any).created_at || nowIso;

  const rec: Record<string, unknown> = {
    ...obj,
    id,
    created_at: createdAt,
  };

  if (t === "patients" && typeof rec["is_active"] !== "boolean") {
    rec["is_active"] = true;
  }
  if ((t === "evaluations" || t === "encounters") && typeof rec["is_locked"] !== "boolean") {
    rec["is_locked"] = false;
  }

  const dek = getOperationalDek();

  // 3. Cifrado Documental E2EE (AES-GCM 256 con AAD = `${t}/${id}`)
  const encryptedPayload = await encryptDocument(dek, t, id, rec);

  // 4. Preparación de documento para Firestore mediante función única de armado
  const firestoreDoc = buildFirestoreEncryptedDocument(t, rec, encryptedPayload);
  if (t === "encounter_corrections") {
    firestoreDoc["created_at"] = serverTimestamp();
  } else {
    firestoreDoc["updated_at"] = serverTimestamp();
  }

  // 5. Escritura en Firestore con resguardo de rescate inmediato ante cualquier rechazo
  try {
    await setDoc(doc(getFirestoreInstance(), t, id), firestoreDoc, { merge: true });
  } catch (err: any) {
    // Si la escritura en Firestore es rechazada (reglas de seguridad, desconexión, conflicto o cuotas):
    // NUNCA se pierde el texto clínico: se salvaguarda el registro completo cifrado con la DEK en IndexedDB
    try {
      await saveRescueDraft(t, id, rec, err?.message || String(err));
    } catch (rescueErr) {
      console.error("Fallo crítico al salvaguardar borrador de rescate cifrado:", rescueErr);
    }
    throw err;
  }

  // 6. Actualización en la caché local cifrada (IndexedDB / Dexie)
  await db().table(t).put({
    ...firestoreDoc,
    created_at: createdAt,
    ...(t !== "encounter_corrections" ? { updated_at: nowIso } : {}),
  });

  return rec as T & { id: string };
}

/**
 * Guarda un borrador de rescate cifrado con la DEK en caso de que una escritura
 * en Firestore sea rechazada (por fallo de red, reglas de seguridad, conflicto o sincronización offline).
 * Garantiza que NUNCA se pierda el texto clínico redactado por el profesional.
 */
export async function saveRescueDraft(
  collection: string,
  originalId: string,
  clinicalData: Record<string, unknown>,
  errorMessage: string
): Promise<string> {
  const rescueId = uid();
  const nowIso = new Date().toISOString();
  const dek = getOperationalDek();

  const payloadToEncrypt = {
    ...clinicalData,
    _rescue_metadata: {
      collection,
      original_id: originalId,
      error: errorMessage,
      rescued_at: nowIso,
    },
  };

  const encrypted = await encryptDocument(dek, "rescue_drafts", rescueId, payloadToEncrypt);

  await db().table("rescue_drafts").put({
    id: rescueId,
    collection,
    original_id: originalId,
    cipher_text: encrypted.cipher_text,
    iv: encrypted.iv,
    created_at: nowIso,
    error_message: errorMessage,
  });

  return rescueId;
}

/**
 * Recupera y descifra todos los borradores de rescate guardados localmente.
 */
export async function listRescueDrafts(): Promise<Array<{
  id: string;
  collection: string;
  original_id: string;
  data: Record<string, unknown>;
  created_at: string;
  error_message?: string;
}>> {
  const table = db().table("rescue_drafts");
  const rawList = await table.toArray();
  const dek = getOperationalDek();

  const results = [];
  for (const item of rawList) {
    try {
      const dec = await decryptDocument<Record<string, unknown>>(
        dek,
        "rescue_drafts",
        item.id,
        { cipher_text: item.cipher_text, iv: item.iv, v: 1 },
        item
      );
      results.push({
        id: item.id,
        collection: item.collection,
        original_id: item.original_id,
        data: dec,
        created_at: item.created_at,
        error_message: item.error_message,
      });
    } catch (err) {
      console.warn("No se pudo descifrar borrador de rescate:", item.id, err);
    }
  }
  return results;
}

/**
 * Descarta un borrador de rescate una vez resuelto o re-sincronizado.
 */
export async function discardRescueDraft(rescueId: string): Promise<void> {
  await db().table("rescue_drafts").delete(rescueId);
}

export async function removeRow(t: TableName, id: string): Promise<void> {
  if (t === "patients") {
    throw new Error("Custodia de historias clínicas: los pacientes no se pueden eliminar físicamente. Use baja lógica.");
  }
  if (APPEND_ONLY.includes(t)) {
    throw new Error("Las correcciones no se pueden eliminar.");
  }

  const existing = await getRow<{ is_locked?: boolean }>(t, id);
  if (LOCKABLE.includes(t)) {
    assertEditable(existing);
  }

  // 1. Eliminar de Firestore
  await deleteDoc(doc(getFirestoreInstance(), t, id));

  // 2. Eliminar de la caché local
  await db().table(t).delete(id);
}

export function useRows<T>(t: TableName, field?: string, value?: string): T[] | undefined {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const handleStateChange = () => setVersion((v) => v + 1);
    if (typeof window !== "undefined") {
      window.addEventListener("fg-crypto-state-changed", handleStateChange);
      return () => window.removeEventListener("fg-crypto-state-changed", handleStateChange);
    }
  }, []);

  return useLiveQuery(
    () => listRows<T>(t, field, value) as Promise<any>,
    [t, field, value, version]
  ) as T[] | undefined;
}

export function useRow<T>(t: TableName, id?: string): T | undefined | null {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const handleStateChange = () => setVersion((v) => v + 1);
    if (typeof window !== "undefined") {
      window.addEventListener("fg-crypto-state-changed", handleStateChange);
      return () => window.removeEventListener("fg-crypto-state-changed", handleStateChange);
    }
  }, []);

  return useLiveQuery(
    async (): Promise<any> => (id ? ((await getRow<any>(t, id)) ?? null) : null),
    [t, id, version]
  ) as T | undefined | null;
}

/** Sincroniza todas las colecciones desde Firestore a la caché local */
export async function syncAllCollectionsFromFirestore(): Promise<void> {
  const tableNames = Object.keys(SCHEMA) as TableName[];
  for (const t of tableNames) {
    try {
      const snap = await getDocs(collection(getFirestoreInstance(), t));
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      await db().table(t).clear();
      await db().table(t).bulkPut(items);
    } catch (e) {
      console.warn(`Error al sincronizar ${t}:`, e);
    }
  }
}