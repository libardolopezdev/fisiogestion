import "fake-indexeddb/auto";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import fs from "node:fs";
import path from "node:path";
import { doc, getDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { setFirestoreInstance } from "@/lib/firebase";
import {
  saveRow,
  getRow,
  listRows,
  removeRow,
  db,
  TableName,
} from "@/lib/db";
import {
  initCryptoSession,
  prepareFirstTimeSetup,
  activateFirstTimeSetup,
  unlockSession,
  recoverSession,
  lockCryptoSession,
  clearCryptoSession,
  getCryptoSessionState,
} from "@/lib/cryptoSession";
import {
  normalizeRecoveryCode,
  computeClinicalIntegrityHash,
  canonicalJsonStringify,
} from "@/lib/e2eeCrypto";

const OWNER_UID = "dev-fisiogestion-owner-uid";
const PROJECT_ID = "fisiogestion-dev-2592d";
const MASTER_PASSWORD = "MiContraseñaMaestraSegura2026!";
const NEW_PASSWORD = "NuevaContraseñaSuperSegura2026!";

let testEnv: RulesTestEnvironment;
let ownerFirestore: any;

describe("E2E Firestore + E2EE con Datos Sintéticos", () => {
  beforeAll(async () => {
    const testRulesPath = path.resolve(process.cwd(), "firestore.test.rules");
    const templatePath = path.resolve(process.cwd(), "firestore.rules.template");
    const rules = fs.existsSync(testRulesPath)
      ? fs.readFileSync(testRulesPath, "utf8")
      : fs.readFileSync(templatePath, "utf8").replace(/__OWNER_UIDS__/g, `"${OWNER_UID}"`).replace(/__OWNER_UID__/g, OWNER_UID);

    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: "127.0.0.1",
        port: 8088,
      },
    });

    ownerFirestore = testEnv.authenticatedContext(OWNER_UID).firestore();
    setFirestoreInstance(ownerFirestore);
  });

  afterAll(async () => {
    setFirestoreInstance(null);
    clearCryptoSession();
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    if (testEnv) {
      await testEnv.clearFirestore();
    }
    // Limpiar caché local de Dexie antes de cada prueba
    const tables = ["patients", "patient_plans", "appointments", "evaluations", "encounters", "encounter_corrections", "payments"] as TableName[];
    for (const t of tables) {
      await db().table(t).clear();
    }
    clearCryptoSession();
  });

  it("Ciclo Completo E2E: Alta Inicial, Cifrado, Edición, Firma, Bloqueo, Corrección, Logout y Desbloqueo", async () => {
    // ---------------------------------------------------------------------------------
    // FASE 1: PRIMER INGRESO (Setup de Claves, DEK 256 bits, PBKDF2 >= 600.000 iters y Código de Recuperación)
    // ---------------------------------------------------------------------------------
    const initState = await initCryptoSession(OWNER_UID);
    expect(initState.isFirstTimeSetup).toBe(true);
    expect(initState.isLocked).toBe(true);
    expect(initState.hasDek).toBe(false);

    // Preparar configuración inicial: deriva DEK en memoria y genera código de 160 bits (8 bloques de 4)
    const setupResult = await prepareFirstTimeSetup(MASTER_PASSWORD);
    expect(setupResult.recoveryCode).toMatch(/^[0-9A-HJ-NP-Z]{4}(-[0-9A-HJ-NP-Z]{4}){7}$/);
    expect(setupResult.meta.iterations).toBeGreaterThanOrEqual(600000);
    expect(setupResult.operationalDek.extractable).toBe(false);

    // Confirmar y Activar bóveda (persiste user_crypto_keys en Firestore y activa DEK en memoria)
    await activateFirstTimeSetup(setupResult.meta, setupResult.operationalDek);

    const activeState = getCryptoSessionState();
    expect(activeState.isLocked).toBe(false);
    expect(activeState.hasDek).toBe(true);

    // Verificar en Firestore que user_crypto_keys se guardó correctamente
    const userKeySnap = await getDoc(doc(ownerFirestore, "user_crypto_keys", OWNER_UID));
    expect(userKeySnap.exists()).toBe(true);
    expect(userKeySnap.data()?.["iterations"]).toBe(600000);
    expect(userKeySnap.data()?.["salt_pass"]).toBeDefined();

    // ---------------------------------------------------------------------------------
    // FASE 2: CREACIÓN DE REGISTROS SINTÉTICOS (Pacientes, Planes, Citas, Evaluaciones, Evoluciones)
    // ---------------------------------------------------------------------------------
    const syntheticPatient = {
      id: "pat-synth-001",
      full_name: "María Fernanda Restrepo Morales",
      id_number: "CC 1098765432",
      phone: "+57 310 987 6543",
      email: "maria.restrepo@example.com",
      birth_date: "1992-06-15",
      occupation: "Diseñadora Gráfica",
      emergency_contact: "Carlos Restrepo (Padre) - 315 111 2233",
      notes: "Paciente con dolor lumbar crónico y tensión pélvica.",
      is_active: true,
    };

    const savedPatient = await saveRow("patients", syntheticPatient);
    expect(savedPatient.id).toBe("pat-synth-001");

    // Verificar que en Firestore los datos clínicos sensibles están CIFRADOS
    const patientSnap = await getDoc(doc(ownerFirestore, "patients", "pat-synth-001"));
    expect(patientSnap.exists()).toBe(true);
    const firestorePatientData = patientSnap.data()!;
    expect(firestorePatientData["cipher_text"]).toBeDefined();
    expect(firestorePatientData["iv"]).toBeDefined();
    expect((firestorePatientData as any).full_name).toBeUndefined(); // Sin datos en claro
    expect((firestorePatientData as any).notes).toBeUndefined();
    expect(firestorePatientData["is_active"]).toBe(true);

    // Leer y descifrar paciente desde la capa de datos
    const decryptedPatient = await getRow<typeof syntheticPatient>("patients", "pat-synth-001");
    expect(decryptedPatient).toBeDefined();
    expect(decryptedPatient?.full_name).toBe("María Fernanda Restrepo Morales");
    expect(decryptedPatient?.id_number).toBe("CC 1098765432");

    // Crear Plan sintético
    const syntheticPlan = {
      id: "plan-synth-001",
      patient_id: "pat-synth-001",
      status: "Activo",
      total_sessions: 8,
      completed_sessions: 0,
      total_fee: 960000,
      diagnosis: "Lumbalgia mecánica con componente miofascial",
    };
    await saveRow("patient_plans", syntheticPlan);

    // Crear Cita sintética
    const syntheticAppointment = {
      id: "appt-synth-001",
      patient_id: "pat-synth-001",
      plan_id: "plan-synth-001",
      start_time: "2026-10-15T10:00:00-05:00",
      status: "Confirmada",
      modality: "consultorio",
      notes: "Primera sesión de tratamiento lumbo-pélvico",
    };
    await saveRow("appointments", syntheticAppointment);

    // Crear Evolución sintética en estado BORRADOR (is_locked: false)
    const syntheticEncounter = {
      id: "enc-synth-001",
      patient_id: "pat-synth-001",
      appointment_id: "appt-synth-001",
      date: "2026-10-15",
      subjective: "Paciente refiere EVA 6/10 en zona lumbar baja.",
      objective: "Palpación con contractura en cuadrado lumbar bilateral.",
      assessment: "Evolución favorable hacia la flexión con técnica miofascial.",
      plan: "Ejercicios de estabilización lumbo-pélvica y estiramientos.",
      is_locked: false,
      signed_at: null,
      integrity_hash: null,
    };
    await saveRow("encounters", syntheticEncounter);

    // ---------------------------------------------------------------------------------
    // FASE 3: EDITAR REGISTRO BORRADOR NO FIRMADO
    // ---------------------------------------------------------------------------------
    const encounterToUpdate = {
      ...syntheticEncounter,
      objective: "Palpación con contractura en cuadrado lumbar bilateral. Se agrega punción seca superficial.",
      assessment: "Evolución favorable hacia la flexión con técnica miofascial y punción.",
    };
    await saveRow("encounters", encounterToUpdate);

    const updatedEncounter = await getRow<typeof encounterToUpdate>("encounters", "enc-synth-001");
    expect(updatedEncounter?.objective).toContain("punción seca superficial");
    expect(updatedEncounter?.is_locked).toBe(false);

    // ---------------------------------------------------------------------------------
    // FASE 4: FIRMAR Y BLOQUEAR REGISTRO CLÍNICO
    // ---------------------------------------------------------------------------------
    const signedTimestamp = new Date().toISOString();
    const clinicalHash = await computeClinicalIntegrityHash({
      id: updatedEncounter!.id,
      patient_id: updatedEncounter!.patient_id,
      date: updatedEncounter!.date,
      type: "Evolución",
      clinical_data: {
        appointment_id: updatedEncounter!.appointment_id,
        subjective: updatedEncounter!.subjective,
        objective: updatedEncounter!.objective,
        assessment: updatedEncounter!.assessment,
        plan: updatedEncounter!.plan,
      },
      signed_at: signedTimestamp,
      signed_by: "Ft. Camila Suárez",
    });

    expect(clinicalHash).toMatch(/^[a-f0-9]{64}$/);

    const encounterToSign = {
      ...updatedEncounter!,
      is_locked: true,
      signed_at: signedTimestamp,
      signed_by: "Ft. Camila Suárez",
      integrity_hash: clinicalHash,
    };

    // Guardar registro firmado
    await saveRow("encounters", encounterToSign);

    const signedEncounterCheck = await getRow<typeof encounterToSign>("encounters", "enc-synth-001");
    expect(signedEncounterCheck?.is_locked).toBe(true);
    expect(signedEncounterCheck?.integrity_hash).toBe(clinicalHash);

    // ---------------------------------------------------------------------------------
    // FASE 5: RECHAZO DE ESCRITURA SOBRE REGISTRO FIRMADO
    // ---------------------------------------------------------------------------------
    // A. Rechazo por la capa de aplicación
    const maliciousEditAttempt = {
      ...signedEncounterCheck!,
      subjective: "Intento de modificación no autorizada de notas de evolución firmada.",
    };

    await expect(saveRow("encounters", maliciousEditAttempt)).rejects.toThrow(
      "Registro firmado: no se puede modificar ni eliminar. Agregue una corrección."
    );

    // B. Rechazo de eliminación por la capa de aplicación
    await expect(removeRow("encounters", "enc-synth-001")).rejects.toThrow(
      "Registro firmado: no se puede modificar ni eliminar."
    );

    // C. Rechazo directo por las Reglas de Seguridad de Firestore (si un atacante burla el cliente)
    await assertFails(
      updateDoc(doc(ownerFirestore, "encounters", "enc-synth-001"), {
        cipher_text: "payload_manipulado_directo",
        updated_at: serverTimestamp(),
      })
    );

    await assertFails(
      deleteDoc(doc(ownerFirestore, "encounters", "enc-synth-001"))
    );

    // ---------------------------------------------------------------------------------
    // FASE 6: CORREGIR / ANEXAR NOTA ACLARATORIA A REGISTRO FIRMADO (encounter_corrections)
    // ---------------------------------------------------------------------------------
    // A. Intento de corrección sobre evolución inexistente debe fallar
    await expect(
      saveRow("encounter_corrections", {
        id: "corr-fake",
        encounter_id: "enc-inexistente-999",
        author: "Ft. Camila Suárez",
        reason: "Prueba de fallo",
        note: "Nota de prueba",
      })
    ).rejects.toThrow("Crear una corrección exige que la evolución exista.");

    // B. Corrección válida sobre la evolución firmada enc-synth-001
    const syntheticCorrection = {
      id: "corr-synth-001",
      encounter_id: "enc-synth-001",
      author: "Ft. Camila Suárez",
      reason: "Aclaración de dosis de ejercicios",
      note: "Se indica al paciente realizar los ejercicios lumbo-pélvicos dos veces al día durante 10 minutos.",
    };

    const savedCorrection = await saveRow("encounter_corrections", syntheticCorrection);
    expect(savedCorrection.id).toBe("corr-synth-001");

    // Verificar lectura y descifrado de la corrección
    const decryptedCorrection = await getRow<typeof syntheticCorrection>("encounter_corrections", "corr-synth-001");
    expect(decryptedCorrection?.note).toContain("dos veces al día");

    // C. Intento de modificar la corrección debe fallar (append-only)
    await expect(
      saveRow("encounter_corrections", {
        ...syntheticCorrection,
        note: "Modificación de corrección existente no permitida.",
      })
    ).rejects.toThrow("Las correcciones no se pueden editar.");

    // ---------------------------------------------------------------------------------
    // FASE 7: BLOQUEO POR INACTIVIDAD / CIERRE DE SESIÓN (Logout)
    // ---------------------------------------------------------------------------------
    lockCryptoSession();

    const lockedState = getCryptoSessionState();
    expect(lockedState.isLocked).toBe(true);
    expect(lockedState.hasDek).toBe(false);

    // Con la bóveda bloqueada, cualquier lectura clínica debe ser rechazada
    await expect(getRow("patients", "pat-synth-001")).rejects.toThrow(
      "Bóveda criptográfica bloqueada"
    );

    // ---------------------------------------------------------------------------------
    // FASE 8: VOLVER A ENTRAR (Desbloqueo habitual con Contraseña Maestra)
    // ---------------------------------------------------------------------------------
    // Intento con contraseña errónea falla
    await expect(unlockSession("ContraseñaCompletamenteIncorrecta")).rejects.toThrow();

    // Desbloqueo exitoso con la contraseña correcta
    const unlockedDek = await unlockSession(MASTER_PASSWORD);
    expect(unlockedDek.extractable).toBe(false);

    // Comprobar que los registros se vuelven a leer y descifrar impecablemente
    const patientAfterUnlock = await getRow<typeof syntheticPatient>("patients", "pat-synth-001");
    expect(patientAfterUnlock?.full_name).toBe("María Fernanda Restrepo Morales");

    const encounterAfterUnlock = await getRow<typeof encounterToSign>("encounters", "enc-synth-001");
    expect(encounterAfterUnlock?.is_locked).toBe(true);
    expect(encounterAfterUnlock?.integrity_hash).toBe(clinicalHash);

    // ---------------------------------------------------------------------------------
    // FASE 9: RECUPERACIÓN DE EMERGENCIA CON CÓDIGO DE 160 BITS
    // ---------------------------------------------------------------------------------
    lockCryptoSession();

    // Recuperación con código generado en la Fase 1 y establecimiento de NUEVA contraseña
    const recoveredDek = await recoverSession(setupResult.recoveryCode, NEW_PASSWORD);
    expect(recoveredDek.extractable).toBe(false);

    const postRecoveryState = getCryptoSessionState();
    expect(postRecoveryState.isLocked).toBe(false);

    // Cerrar sesión y verificar que la contraseña ANTIGUA ya NO funciona, pero la NUEVA sí
    lockCryptoSession();
    await expect(unlockSession(MASTER_PASSWORD)).rejects.toThrow();

    const finalDek = await unlockSession(NEW_PASSWORD);
    expect(finalDek.extractable).toBe(false);

    const finalPatientCheck = await getRow<typeof syntheticPatient>("patients", "pat-synth-001");
    expect(finalPatientCheck?.full_name).toBe("María Fernanda Restrepo Morales");
  });
});
