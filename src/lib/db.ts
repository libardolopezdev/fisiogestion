import Dexie from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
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
import { encryptDocument, decryptDocument } from "./e2eeCrypto";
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

let _db: Dexie | null = null;

export function db(): Dexie {
  if (!_db) {
    const d = new Dexie("fisiogestion_encrypted_cache");
    d.version(1).stores(SCHEMA as unknown as { [k: string]: string });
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
  let rows = (
    field && value !== undefined
      ? await tbl.where(field).equals(value).toArray()
      : await tbl.toArray()
  ) as EncryptedFirestoreDoc[];

  // Si la caché local está vacía, intentar una sincronización inicial desde Firestore
  if (rows.length === 0) {
    try {
      const snapshot = await getDocs(collection(getFirestoreInstance(), t));
      if (!snapshot.empty) {
        const firestoreRows = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as EncryptedFirestoreDoc[];
        await db().table(t).bulkPut(firestoreRows);
        rows = field && value !== undefined
          ? await tbl.where(field).equals(value).toArray()
          : await tbl.toArray();
      }
    } catch {
      // Modo sin conexión
    }
  }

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

  // 4. Preparación de documento para Firestore
  const clearRecord = extractClearRecord(t, rec);
  let firestoreDoc: Record<string, unknown>;

  if (t === "encounter_corrections") {
    firestoreDoc = {
      id,
      encounter_id: (rec as any).encounter_id,
      author: (rec as any).author,
      created_at: serverTimestamp(),
      cipher_text: encryptedPayload.cipher_text,
      iv: encryptedPayload.iv,
    };
  } else {
    firestoreDoc = {
      ...clearRecord,
      cipher_text: encryptedPayload.cipher_text,
      iv: encryptedPayload.iv,
      updated_at: serverTimestamp(),
    };
  }

  // 5. Escritura en Firestore
  await setDoc(doc(getFirestoreInstance(), t, id), firestoreDoc, { merge: true });

  // 6. Actualización en la caché local cifrada (IndexedDB / Dexie)
  await db().table(t).put({
    ...clearRecord,
    cipher_text: encryptedPayload.cipher_text,
    iv: encryptedPayload.iv,
    created_at: createdAt,
    ...(t !== "encounter_corrections" ? { updated_at: nowIso } : {}),
  });

  return rec as T & { id: string };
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
  return useLiveQuery(() => listRows<T>(t, field, value) as Promise<any>, [t, field, value]) as T[] | undefined;
}

export function useRow<T>(t: TableName, id?: string): T | undefined | null {
  return useLiveQuery(
    async (): Promise<any> => (id ? ((await getRow<any>(t, id)) ?? null) : null),
    [t, id]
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
