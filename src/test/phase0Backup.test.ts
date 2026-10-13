import { describe, it, expect, beforeEach } from "vitest";
import "fake-indexeddb/auto";
import { createPhase0Backup, testRestoreBackupInMemory } from "../lib/phase0Backup";
import { db, TableName, SCHEMA } from "../lib/db";
import { setKey, encrypt } from "../lib/crypto";

async function insertLegacyRow(table: TableName, obj: Record<string, any>) {
  await db().table(table).put({
    ...obj,
    data: encrypt(obj),
  });
  return obj;
}

describe("Phase 0 Encrypted Backup (.fgenc) and In-Memory Dry Run", () => {
  beforeEach(async () => {
    // Reset key and tables
    setKey("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
    for (const t of Object.keys(SCHEMA) as TableName[]) {
      await db().table(t).clear();
    }
  });

  it("generates a .fgenc envelope with 600,000 iterations and valid diagnostics", async () => {
    // Insert sample patient and appointment
    const p1 = await insertLegacyRow("patients", {
      id: "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d",
      first_name: "Test",
      last_name: "Patient",
      is_active: true,
    } as any);

    await insertLegacyRow("appointments", {
      id: "b2c3d4e5-f6a1-4b2c-9d3e-4f5a6b7c8d9e",
      patient_id: p1["id"] as string,
      start_time: "2026-10-15T09:00:00-05:00",
      status: "Confirmada",
    } as any);

    const { blob, fileName, jsonText, diagnostics } = await createPhase0Backup("MiSuperClaveSegura2026!");

    expect(fileName).toMatch(/^fisiogestion-fase0-respaldo-cifrado-\d{4}-\d{2}-\d{2}\.fgenc$/);
    expect(blob.size).toBeGreaterThan(0);
    expect(diagnostics.totalRecords).toBe(2);
    expect(diagnostics.allIdsAreUuid).toBe(true);
    expect(diagnostics.invalidIdCount).toBe(0);
    expect(diagnostics.tableCounts.patients).toBe(1);
    expect(diagnostics.tableCounts.appointments).toBe(1);
    expect(diagnostics.maxDocBytes).toBeGreaterThan(0);
    expect(diagnostics.maxDocBytes).toBeLessThan(1048576);

    const env = JSON.parse(jsonText);

    expect(env.format).toBe("fgenc");
    expect(env.v).toBe(1);
    expect(env.algorithm).toBe("PBKDF2-SHA256/AES-GCM-256");
    expect(env.iterations).toBe(600000);
    expect(env.salt).toBeDefined();
    expect(env.iv).toBeDefined();
    expect(env.ciphertext).toBeDefined();

    // Verify restore in memory
    const res = await testRestoreBackupInMemory(jsonText, "MiSuperClaveSegura2026!");
    expect(res.success).toBe(true);
    expect(res.totalVerifiedRecords).toBe(2);
    expect(res.verifiedTableCounts["patients"]).toBe(1);
    expect(res.verifiedTableCounts["appointments"]).toBe(1);
    expect(res.liveParity.parity100Pct).toBe(true);
    expect(res.liveParity.matchedHashes).toBe(2);
    expect(res.liveParity.mismatchedHashes).toBe(0);

    // Verify Dexie was not overwritten or changed
    const currentPatients = await db().table("patients").toArray();
    expect(currentPatients.length).toBe(1);
  });

  it("fails if password confirmation does not match", async () => {
    await expect(
      createPhase0Backup("PasswordValido123!", "PasswordDiferente999!")
    ).rejects.toThrow("Las contraseñas de respaldo no coinciden.");
  });

  it("fails restoration if the password is wrong", async () => {
    await insertLegacyRow("patients", {
      id: "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d",
      first_name: "Test",
    } as any);

    const { jsonText } = await createPhase0Backup("ContrasenaCorrecta123");

    await expect(testRestoreBackupInMemory(jsonText, "ContrasenaIncorrecta999")).rejects.toThrow(
      "Error al descifrar el respaldo"
    );
  });

  it("flags non-UUID ids in diagnostics without throwing", async () => {
    // Insert record with legacy / numeric id
    await insertLegacyRow("patients", {
      id: "12345", // Non-UUID
      first_name: "Legacy",
    } as any);

    const { diagnostics } = await createPhase0Backup("PasswordValido123!");
    expect(diagnostics.allIdsAreUuid).toBe(false);
    expect(diagnostics.invalidIdCount).toBeGreaterThan(0);
  });

  it("verifies read-only integrity of local signed records reporting only counts", async () => {
    const { computeClinicalIntegrityHash } = await import("../lib/e2eeCrypto");

    const evalPayload = {
      id: "a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d",
      patient_id: "pat-1111-2222",
      date: "2026-10-12",
      type: "General",
      clinical_data: { motivo: "Dolor lumbar agudo" },
      signed_at: "2026-10-12T10:00:00Z",
      signed_by: "Ft. Camila Suárez",
    };

    const validHash = await computeClinicalIntegrityHash(evalPayload);

    await insertLegacyRow("evaluations", {
      ...evalPayload,
      is_locked: true,
      integrity_hash: validHash,
    } as any);

    const { verifyLocalSignedRecordsIntegrity } = await import("../lib/phase0Backup");
    const summary = await verifyLocalSignedRecordsIntegrity();

    expect(summary.totalSignedRecords).toBe(1);
    expect(summary.matchingSignedRecords).toBe(1);
    expect(summary.message).toBe("1 de 1 coinciden");
  });

  it("requests persistent storage via navigator.storage.persist()", async () => {
    const { requestPersistentStorage } = await import("../lib/phase0Backup");

    // Caso 1: navigator.storage no disponible
    const origStorage = (globalThis.navigator as any).storage;
    delete (globalThis.navigator as any).storage;
    const resNoStorage = await requestPersistentStorage();
    expect(resNoStorage).toBe(false);

    // Caso 2: navigator.storage disponible y concede persistencia
    let persistCalled = false;
    (globalThis.navigator as any).storage = {
      persisted: async () => false,
      persist: async () => {
        persistCalled = true;
        return true;
      },
    };

    const resPersisted = await requestPersistentStorage();
    expect(resPersisted).toBe(true);
    expect(persistCalled).toBe(true);

    // Caso 3: Ya estaba previamente persistido
    (globalThis.navigator as any).storage = {
      persisted: async () => true,
      persist: async () => false,
    };
    const resAlreadyPersisted = await requestPersistentStorage();
    expect(resAlreadyPersisted).toBe(true);

    // Restaurar
    (globalThis.navigator as any).storage = origStorage;
  });

  it("detects when .fgenc backup is stale (> 24 hours) or fresh", async () => {
    const {
      isFgencBackupStale,
      getLastFgencBackup,
      recordFgencBackupTimestamp,
      FGENC_LAST_BACKUP_KEY,
    } = await import("../lib/phase0Backup");

    // Limpiar localStorage
    localStorage.removeItem(FGENC_LAST_BACKUP_KEY);

    // Sin respaldo previo -> debe ser stale (true)
    expect(getLastFgencBackup()).toBeNull();
    expect(isFgencBackupStale()).toBe(true);

    // Respaldo reciente (hace 10 minutos) -> NO es stale (false)
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    recordFgencBackupTimestamp(tenMinutesAgo);
    expect(getLastFgencBackup()).toBe(tenMinutesAgo);
    expect(isFgencBackupStale()).toBe(false);

    // Respaldo antiguo (hace 25 horas) -> ES stale (true)
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    recordFgencBackupTimestamp(twentyFiveHoursAgo);
    expect(getLastFgencBackup()).toBe(twentyFiveHoursAgo);
    expect(isFgencBackupStale()).toBe(true);
  });
});
