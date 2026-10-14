import { describe, it, beforeAll, afterAll, beforeEach } from "vitest";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import fs from "node:fs";
import path from "node:path";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";

const OWNER_UID = "dev-fisiogestion-owner-uid";
const OTHER_UID = "intruder-uid-999";
const PROJECT_ID = "fisiogestion-dev-2592d";
const VALID_HASH_64 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

let testEnv: RulesTestEnvironment;

describe("Firestore Security Rules Tests", () => {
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
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    if (testEnv) {
      await testEnv.clearFirestore();
    }
  });

  // 1. DENEGACIÓN ESTRICTA Y AUTENTICACIÓN
  describe("Autenticación y Denegación Global por Defecto", () => {
    it("deniega lectura y escritura a usuarios no autenticados (sin sesión)", async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(unauthDb, "patients/p1")));
      await assertFails(
        setDoc(doc(unauthDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "abc",
          iv: "iv1",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega acceso a usuarios autenticados con UID no autorizado", async () => {
      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore();
      await assertFails(getDoc(doc(otherDb, "patients/p1")));
      await assertFails(
        setDoc(doc(otherDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "abc",
          iv: "iv1",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega acceso a colecciones no declaradas (default deny)", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "coleccion_no_declarada/doc1"), {
          algo: "valor",
        })
      );
    });
  });

  // 2. PACIENTES: hasOnly, inmutabilidad de id y created_at, baja física denegada
  describe("Colección patients", () => {
    it("permite crear y actualizar un paciente con el UID autorizado", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "cipher_data",
          iv: "iv_data",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "patients/p1"), {
          cipher_text: "cipher_data_v2",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega cambiar id o created_at en una actualización", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date("2026-10-01T10:00:00Z");
      await setDoc(doc(ownerDb, "patients/p1"), {
        id: "p1",
        is_active: true,
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      // Intento de mutar id
      await assertFails(
        updateDoc(doc(ownerDb, "patients/p1"), {
          id: "p_otro",
          updated_at: serverTimestamp(),
        })
      );

      // Intento de mutar created_at
      await assertFails(
        updateDoc(doc(ownerDb, "patients/p1"), {
          created_at: new Date("2026-10-02T10:00:00Z"),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega creación o actualización con campos fuera de hasOnly", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "cipher_data",
          iv: "iv_data",
          campo_no_autorizado: "inyeccion",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega eliminación física (allow delete: if false)", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        const adminDb = adminContext.firestore();
        await setDoc(doc(adminDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "c",
          iv: "i",
          updated_at: new Date(),
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(deleteDoc(doc(ownerDb, "patients/p1")));
    });

    it("permite baja lógica actualizando is_active a false", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertSucceeds(
        setDoc(doc(ownerDb, "patients/p1"), {
          id: "p1",
          is_active: true,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "patients/p1"), {
          is_active: false,
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 3. PLANES DE PACIENTES (patient_plans)
  describe("Colección patient_plans", () => {
    it("permite crear y actualizar un plan", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "patient_plans/pl1"), {
          id: "pl1",
          patient_id: "p1",
          status: "Activo",
          cipher_text: "plan_cifrado",
          iv: "iv_plan",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "patient_plans/pl1"), {
          status: "Completado",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega cambiar id, patient_id o created_at en un plan", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "patient_plans/pl1"), {
        id: "pl1",
        patient_id: "p1",
        status: "Activo",
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertFails(
        updateDoc(doc(ownerDb, "patient_plans/pl1"), {
          patient_id: "otro_paciente",
          updated_at: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(ownerDb, "patient_plans/pl1"), {
          created_at: new Date("2026-01-01"),
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 4. CITAS (appointments)
  describe("Colección appointments", () => {
    it("permite crear y actualizar una cita", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "appointments/a1"), {
          id: "a1",
          patient_id: "p1",
          plan_id: "pl1",
          start_time: "2026-10-15T09:00:00-05:00",
          status: "Confirmada",
          modality: "consultorio",
          cipher_text: "c_appt",
          iv: "i_appt",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "appointments/a1"), {
          status: "Asistió",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega cambiar patient_id o created_at en una cita", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "appointments/a1"), {
        id: "a1",
        patient_id: "p1",
        plan_id: "pl1",
        start_time: "2026-10-15T09:00:00-05:00",
        status: "Confirmada",
        modality: "consultorio",
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertFails(
        updateDoc(doc(ownerDb, "appointments/a1"), {
          patient_id: "p2",
          updated_at: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(ownerDb, "appointments/a1"), {
          created_at: new Date("2025-01-01"),
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 5. PAGOS (payments)
  describe("Colección payments", () => {
    it("permite crear y actualizar un pago", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "payments/pay1"), {
          id: "pay1",
          patient_id: "p1",
          plan_id: "pl1",
          appointment_id: "a1",
          date: "2026-10-12",
          cipher_text: "c_pay",
          iv: "i_pay",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "payments/pay1"), {
          cipher_text: "c_pay_v2",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega cambiar patient_id o created_at en un pago", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "payments/pay1"), {
        id: "pay1",
        patient_id: "p1",
        plan_id: "pl1",
        appointment_id: "a1",
        date: "2026-10-12",
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertFails(
        updateDoc(doc(ownerDb, "payments/pay1"), {
          patient_id: "otro_p",
          updated_at: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(ownerDb, "payments/pay1"), {
          created_at: new Date("2020-01-01"),
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 6. ENCOUNTER_CORRECTIONS: Exige evolución existente y firmada; append-only
  describe("Colección encounter_corrections", () => {
    it("deniega crear una corrección si la evolución no existe", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "encounter_corrections/c_inexistente"), {
          id: "c_inexistente",
          encounter_id: "no_existe_enc",
          author: "Dra. Camila",
          created_at: serverTimestamp(),
          cipher_text: "c",
          iv: "i",
        })
      );
    });

    it("deniega crear una corrección si la evolución existe pero NO está firmada (is_locked: false)", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "encounters/enc_borrador"), {
          id: "enc_borrador",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: false, // Borrador, no firmado
          signed_at: null,
          cipher_text: "c",
          iv: "i",
          updated_at: new Date(),
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "encounter_corrections/c_unlocked"), {
          id: "c_unlocked",
          encounter_id: "enc_borrador",
          author: "Dra. Camila",
          created_at: serverTimestamp(),
          cipher_text: "c",
          iv: "i",
        })
      );
    });

    it("permite crear una corrección cuando la evolución existe y está firmada (is_locked: true)", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "encounters/enc_firmada"), {
          id: "enc_firmada",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: VALID_HASH_64,
          cipher_text: "c",
          iv: "i",
          updated_at: new Date(),
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertSucceeds(
        setDoc(doc(ownerDb, "encounter_corrections/c_ok"), {
          id: "c_ok",
          encounter_id: "enc_firmada",
          author: "Dra. Camila Suárez",
          created_at: serverTimestamp(),
          cipher_text: "nota_corregida_cifrada",
          iv: "iv_corr",
        })
      );
    });

    it("deniega editar una corrección existente (inmutable)", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "encounter_corrections/c1"), {
          id: "c1",
          encounter_id: "enc-123",
          author: "Dra. Camila",
          created_at: new Date(),
          cipher_text: "c",
          iv: "i",
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        updateDoc(doc(ownerDb, "encounter_corrections/c1"), {
          author: "Otro Autor",
        })
      );
    });

    it("deniega borrar una corrección existente (inmutable)", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "encounter_corrections/c1"), {
          id: "c1",
          encounter_id: "enc-123",
          author: "Dra. Camila",
          created_at: new Date(),
          cipher_text: "c",
          iv: "i",
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(deleteDoc(doc(ownerDb, "encounter_corrections/c1")));
    });
  });

  // 7. EVALUACIONES (evaluations) - Firma, inmutabilidad y bloqueo
  describe("Colección evaluations (Firma e Inmutabilidad)", () => {
    it("permite crear y editar un borrador no firmado (is_locked: false)", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "evaluations/ev1"), {
          id: "ev1",
          patient_id: "p1",
          type: "Piso_Pelvico",
          date: "2026-10-12",
          is_locked: false,
          signed_at: null,
          signed_by: null,
          integrity_hash: null,
          cipher_text: "draft_data",
          iv: "iv_draft",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "evaluations/ev1"), {
          cipher_text: "updated_draft_data",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("permite firmar válidamente una evaluación pasando is_locked a true con hash de 64 hex", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "evaluations/ev1"), {
        id: "ev1",
        patient_id: "p1",
        type: "Piso_Pelvico",
        date: "2026-10-12",
        is_locked: false,
        signed_at: null,
        signed_by: null,
        integrity_hash: null,
        cipher_text: "draft_data",
        iv: "iv_draft",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertSucceeds(
        updateDoc(doc(ownerDb, "evaluations/ev1"), {
          is_locked: true,
          signed_at: new Date(),
          signed_by: "Dra. Camila Suárez",
          integrity_hash: VALID_HASH_64,
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega firmar si integrity_hash está ausente o es nulo en evaluations", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "evaluations/ev_no_hash"), {
          id: "ev_no_hash",
          patient_id: "p1",
          type: "Fisioterapia_General",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: null,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega firmar con hash mal formado en evaluations", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "evaluations/ev_bad_hash"), {
          id: "ev_bad_hash",
          patient_id: "p1",
          type: "Fisioterapia_General",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: "hash_muy_corto",
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega escrituras si updated_at es distinto de request.time en evaluations", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "evaluations/ev_fake_time"), {
          id: "ev_fake_time",
          patient_id: "p1",
          type: "Fisioterapia_General",
          date: "2026-10-12",
          is_locked: false,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: new Date("2020-01-01T00:00:00Z"),
        })
      );
    });

    it("deniega editar, borrar o desbloquear una evaluación que ya tiene is_locked: true", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "evaluations/ev_locked"), {
          id: "ev_locked",
          patient_id: "p1",
          type: "Fisioterapia_General",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: VALID_HASH_64,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: new Date(),
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        updateDoc(doc(ownerDb, "evaluations/ev_locked"), {
          cipher_text: "intento_edicion",
          updated_at: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(ownerDb, "evaluations/ev_locked"), {
          is_locked: false,
          updated_at: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(ownerDb, "evaluations/ev_locked")));
    });

    it("deniega cambiar patient_id o created_at en evaluations", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "evaluations/ev_draft"), {
        id: "ev_draft",
        patient_id: "p1",
        type: "Fisioterapia_General",
        date: "2026-10-12",
        is_locked: false,
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertFails(
        updateDoc(doc(ownerDb, "evaluations/ev_draft"), {
          patient_id: "otro_paciente",
          updated_at: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(ownerDb, "evaluations/ev_draft"), {
          created_at: new Date("2024-01-01"),
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 8. EVOLUCIONES (encounters) - Firma, inmutabilidad y bloqueo
  describe("Colección encounters (Firma e Inmutabilidad)", () => {
    it("permite crear y editar un borrador no firmado en encounters", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await assertSucceeds(
        setDoc(doc(ownerDb, "encounters/enc1"), {
          id: "enc1",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: false,
          signed_at: null,
          integrity_hash: null,
          cipher_text: "draft_enc",
          iv: "iv_enc",
          created_at: createdAt,
          updated_at: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(ownerDb, "encounters/enc1"), {
          cipher_text: "updated_enc_draft",
          updated_at: serverTimestamp(),
        })
      );
    });

    it("permite firmar válidamente una evolución pasando is_locked a true con hash de 64 hex", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "encounters/enc1"), {
        id: "enc1",
        patient_id: "p1",
        appointment_id: "a1",
        date: "2026-10-12",
        is_locked: false,
        signed_at: null,
        integrity_hash: null,
        cipher_text: "draft_enc",
        iv: "iv_enc",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertSucceeds(
        updateDoc(doc(ownerDb, "encounters/enc1"), {
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: VALID_HASH_64,
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega firmar si integrity_hash está ausente o es nulo en encounters", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "encounters/enc_no_hash"), {
          id: "enc_no_hash",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: null,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega firmar con hash mal formado en encounters", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "encounters/enc_bad_hash"), {
          id: "enc_bad_hash",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: "hash_mal_formado_xyz",
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega escrituras si updated_at es distinto de request.time en encounters", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, "encounters/enc_fake_time"), {
          id: "enc_fake_time",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: false,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: new Date("2021-01-01"),
        })
      );
    });

    it("deniega editar, borrar o desbloquear una evolución que ya tiene is_locked: true", async () => {
      await testEnv.withSecurityRulesDisabled(async (adminContext) => {
        await setDoc(doc(adminContext.firestore(), "encounters/enc_locked"), {
          id: "enc_locked",
          patient_id: "p1",
          appointment_id: "a1",
          date: "2026-10-12",
          is_locked: true,
          signed_at: new Date(),
          integrity_hash: VALID_HASH_64,
          cipher_text: "c",
          iv: "i",
          created_at: new Date(),
          updated_at: new Date(),
        });
      });

      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        updateDoc(doc(ownerDb, "encounters/enc_locked"), {
          cipher_text: "intento_modificacion_firmado",
          updated_at: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(ownerDb, "encounters/enc_locked"), {
          is_locked: false,
          updated_at: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(ownerDb, "encounters/enc_locked")));
    });

    it("deniega cambiar patient_id o created_at en encounters", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const createdAt = new Date();
      await setDoc(doc(ownerDb, "encounters/enc_draft"), {
        id: "enc_draft",
        patient_id: "p1",
        appointment_id: "a1",
        date: "2026-10-12",
        is_locked: false,
        cipher_text: "c",
        iv: "i",
        created_at: createdAt,
        updated_at: serverTimestamp(),
      });

      await assertFails(
        updateDoc(doc(ownerDb, "encounters/enc_draft"), {
          patient_id: "p2",
          updated_at: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(ownerDb, "encounters/enc_draft"), {
          created_at: new Date("2023-01-01"),
          updated_at: serverTimestamp(),
        })
      );
    });
  });

  // 9. METADATOS CRIPTOGRÁFICOS: user_crypto_keys
  describe("Colección user_crypto_keys", () => {
    it("permite guardar metadatos con 600.000 iteraciones y created_at como string ISO (cryptoSession)", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertSucceeds(
        setDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`), {
          salt_pass: "salt_pass_base64_32bytes",
          iterations: 600000,
          salt_recovery: "salt_recovery_base64_32bytes",
          wrapped_dek_pass: "wrapped_dek_pass_base64",
          wrapped_dek_recovery: "wrapped_dek_recovery_base64",
          created_at: new Date().toISOString(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("deniega guardar metadatos con menos de 600.000 iteraciones", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertFails(
        setDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`), {
          salt_pass: "salt_pass_base64",
          iterations: 10000, // Inseguro (< 600.000)
          salt_recovery: "salt_rec_base64",
          wrapped_dek_pass: "wrapped_pass_blob",
          wrapped_dek_recovery: "wrapped_rec_blob",
          created_at: new Date().toISOString(),
          updated_at: serverTimestamp(),
        })
      );
    });

    it("permite lectura exclusivamente al dueño autorizado y deniega a terceros", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      const otherDb = testEnv.authenticatedContext(OTHER_UID).firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      // Guardar con dueño
      await assertSucceeds(
        setDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`), {
          salt_pass: "salt_pass_32b",
          iterations: 600000,
          salt_recovery: "salt_rec_32b",
          wrapped_dek_pass: "wrapped_pass",
          wrapped_dek_recovery: "wrapped_rec",
          created_at: new Date().toISOString(),
          updated_at: serverTimestamp(),
        })
      );

      // Dueño puede leer
      await assertSucceeds(getDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`)));

      // Tercero o no autenticado denegado
      await assertFails(getDoc(doc(otherDb, `user_crypto_keys/${OWNER_UID}`)));
      await assertFails(getDoc(doc(unauthDb, `user_crypto_keys/${OWNER_UID}`)));
    });

    it("prohíbe el borrado de user_crypto_keys incluso por el dueño", async () => {
      const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();
      await assertSucceeds(
        setDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`), {
          salt_pass: "salt_pass_32b",
          iterations: 600000,
          salt_recovery: "salt_rec_32b",
          wrapped_dek_pass: "wrapped_pass",
          wrapped_dek_recovery: "wrapped_rec",
          created_at: new Date().toISOString(),
          updated_at: serverTimestamp(),
        })
      );

      // Intento de borrar denegado
      await assertFails(deleteDoc(doc(ownerDb, `user_crypto_keys/${OWNER_UID}`)));
    });
  });
});

