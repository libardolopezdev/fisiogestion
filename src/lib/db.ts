import Dexie from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { decrypt, encrypt } from "./crypto";
import { uid } from "./format";

export type TableName =
  | "patients"
  | "patient_plans"
  | "appointments"
  | "evaluations"
  | "encounters"
  | "encounter_corrections"
  | "payments";

// Only ids/foreign keys/start_time stay in clear for indexing; everything else is AES-encrypted.
export const SCHEMA: Record<TableName, string> = {
  patients: "id",
  patient_plans: "id, patient_id",
  appointments: "id, patient_id, plan_id, start_time",
  evaluations: "id, patient_id",
  encounters: "id, patient_id, appointment_id",
  encounter_corrections: "id, encounter_id",
  payments: "id, patient_id, plan_id",
};
const LOCKABLE: TableName[] = ["evaluations", "encounters"];
const APPEND_ONLY: TableName[] = ["encounter_corrections"];

type Row = { id: string; data: string } & Record<string, unknown>;

let _db: Dexie | null = null;
export function db(): Dexie {
  if (!_db) {
    const d = new Dexie("fisiogestion");
    d.version(1).stores(SCHEMA as unknown as { [k: string]: string });
    _db = d;
  }
  return _db;
}

const indexFields = (t: TableName) =>
  SCHEMA[t].split(",").map((s) => s.trim()).filter((f) => f !== "id");

/** Throws if a record is signed/locked. Pure so it can be tested. */
export function assertEditable(existing: { is_locked?: boolean } | undefined) {
  if (existing?.is_locked) throw new Error("Registro firmado: no se puede modificar ni eliminar. Agregue una corrección.");
}

export async function getRow<T>(t: TableName, id: string): Promise<T | undefined> {
  const r = (await db().table(t).get(id)) as Row | undefined;
  return r ? decrypt<T>(r.data) : undefined;
}

export async function listRows<T>(t: TableName, field?: string, value?: string): Promise<T[]> {
  const tbl = db().table(t);
  const rows = (field && value !== undefined ? await tbl.where(field).equals(value).toArray() : await tbl.toArray()) as Row[];
  return rows.map((r) => decrypt<T>(r.data));
}

export async function saveRow<T extends { id?: string }>(t: TableName, obj: T): Promise<T & { id: string }> {
  const rec = { ...obj, id: obj.id || uid() } as T & { id: string };
  const existing = obj.id ? await getRow<{ is_locked?: boolean }>(t, obj.id) : undefined;
  if (APPEND_ONLY.includes(t) && existing) throw new Error("Las correcciones no se pueden editar.");
  if (LOCKABLE.includes(t)) assertEditable(existing);
  const row: Row = { id: rec.id, data: encrypt(rec) };
  for (const f of indexFields(t)) row[f] = (rec as Record<string, unknown>)[f] ?? "";
  await db().table(t).put(row);
  return rec;
}

export async function removeRow(t: TableName, id: string) {
  if (APPEND_ONLY.includes(t)) throw new Error("Las correcciones no se pueden eliminar.");
  if (LOCKABLE.includes(t)) assertEditable(await getRow(t, id));
  await db().table(t).delete(id);
}

export function useRows<T>(t: TableName, field?: string, value?: string): T[] | undefined {
  return useLiveQuery(() => listRows<T>(t, field, value) as Promise<any>, [t, field, value]) as T[] | undefined;
}
export function useRow<T>(t: TableName, id?: string): T | undefined | null {
  return useLiveQuery(async (): Promise<any> => (id ? ((await getRow<any>(t, id)) ?? null) : null), [t, id]) as T | undefined | null;
}

export async function exportAll() {
  const out: Record<string, unknown[]> = {};
  for (const t of Object.keys(SCHEMA)) out[t] = await db().table(t).toArray();
  return { app: "FisioGestion", version: 1, exported_at: new Date().toISOString(), tables: out };
}
export async function importAll(dump: { tables: Record<string, Row[]> }) {
  const d: Dexie = db();
  const tables = Object.keys(SCHEMA).map((t) => d.table(t));
  await d.transaction("rw", tables, async () => {
    for (const t of Object.keys(SCHEMA)) {
      await db().table(t).clear();
      await db().table(t).bulkPut(dump.tables[t] ?? []);
    }
  });
}
