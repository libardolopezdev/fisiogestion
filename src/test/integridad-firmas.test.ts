import "fake-indexeddb/auto";
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { initializeTestEnvironment, RulesTestEnvironment } from "@firebase/rules-unit-testing";
import fs from "node:fs";
import path from "node:path";
import { setFirestoreInstance } from "@/lib/firebase";
import { saveRow, getRow, db, TableName } from "@/lib/db";
import {
  initCryptoSession,
  prepareFirstTimeSetup,
  activateFirstTimeSetup,
  clearCryptoSession,
} from "@/lib/cryptoSession";
import {
  computeIntegrityHash,
  verifyEvaluationIntegrity,
  computeLegacyEvaluationIntegrityHash,
  computeEncounterIntegrityHash,
  verifyEncounterIntegrity,
} from "@/lib/draftSecurity";
import type { Evaluation, Encounter, Patient } from "@/lib/types";

const OWNER_UID = "dev-fisiogestion-owner-uid";
const PROJECT_ID = "fisiogestion-dev-2592d";
const MASTER_PASSWORD = "MiContraseñaMaestraSegura2026!";

let testEnv: RulesTestEnvironment;
let ownerFirestore: any;

describe("Pruebas de Integridad Criptográfica: Evaluaciones y Evoluciones", () => {
  beforeAll(async () => {
    const testRulesPath = path.resolve(process.cwd(), "firestore.test.rules");
    const templatePath = path.resolve(process.cwd(), "firestore.rules.template");
    const rules = fs.existsSync(testRulesPath)
      ? fs.readFileSync(testRulesPath, "utf8")
      : fs
        .readFileSync(templatePath, "utf8")
        .replace(/__OWNER_UIDS__/g, `"${OWNER_UID}"`)
        .replace(/__OWNER_UID__/g, OWNER_UID);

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
    const tables = [
      "patients",
      "patient_plans",
      "appointments",
      "evaluations",
      "encounters",
      "encounter_corrections",
      "payments",
    ] as TableName[];
    for (const t of tables) {
      await db().table(t).clear();
    }
    clearCryptoSession();

    // Iniciar y activar sesión criptográfica E2EE
    await initCryptoSession(OWNER_UID);
    const setupResult = await prepareFirstTimeSetup(MASTER_PASSWORD);
    await activateFirstTimeSetup(setupResult.meta, setupResult.operationalDek);
  });

  function createSynthPatient(id: string, name: string): Patient {
    return {
      id,
      document_type: "CC",
      document_number: "12345678",
      first_name: name,
      last_name: "Sintético",
      dob: "1990-01-01",
      gender: "Femenino",
      marital_status: "Soltera",
      occupation: "Profesional",
      phone: "+573001234567",
      email: `${id}@example.com`,
      address: "Calle 123",
      department: "Antioquia",
      municipality: "Medellín",
      insurance: "Sura",
      patient_type: "Particular",
      coverage: "Total",
      emergency_contact: "Contacto",
      emergency_phone: "+573007654321",
      is_active: true,
    };
  }

  // -----------------------------------------------------------------------------------
  // (a) EVALUACIÓN NUEVA FIRMADA
  // -----------------------------------------------------------------------------------
  it("(a) una evaluación nueva firmada pasa la verificación después de guardar, leer de Dexie y leer de Firestore con Dexie vacío", async () => {
    const synthPatient = createSynthPatient("pac-synth-eval-001", "María");
    await saveRow("patients", synthPatient);

    const evalId = "eval-synth-nueva-001";
    const patientId = synthPatient.id;
    const date = "2026-10-15";
    const type: Evaluation["type"] = "Piso_Pelvico";

    // Simular el formulario con campos completados y campos undefined
    const clinicalData = {
      motivo_consulta: "Sensación de pesadez pélvica",
      remision_diagnostico: "Incontinencia urinaria de esfuerzo",
      edad: 38,
      downton_score: undefined, // En Piso Pélvico este campo queda en undefined
      antecedentes_snapshot: {
        ant_personales: "Parto vaginal previo hace 2 años",
        ant_quirurgicos: undefined,
        ant_alergicos: undefined,
        peso: 62,
        talla: 1.65,
        obs_aplica: true,
        obs_partos: 1,
        obs_forceps: undefined,
        snapshot_at: "2026-10-15T15:30:00.000Z",
      },
    };

    const signedAt = "2026-10-15T15:30:05.123Z";
    const signedBy = "Ft. Camila Suárez";

    // Calcular hash con la función canónica
    const hash = await computeIntegrityHash({
      id: evalId,
      patient_id: patientId,
      date,
      type,
      clinical_data: clinicalData,
      signed_at: signedAt,
      signed_by: signedBy,
    });

    const evalToSave: Evaluation = {
      id: evalId,
      patient_id: patientId,
      date,
      type,
      clinical_data: clinicalData,
      signed_at: signedAt,
      is_locked: true,
      patient_signature: "data:image/png;base64,firma_sintetica_nueva",
      integrity_hash: hash,
      signed_by: signedBy,
    };

    // Guardar en Firestore y Dexie
    await saveRow<Evaluation>("evaluations", evalToSave);

    // 1. Leer de Dexie y verificar
    const evalFromDexie = await getRow<Evaluation>("evaluations", evalId);
    expect(evalFromDexie).toBeDefined();
    const resDexie = await verifyEvaluationIntegrity(evalFromDexie!);
    expect(resDexie.verified).toBe(true);
    expect(resDexie.isLegacy).toBe(false);

    // 2. Vaciar Dexie, leer directo desde Firestore y verificar
    await db().table("evaluations").clear();
    const evalFromFirestore = await getRow<Evaluation>("evaluations", evalId);
    expect(evalFromFirestore).toBeDefined();
    const resFirestore = await verifyEvaluationIntegrity(evalFromFirestore!);
    expect(resFirestore.verified).toBe(true);
    expect(resFirestore.isLegacy).toBe(false);
  });

  // -----------------------------------------------------------------------------------
  // (b) REGISTRO CON EL FORMATO ANTIGUO DA isLegacy: true
  // -----------------------------------------------------------------------------------
  it("(b) un registro con el formato antiguo da isLegacy true al verificar en Dexie y Firestore", async () => {
    const synthPatient = createSynthPatient("pac-synth-legacy-001", "Lucía");
    await saveRow("patients", synthPatient);

    const evalId = "eval-synth-legacy-001";
    const patientId = synthPatient.id;
    const date = "2026-10-13";
    const type: Evaluation["type"] = "Piso_Pelvico";

    const clinicalData = {
      motivo_consulta: "Dolor pélvico post-parto",
      edad: 34,
      antecedentes_snapshot: {
        ant_personales: "Cesárea electiva previa",
        snapshot_at: "2026-10-13T21:54:08.100Z",
      },
    };

    const signedAt = "2026-10-13T21:54:08.111Z";
    const signedBy = "Ft. Camila Suárez";

    // Calcular el hash con la fórmula del formato antiguo (reinyectando undefined)
    const legacyHash = await computeLegacyEvaluationIntegrityHash({
      id: evalId,
      patient_id: patientId,
      date,
      type,
      clinical_data: clinicalData,
      signed_at: signedAt,
      signed_by: signedBy,
    });

    const legacyEval: Evaluation = {
      id: evalId,
      patient_id: patientId,
      date,
      type,
      clinical_data: clinicalData,
      signed_at: signedAt,
      is_locked: true,
      patient_signature: "data:image/png;base64,firma_legacy",
      integrity_hash: legacyHash,
      signed_by: signedBy,
    };

    await saveRow<Evaluation>("evaluations", legacyEval);

    // Leer de Dexie
    const evalFromDexie = await getRow<Evaluation>("evaluations", evalId);
    expect(evalFromDexie).toBeDefined();
    const resDexie = await verifyEvaluationIntegrity(evalFromDexie!);
    expect(resDexie.verified).toBe(true);
    expect(resDexie.isLegacy).toBe(true);

    // Vaciar Dexie y leer de Firestore
    await db().table("evaluations").clear();
    const evalFromFirestore = await getRow<Evaluation>("evaluations", evalId);
    expect(evalFromFirestore).toBeDefined();
    const resFirestore = await verifyEvaluationIntegrity(evalFromFirestore!);
    expect(resFirestore.verified).toBe(true);
    expect(resFirestore.isLegacy).toBe(true);
  });

  // -----------------------------------------------------------------------------------
  // (c) UN REGISTRO MANIPULADO FALLA POR AMBAS RUTAS
  // -----------------------------------------------------------------------------------
  it("(c) un registro manipulado (cambio de 1 carácter) falla tanto por la ruta estándar como por la heredada", async () => {
    const validClinicalData = {
      motivo_consulta: "Incontinencia urinaria de urgencia",
      edad: 45,
      antecedentes_snapshot: {
        ant_personales: "Diabetes gestacional controlada",
        snapshot_at: "2026-10-13T10:00:00.000Z",
      },
    };

    const signedAt = "2026-10-13T10:05:00.000Z";
    const signedBy = "Ft. Camila Suárez";

    // Generar hash estándar auténtico
    const genuineHash = await computeIntegrityHash({
      id: "eval-tamper-001",
      patient_id: "pac-tamper-001",
      date: "2026-10-13",
      type: "Piso_Pelvico",
      clinical_data: validClinicalData,
      signed_at: signedAt,
      signed_by: signedBy,
    });

    // Caso C.1: Registro auténtico pasa
    const genuineEval: Evaluation = {
      id: "eval-tamper-001",
      patient_id: "pac-tamper-001",
      date: "2026-10-13",
      type: "Piso_Pelvico",
      clinical_data: validClinicalData,
      signed_at: signedAt,
      is_locked: true,
      integrity_hash: genuineHash,
      signed_by: signedBy,
    };
    const checkGenuine = await verifyEvaluationIntegrity(genuineEval);
    expect(checkGenuine.verified).toBe(true);

    // Caso C.2: Manipulación de un solo carácter en los datos clínicos
    const tamperedEvalClinical: Evaluation = {
      ...genuineEval,
      clinical_data: {
        ...validClinicalData,
        motivo_consulta: "Incontinencia urinaria de urgencix", // Alteración de 'a' por 'x'
      },
    };
    const checkTamperedClinical = await verifyEvaluationIntegrity(tamperedEvalClinical);
    expect(checkTamperedClinical.verified).toBe(false);
    expect(checkTamperedClinical.isLegacy).toBe(false);

    // Caso C.3: Manipulación de un solo carácter en un antecedente del snapshot
    const tamperedEvalSnapshot: Evaluation = {
      ...genuineEval,
      clinical_data: {
        ...validClinicalData,
        antecedentes_snapshot: {
          ...validClinicalData.antecedentes_snapshot,
          ant_personales: "Diabetes gestacional controladx", // Alteración de 'a' por 'x'
        },
      },
    };
    const checkTamperedSnapshot = await verifyEvaluationIntegrity(tamperedEvalSnapshot);
    expect(checkTamperedSnapshot.verified).toBe(false);
    expect(checkTamperedSnapshot.isLegacy).toBe(false);

    // Caso C.4: Manipulación en un registro que tenía formato legacy
    const legacyHash = await computeLegacyEvaluationIntegrityHash({
      id: "eval-tamper-002",
      patient_id: "pac-tamper-001",
      date: "2026-10-13",
      type: "Piso_Pelvico",
      clinical_data: validClinicalData,
      signed_at: signedAt,
      signed_by: signedBy,
    });
    const tamperedLegacyEval: Evaluation = {
      id: "eval-tamper-002",
      patient_id: "pac-tamper-001",
      date: "2026-10-13",
      type: "Piso_Pelvico",
      clinical_data: {
        ...validClinicalData,
        motivo_consulta: "Incontinencia urinaria de urgencia (modificada)",
      },
      signed_at: signedAt,
      is_locked: true,
      integrity_hash: legacyHash,
      signed_by: signedBy,
    };
    const checkTamperedLegacy = await verifyEvaluationIntegrity(tamperedLegacyEval);
    expect(checkTamperedLegacy.verified).toBe(false);
    expect(checkTamperedLegacy.isLegacy).toBe(false);
  });
  it("(c.2) una clave extra inyectada en antecedentes_snapshot de un registro heredado debe fallar", async () => {
    const clinicalData = {
      motivo_consulta: "Dolor pélvico",
      edad: 34,
      antecedentes_snapshot: { ant_personales: "Cesárea previa", snapshot_at: "2026-10-13T21:54:08.100Z" },
    };
    const base = {
      id: "eval-extra-001", patient_id: "pac-extra-001", date: "2026-10-13",
      type: "Piso_Pelvico" as const, signed_at: "2026-10-13T21:55:00.000Z",
      signed_by: "Ft. Camila Suárez",
    };
    const legacyHash = await computeLegacyEvaluationIntegrityHash({ ...base, clinical_data: clinicalData });
    const tampered: Evaluation = {
      ...base,
      clinical_data: {
        ...clinicalData,
        antecedentes_snapshot: { ...clinicalData.antecedentes_snapshot, clave_inyectada: "dato agregado" },
      },
      is_locked: true,
      integrity_hash: legacyHash,
    };
    const res = await verifyEvaluationIntegrity(tampered);
    expect(res.verified).toBe(false);
  });

  // -----------------------------------------------------------------------------------
  // (d) LO MISMO PARA ENCOUNTERS (EVOLUCIONES)
  // -----------------------------------------------------------------------------------
  describe("(d) Pruebas de Integridad para Evoluciones (encounters)", () => {
    it("(d.1) una evolución nueva firmada pasa la verificación después de guardar, leer de Dexie y de Firestore con Dexie vacío", async () => {
      const synthPatient = createSynthPatient("pac-synth-enc-001", "Andrés");
      await saveRow("patients", synthPatient);

      const encId = "enc-synth-nueva-001";
      const patientId = synthPatient.id;
      const apptId = "appt-synth-001";
      const date = "2026-10-15";
      const signedAt = "2026-10-15T16:00:00.000Z";

      const encPayload = {
        id: encId,
        patient_id: patientId,
        appointment_id: apptId,
        date,
        eva_pain_score: 3,
        quick_observations: ["Buena tolerancia", "Mejora en arcos"],
        free_note:
          "Paciente refiere disminución del dolor. Se realiza terapia manual y fortalecimiento.",
        signed_at: signedAt,
      };

      const hash = await computeEncounterIntegrityHash(encPayload);

      const encToSave: Encounter = {
        ...encPayload,
        is_locked: true,
        integrity_hash: hash,
        signed_by: "Ft. Camila Suárez",
      };

      // Guardar en Firestore y Dexie
      await saveRow<Encounter>("encounters", encToSave);

      // Leer de Dexie
      const encFromDexie = await getRow<Encounter>("encounters", encId);
      expect(encFromDexie).toBeDefined();
      const resDexie = await verifyEncounterIntegrity(encFromDexie!);
      expect(resDexie.verified).toBe(true);
      expect(resDexie.isLegacy).toBe(false);

      // Vaciar Dexie y leer de Firestore
      await db().table("encounters").clear();
      const encFromFirestore = await getRow<Encounter>("encounters", encId);
      expect(encFromFirestore).toBeDefined();
      const resFirestore = await verifyEncounterIntegrity(encFromFirestore!);
      expect(resFirestore.verified).toBe(true);
      expect(resFirestore.isLegacy).toBe(false);
    });

    it("(d.2) una evolución histórica sin hash o con formato previo da isLegacy true", async () => {
      // Caso 1: Evolución antigua sin hash de integridad (firmada antes de la existencia de hashes en evoluciones)
      const historicalEncounter: Encounter = {
        id: "enc-hist-001",
        patient_id: "pac-hist-001",
        appointment_id: "",
        date: "2026-09-01",
        eva_pain_score: 6,
        quick_observations: ["Contractura moderada"],
        free_note: "Nota histórica previa sin hash.",
        signed_at: "2026-09-01T10:00:00.000Z",
        is_locked: true,
      };

      const resHist = await verifyEncounterIntegrity(historicalEncounter);
      expect(resHist.verified).toBe(true);
      expect(resHist.isLegacy).toBe(true);

      // Caso 2: Evolución firmada con el formato clínico alternativo computeClinicalIntegrityHash
      const altLegacyHash = await computeIntegrityHash({
        id: "enc-alt-legacy-001",
        patient_id: "pac-hist-001",
        date: "2026-10-10",
        type: "Evolución",
        clinical_data: {
          appointment_id: "appt-001",
          eva_pain_score: 4,
          quick_observations: ["Tolerancia adecuada"],
          free_note: "Nota con formato alternativo previo.",
        },
        signed_at: "2026-10-10T11:00:00.000Z",
        signed_by: "Ft. Camila Suárez",
      });

      const altLegacyEncounter: Encounter = {
        id: "enc-alt-legacy-001",
        patient_id: "pac-hist-001",
        appointment_id: "appt-001",
        date: "2026-10-10",
        eva_pain_score: 4,
        quick_observations: ["Tolerancia adecuada"],
        free_note: "Nota con formato alternativo previo.",
        signed_at: "2026-10-10T11:00:00.000Z",
        is_locked: true,
        integrity_hash: altLegacyHash,
        signed_by: "Ft. Camila Suárez",
      };

      const resAlt = await verifyEncounterIntegrity(altLegacyEncounter);
      expect(resAlt.verified).toBe(true);
      expect(resAlt.isLegacy).toBe(true);
    });

    it("(d.3) una evolución manipulada (cambio de 1 carácter) falla la verificación", async () => {
      const genuinePayload = {
        id: "enc-tamper-001",
        patient_id: "pac-tamper-001",
        appointment_id: "appt-tamper-001",
        date: "2026-10-12",
        eva_pain_score: 5,
        quick_observations: ["Terapia manual"],
        free_note: "Se realiza movilización pasiva y estiramientos.",
        signed_at: "2026-10-12T14:00:00.000Z",
      };

      const genuineHash = await computeEncounterIntegrityHash(genuinePayload);

      const genuineEncounter: Encounter = {
        ...genuinePayload,
        is_locked: true,
        integrity_hash: genuineHash,
      };

      const checkGenuine = await verifyEncounterIntegrity(genuineEncounter);
      expect(checkGenuine.verified).toBe(true);
      expect(checkGenuine.isLegacy).toBe(false);

      // Manipulación en free_note (un solo carácter modificado)
      const tamperedEncounterNote: Encounter = {
        ...genuineEncounter,
        free_note: "Se realiza movilización pasiva y estiramientosx", // Alteración de '.' por 'x'
      };
      const checkTamperedNote = await verifyEncounterIntegrity(tamperedEncounterNote);
      expect(checkTamperedNote.verified).toBe(false);
      expect(checkTamperedNote.isLegacy).toBe(false);

      // Manipulación en eva_pain_score (cambio numérico)
      const tamperedEncounterEva: Encounter = {
        ...genuineEncounter,
        eva_pain_score: 6, // Cambio de 5 a 6
      };
      const checkTamperedEva = await verifyEncounterIntegrity(tamperedEncounterEva);
      expect(checkTamperedEva.verified).toBe(false);
      expect(checkTamperedEva.isLegacy).toBe(false);
    });
  });
});
