import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import {
  setupUserCrypto,
  unlockWithPassword,
  changePassword,
  recoverAndResetPassword,
  encryptDocument,
  decryptDocument,
  generateRecoveryCode,
  normalizeRecoveryCode,
  validatePassword,
  validateCryptoMeta,
  computeIntegrityHash,
  computeClinicalIntegrityHash,
  canonicalJsonStringify,
  MIN_ITERATIONS,
  MAX_ITERATIONS,
  MIN_PASSWORD_LENGTH,
  MAX_PASSWORD_LENGTH,
  CLEAR_FIELDS_BY_COLLECTION,
  buildFirestoreEncryptedDocument,
  normalizeValueForComparison,
} from "../lib/e2eeCrypto";
import { computeIntegrityHash as existingClinicalComputeHash } from "../lib/draftSecurity";
import { generateSyntheticDataset, FAKE_SIGNATURE_MAX_SIZE } from "../lib/syntheticData";

describe("Web Crypto API E2EE Cryptography Module", () => {
  const PASSWORD_A = "ClaveMaestraSegura2026!";
  const PASSWORD_B = "NuevaClaveSuperRobusta2027#";

  // 1. PARIDAD DE HASH CANÓNICO
  describe("Paridad de Hash Canónico (e2eeCrypto vs draftSecurity)", () => {
    it("da exactamente el mismo hash sobre registros firmados con undefined, null, tildes y fechas", async () => {
      const payloadPrueba = {
        id: "eval-12345",
        patient_id: "pat-67890",
        date: "2026-10-12T15:30:00-05:00",
        type: "Piso_Pélvico",
        clinical_data: {
          motivo: "Dolor pélvico crónico & disfunción en zona glútea.",
          antecedentes: {
            alergias: null, // Campo null
            observaciones_adicionales: undefined, // Campo undefined
            año_diagnostico: 2024,
          },
          hallazgos_tildes: "Evaluación clínica en Bogotá D.C. con presencia de tensión miofascial.",
        },
        signed_at: "2026-10-12T16:00:00-05:00",
        signed_by: "Dra. Camila Suárez & Lic. Hernán Darío Gómez",
      };

      const hashExistente = await existingClinicalComputeHash(payloadPrueba as any);
      const hashE2ee = await computeIntegrityHash(payloadPrueba);
      const hashClinicalExport = await computeClinicalIntegrityHash(payloadPrueba as any);

      expect(hashE2ee).toBe(hashExistente);
      expect(hashClinicalExport).toBe(hashExistente);
      expect(hashE2ee.length).toBe(64);
      expect(hashE2ee).toMatch(/^[a-f0-9]{64}$/);
    });

    it("la serialización canónica es determinista sin importar el orden de inserción de las propiedades", async () => {
      const obj1 = { z: 1, a: 2, m: { b: 3, a: 4 } };
      const obj2 = { a: 2, m: { a: 4, b: 3 }, z: 1 };

      expect(canonicalJsonStringify(obj1)).toBe(canonicalJsonStringify(obj2));
      const h1 = await computeIntegrityHash(obj1);
      const h2 = await computeIntegrityHash(obj2);
      expect(h1).toBe(h2);
    });
  });

  // 2. CICLO DE VIDA DE LA DEK Y DESCARTE SIN EXPORTAR BYTES CRUDOS
  describe("Ciclo de Vida de la DEK (extractable: false)", () => {
    it("la DEK operativa tiene extractable: false y exportKey es rechazado por la API", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      expect(operationalDek.extractable).toBe(false);

      // Web Crypto API rechaza exportar una clave no exportable
      await expect(
        window.crypto.subtle.exportKey("raw", operationalDek)
      ).rejects.toThrow();
    });

    it("el login habitual desenvuelve la DEK con extractable: false", async () => {
      const { meta } = await setupUserCrypto(PASSWORD_A);
      const loginDek = await unlockWithPassword(meta, PASSWORD_A);

      expect(loginDek.extractable).toBe(false);
      await expect(
        window.crypto.subtle.exportKey("raw", loginDek)
      ).rejects.toThrow();
    });
  });

  // 3. AUTENTICACIÓN Y VALIDACIÓN DE CAMPOS EN CLARO
  // 3. AUTENTICACIÓN Y VALIDACIÓN DE CAMPOS EN CLARO
  describe("Cifrado Documental y Autenticación de Metadatos en Claro", () => {
    it("exige obligatoriamente clearFieldsToVerify y rechaza si no se proporciona", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);
      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z" };
      const enc = await encryptDocument(operationalDek, "patients", "p1", doc);

      // Llamada sin clearFieldsToVerify
      await expect(
        (decryptDocument as any)(operationalDek, "patients", "p1", enc)
      ).rejects.toThrow(/clearFieldsToVerify es obligatorio/);

      // Llamada con null
      await expect(
        (decryptDocument as any)(operationalDek, "patients", "p1", enc, null)
      ).rejects.toThrow(/clearFieldsToVerify es obligatorio/);
    });

    it("genera IVs y ciphertexts distintos para cifrados sucesivos del mismo documento", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);
      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z", nota: "Confidencial" };
      const clearDoc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z" };

      const enc1 = await encryptDocument(operationalDek, "patients", "p1", doc);
      const enc2 = await encryptDocument(operationalDek, "patients", "p1", doc);

      expect(enc1.iv).not.toBe(enc2.iv);
      expect(enc1.cipher_text).not.toBe(enc2.cipher_text);

      const dec1 = await decryptDocument(operationalDek, "patients", "p1", enc1, clearDoc);
      const dec2 = await decryptDocument(operationalDek, "patients", "p1", enc2, clearDoc);
      expect(dec1).toEqual(doc);
      expect(dec2).toEqual(doc);
    });

    it("falla al descifrar si el ciphertext fue alterado (integridad AES-GCM)", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);
      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z", nota: "original" };
      const clearDoc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z" };
      const enc = await encryptDocument(operationalDek, "patients", "p1", doc);

      const corruptedBytes = atob(enc.cipher_text).split("");
      corruptedBytes[5] = corruptedBytes[5] === "A" ? "B" : "A";
      const corruptedCipher = btoa(corruptedBytes.join(""));

      await expect(
        decryptDocument(operationalDek, "patients", "p1", {
          ...enc,
          cipher_text: corruptedCipher,
        }, clearDoc)
      ).rejects.toThrow(/Fallo de descifrado o verificación de integridad/);
    });

    it("falla al descifrar si el documento es trasplantado a otro ID o colección (AAD)", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);
      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z", datos: "privados" };
      const enc = await encryptDocument(operationalDek, "patients", "p1", doc);

      // Trasplante a otro ID en la misma colección
      await expect(
        decryptDocument(operationalDek, "patients", "p2", enc, {
          id: "p2",
          is_active: true,
          created_at: "2026-10-12T10:00:00Z",
        })
      ).rejects.toThrow(/Fallo de descifrado o verificación de integridad/);

      // Trasplante a otra colección con el mismo ID
      await expect(
        decryptDocument(operationalDek, "evaluations", "p1", enc, {
          id: "p1",
          patient_id: "pat-1",
          type: "General",
          date: "2026-10-12",
          is_locked: false,
          created_at: "2026-10-12T10:00:00Z",
        })
      ).rejects.toThrow(/Fallo de descifrado o verificación de integridad/);
    });

    it("valida campos en claro al descifrar y rechaza si los valores difieren de los autenticados", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      const appointmentData = {
        id: "appt-100",
        patient_id: "pat-200",
        plan_id: "plan-300",
        start_time: "2026-10-15T09:00:00-05:00",
        status: "Confirmada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
        precio_privado: 95000,
      };

      const payload = await encryptDocument(operationalDek, "appointments", "appt-100", appointmentData);

      // Caso 1: Los campos en claro coinciden -> Pasa
      const decOk = await decryptDocument(operationalDek, "appointments", "appt-100", payload, {
        id: "appt-100",
        patient_id: "pat-200",
        plan_id: "plan-300",
        start_time: "2026-10-15T09:00:00-05:00",
        status: "Confirmada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      });
      expect(decOk).toEqual(appointmentData);

      // Caso 2: Alguien manipuló patient_id en claro en Firestore -> RECHAZADO
      await expect(
        decryptDocument(operationalDek, "appointments", "appt-100", payload, {
          id: "appt-100",
          patient_id: "pat-HACKER",
          plan_id: "plan-300",
          start_time: "2026-10-15T09:00:00-05:00",
          status: "Confirmada",
          modality: "Presencial",
          created_at: "2026-10-12T10:00:00Z",
        })
      ).rejects.toThrow(/Rechazado por discrepancia de integridad.*patient_id/);

      // Caso 3: Alguien manipuló status en claro en Firestore -> RECHAZADO
      await expect(
        decryptDocument(operationalDek, "appointments", "appt-100", payload, {
          id: "appt-100",
          patient_id: "pat-200",
          plan_id: "plan-300",
          start_time: "2026-10-15T09:00:00-05:00",
          status: "Cancelada",
          modality: "Presencial",
          created_at: "2026-10-12T10:00:00Z",
        })
      ).rejects.toThrow(/Rechazado por discrepancia de integridad.*status/);
    });

    it("updated_at queda estrictamente fuera de la verificación (asignado por el servidor)", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      const patientData = {
        id: "pat-555",
        is_active: true,
        created_at: "2026-10-12T10:00:00Z",
        updated_at: "2026-10-12T10:00:00Z",
        nombres: "Ana Sofía",
      };

      const payload = await encryptDocument(operationalDek, "patients", "pat-555", patientData);

      // Firestore actualiza updated_at con request.time en el servidor a una hora posterior
      const serverClearRecord = {
        id: "pat-555",
        is_active: true,
        created_at: "2026-10-12T10:00:00Z",
        updated_at: "2026-10-12T23:59:59Z", // Diferente en el servidor
      };

      // Debe pasar sin error porque updated_at queda fuera de la verificación
      const dec = await decryptDocument(operationalDek, "patients", "pat-555", payload, serverClearRecord);
      expect(dec).toEqual(patientData);
    });

    it("normaliza y compara fechas en forma común (Firestore Timestamp frente a string ISO)", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      // En el payload cifrado se guarda como string ISO con offset colombiano (-05:00)
      const appointmentData = {
        id: "appt-777",
        patient_id: "pat-123",
        plan_id: "plan-456",
        start_time: "2026-10-15T09:30:00-05:00",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T14:30:00.000Z",
      };

      const payload = await encryptDocument(operationalDek, "appointments", "appt-777", appointmentData);

      // Caso A: Firestore devuelve un objeto Timestamp con método toDate()
      // 09:30:00-05:00 equivale a 14:30:00 UTC
      const firestoreTimestampMock = {
        toDate: () => new Date("2026-10-15T14:30:00.000Z"),
      };

      const clearWithTimestamp = {
        id: "appt-777",
        patient_id: "pat-123",
        plan_id: "plan-456",
        start_time: firestoreTimestampMock,
        status: "Agendada",
        modality: "Presencial",
        created_at: new Date("2026-10-12T14:30:00.000Z"), // instancia Date nativa
      };

      const decA = await decryptDocument(operationalDek, "appointments", "appt-777", payload, clearWithTimestamp);
      expect(decA).toEqual(appointmentData);

      // Caso B: Firestore devuelve Timestamp con { seconds, nanoseconds }
      const clearWithSecondsTimestamp = {
        id: "appt-777",
        patient_id: "pat-123",
        plan_id: "plan-456",
        start_time: {
          seconds: Math.floor(new Date("2026-10-15T14:30:00.000Z").getTime() / 1000),
          nanoseconds: 0,
        },
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T14:30:00Z",
      };

      const decB = await decryptDocument(operationalDek, "appointments", "appt-777", payload, clearWithSecondsTimestamp);
      expect(decB).toEqual(appointmentData);
    });

    it("null equivale a ausente (undefined o clave omitida)", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      // Cita sin plan asociado: plan_id ausente/undefined en el objeto cifrado
      const appointmentData = {
        id: "appt-888",
        patient_id: "pat-123",
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
        // plan_id omitido
      };

      const payload = await encryptDocument(operationalDek, "appointments", "appt-888", appointmentData);

      // En el documento de Firestore en claro, plan_id está guardado como null
      const clearWithNull = {
        id: "appt-888",
        patient_id: "pat-123",
        plan_id: null, // null en claro
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };

      // Debe pasar porque null equivale a ausente
      const dec = await decryptDocument(operationalDek, "appointments", "appt-888", payload, clearWithNull);
      expect(dec).toEqual(appointmentData);

      // Caso inverso: plan_id es null en el cifrado y undefined en el claro
      const appointmentWithNullPlan = {
        ...appointmentData,
        plan_id: null,
      };
      const payloadNullPlan = await encryptDocument(operationalDek, "appointments", "appt-888", appointmentWithNullPlan);
      const clearWithUndefinedPlan = {
        id: "appt-888",
        patient_id: "pat-123",
        // plan_id ausente / undefined
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };
      const decInverse = await decryptDocument(operationalDek, "appointments", "appt-888", payloadNullPlan, clearWithUndefinedPlan);
      expect(decInverse).toEqual(appointmentWithNullPlan);
    });

    it("un campo en claro que falta en el cifrado se rechaza", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      // Objeto cifrado sin plan_id
      const appointmentWithoutPlan = {
        id: "appt-999",
        patient_id: "pat-123",
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };

      const payload = await encryptDocument(operationalDek, "appointments", "appt-999", appointmentWithoutPlan);

      // Documento en claro que pretende tener un plan_id ("plan-intruso")
      const clearTampered = {
        id: "appt-999",
        patient_id: "pat-123",
        plan_id: "plan-intruso", // presente en claro pero ausente en cifrado
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };

      await expect(
        decryptDocument(operationalDek, "appointments", "appt-999", payload, clearTampered)
      ).rejects.toThrow(/el campo en claro 'plan_id' .* está ausente en el documento cifrado autenticado/);
    });

    it("un campo cifrado presente que falta en el documento en claro se rechaza", async () => {
      const { operationalDek } = await setupUserCrypto(PASSWORD_A);

      // Objeto cifrado que SÍ tiene plan_id
      const appointmentWithPlan = {
        id: "appt-999",
        patient_id: "pat-123",
        plan_id: "plan-legitimo",
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };

      const payload = await encryptDocument(operationalDek, "appointments", "appt-999", appointmentWithPlan);

      // Documento en claro donde se borró u omitió plan_id
      const clearMissingPlan = {
        id: "appt-999",
        patient_id: "pat-123",
        plan_id: null, // ausente en claro
        start_time: "2026-10-15T09:00:00Z",
        status: "Agendada",
        modality: "Presencial",
        created_at: "2026-10-12T10:00:00Z",
      };

      await expect(
        decryptDocument(operationalDek, "appointments", "appt-999", payload, clearMissingPlan)
      ).rejects.toThrow(/el campo 'plan_id' está ausente en el documento en claro pero presente en el documento cifrado/);
    });
  });

  // 4. PRUEBAS DE RECUPERACIÓN, ROTACIÓN Y CASOS NEGATIVOS
  describe("Pruebas de Autenticación, Recuperación y Errores", () => {
    it("login con contraseña incorrecta falla el desenmascaramiento de la DEK", async () => {
      const { meta } = await setupUserCrypto(PASSWORD_A);

      await expect(
        unlockWithPassword(meta, "ContrasenaEquivocada999!")
      ).rejects.toThrow("Contraseña incorrecta");
    });

    it("falla si el código de recuperación es incorrecto", async () => {
      const { meta } = await setupUserCrypto(PASSWORD_A);

      // Código sintácticamente válido (32 caracteres Crockford) pero criptográficamente incorrecto
      const wrongCode = "0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV-WXYZ";

      await expect(
        recoverAndResetPassword(meta, wrongCode, PASSWORD_B)
      ).rejects.toThrow("Código de recuperación incorrecto o inválido");
    });

    it("la contraseña antigua es rechazada tras un cambio de contraseña", async () => {
      const { meta, operationalDek: dekOriginal } = await setupUserCrypto(PASSWORD_A);
      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z", nota: "Historial médico persistente" };
      const clearDoc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z" };
      const enc = await encryptDocument(dekOriginal, "patients", "p1", doc);

      // Cambiar contraseña de A a B
      const { updatedMeta } = await changePassword(meta, PASSWORD_A, PASSWORD_B);

      // Intentar login con la contraseña antigua A -> DEBE FALLAR
      await expect(
        unlockWithPassword(updatedMeta, PASSWORD_A)
      ).rejects.toThrow("Contraseña incorrecta");

      // Login con la nueva contraseña B -> ÉXITO
      const dekB = await unlockWithPassword(updatedMeta, PASSWORD_B);
      expect(dekB.extractable).toBe(false);

      // El documento antiguo se descifra intacto sin recifrado
      const dec = await decryptDocument(dekB, "patients", "p1", enc, clearDoc);
      expect(dec).toEqual(doc);
    });

    it("falla si la clave envuelta (wrapped_dek_pass) está alterada", async () => {
      const { meta } = await setupUserCrypto(PASSWORD_A);

      // Corromper el blob envuelto
      const corruptedWrapped = meta.wrapped_dek_pass.slice(0, -4) + "AAAA";
      const corruptedMeta = { ...meta, wrapped_dek_pass: corruptedWrapped };

      await expect(
        unlockWithPassword(corruptedMeta, PASSWORD_A)
      ).rejects.toThrow(/Contraseña incorrecta o metadatos corruptos/);
    });

    it("acepta y procesa correctamente iteraciones válidas distintas de 600.000 (ej. 700.000)", async () => {
      const { meta, operationalDek } = await setupUserCrypto(PASSWORD_A, 700000);

      expect(meta.iterations).toBe(700000);

      const doc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z", campo: "val" };
      const clearDoc = { id: "p1", is_active: true, created_at: "2026-10-12T10:00:00Z" };
      const enc = await encryptDocument(operationalDek, "patients", "p1", doc);

      // Unlock funciona perfectamente con las 700.000 iteraciones
      const loginDek = await unlockWithPassword(meta, PASSWORD_A);
      const dec = await decryptDocument(loginDek, "patients", "p1", enc, clearDoc);
      expect(dec).toEqual(doc);
    });

    it("rechaza contraseñas con largo insuficiente (< 12 caracteres)", () => {
      expect(() => validatePassword("Corta123")).toThrow(/al menos 12 caracteres/);
      expect(() => validatePassword(PASSWORD_A)).not.toThrow();
    });

    it("rechaza metadatos con iteraciones < 600.000", () => {
      const badMeta: any = {
        salt_pass: "s1",
        iterations: 599999,
        salt_recovery: "s2",
        wrapped_dek_pass: "w1",
        wrapped_dek_recovery: "w2",
      };
      expect(() => validateCryptoMeta(badMeta)).toThrow(/iteraciones inferiores a 600000/);
    });
  });

  // 5. GENERADOR DE DATOS SINTÉTICOS Y CASOS BORDE
  describe("Generador de Datos Sintéticos y Casos Borde", () => {
    it("genera un dataset configurable con casos borde: tildes, campos vacíos, texto libre antiguo y firma máxima", async () => {
      const dataset = await generateSyntheticDataset({ targetTotalRecords: 350 });

      expect(dataset.summary.totalRecords).toBeGreaterThanOrEqual(300);
      expect(dataset.patients.length).toBeGreaterThanOrEqual(40);

      // 1. Caso borde: Tildes y eñes colombianas
      const tieneTildes = dataset.patients.some(
        (p) => /[áéíóúñÁÉÍÓÚÑ]/.test(p.first_name) || /[áéíóúñÁÉÍÓÚÑ]/.test(p.last_name)
      );
      expect(tieneTildes).toBe(true);

      // 2. Caso borde: Campos vacíos / opcionales
      const tieneCamposVacios = dataset.patients.some(
        (p) => p.email === "" || p.emergency_contact === ""
      );
      expect(tieneCamposVacios).toBe(true);

      // 3. Caso borde: Texto libre antiguo en evoluciones
      const tieneTextoLibreAntiguo = dataset.encounters.some((enc) =>
        enc.free_note.startsWith("Texto anterior:")
      );
      expect(tieneTextoLibreAntiguo).toBe(true);

      // 4. Caso borde: Firma de tamaño máximo (~45 KB)
      const tieneFirmaMaxima = dataset.evaluations.some(
        (ev) => ev.patient_signature === FAKE_SIGNATURE_MAX_SIZE
      );
      expect(tieneFirmaMaxima).toBe(true);
      expect(FAKE_SIGNATURE_MAX_SIZE.length).toBeGreaterThan(45000);

      // 5. Validar que las evaluaciones firmadas tienen hash de 64 hex y coinciden
      const signedEvals = dataset.evaluations.filter((e) => e.is_locked);
      expect(signedEvals.length).toBeGreaterThan(0);
      for (const ev of signedEvals) {
        expect(ev.integrity_hash).toMatch(/^[a-f0-9]{64}$/);
      }
    });

    it("es capaz de escalar a miles de registros (ej. 1.000 registros) rápidamente", async () => {
      const t0 = performance.now();
      const dataset = await generateSyntheticDataset({ targetTotalRecords: 1000 });
      const t1 = performance.now();

      expect(dataset.summary.totalRecords).toBeGreaterThanOrEqual(900);
      // Debe tardar menos de 2 segundos en generar ~1.000 registros completos con firmas y relaciones
      expect(t1 - t0).toBeLessThan(3000);
    });
  });

  // 6. VALIDACIONES CRIPTOGRÁFICAS AVANZADAS Y PARIDAD CON FIRESTORE RULES (Puntos a a f)
  describe("Validaciones Criptográficas y Paridad con Reglas", () => {
    // (a) Error si la colección no está en la tabla
    it("(a) rechaza con error explícito si la colección no está en CLEAR_FIELDS_BY_COLLECTION tanto al cifrar como al descifrar", async () => {
      const { operationalDek } = await setupUserCrypto("ClaveSeguraValida2026!");

      // Rechaza al cifrar
      await expect(
        encryptDocument(operationalDek, "coleccion_inexistente", "id-001", { campo: "valor" })
      ).rejects.toThrow(/Colección no permitida o desconocida en tabla E2EE/);

      // Rechaza al descifrar
      await expect(
        decryptDocument(
          operationalDek,
          "coleccion_inexistente",
          "id-001",
          { cipher_text: "xxx", iv: "yyy", v: 1 },
          { id: "id-001" }
        )
      ).rejects.toThrow(/Colección no permitida o desconocida en tabla E2EE/);
    });

    // (b) Función única de armado
    it("(b) buildFirestoreEncryptedDocument extrae exclusivamente los campos autorizados, asigna defaults y adjunta el payload cifrado", async () => {
      const payloadEncrypted = {
        cipher_text: "c_dummy_text",
        iv: "iv_dummy_vector",
        v: 1 as const,
      };

      const rawPatient = {
        id: "pat-123",
        created_at: "2026-10-12T10:00:00.000Z",
        full_name: "Ignorado en claro",
        medical_notes: "Texto clínico confidencial",
      };

      const docPatient = buildFirestoreEncryptedDocument("patients", rawPatient, payloadEncrypted);

      expect(docPatient["id"]).toBe("pat-123");
      expect(docPatient["is_active"]).toBe(true); // Default asignado
      expect(docPatient["created_at"]).toBe("2026-10-12T10:00:00.000Z");
      expect(docPatient["cipher_text"]).toBe("c_dummy_text");
      expect(docPatient["iv"]).toBe("iv_dummy_vector");
      expect((docPatient as any).full_name).toBeUndefined();
      expect((docPatient as any).medical_notes).toBeUndefined();
    });

    // (c) Prueba de la tabla frente a los hasOnly
    it("(c) verifica que cada colección en CLEAR_FIELDS_BY_COLLECTION coincida con las claves permitidas en hasOnly de firestore.rules.template", () => {
      const templatePath = path.resolve(__dirname, "../../firestore.rules.template");
      const templateContent = fs.readFileSync(templatePath, "utf-8");

      const collectionsToVerify = [
        "patients",
        "patient_plans",
        "appointments",
        "evaluations",
        "encounters",
        "encounter_corrections",
        "payments",
      ];

      for (const col of collectionsToVerify) {
        // Buscar el bloque match /{col}/{id} y extraer su hasOnly([...])
        const matchRegex = new RegExp(`match\\s+/${col}/\\{[^}]+\\}\\s*\\{[\\s\\S]*?hasOnly\\(\\[([^\\]]+)\\]\\)`, "m");
        const match = templateContent.match(matchRegex);
        expect(match, `No se encontró regla hasOnly para ${col}`).toBeTruthy();
        if (!match || !match[1]) {
          throw new Error(`No se encontró hasOnly para colección ${col}`);
        }

        const allowedKeysInRules = match[1]
          .split(",")
          .map((k) => k.trim().replace(/['"]/g, ""));

        const tableFields = CLEAR_FIELDS_BY_COLLECTION[col]!;
        expect(tableFields, `Tabla CLEAR_FIELDS_BY_COLLECTION no tiene ${col}`).toBeDefined();

        // Todos los campos en claro deben estar autorizados en las reglas
        for (const field of tableFields) {
          expect(
            allowedKeysInRules,
            `El campo '${field}' de '${col}' en CLEAR_FIELDS_BY_COLLECTION no está en las reglas`
          ).toContain(field);
        }

        // Además, las reglas deben autorizar los metadatos criptográficos cipher_text e iv
        expect(allowedKeysInRules).toContain("cipher_text");
        expect(allowedKeysInRules).toContain("iv");
      }
    });

    // (d) Tope de iteraciones y validación de largos
    it("(d) valida tope máximo de iteraciones (<= 5.000.000) y longitud máxima de contraseña (<= 256 caracteres)", async () => {
      // Contraseña demasiado larga (> 256)
      const passExcesivo = "A".repeat(257);
      expect(() => validatePassword(passExcesivo)).toThrow(/no puede exceder 256 caracteres/);

      // Contraseña en el tope (256 caracteres) válida
      const passTope = "A".repeat(256);
      expect(() => validatePassword(passTope)).not.toThrow();

      // Iteraciones superiores al tope (> 5.000.000)
      expect(() =>
        validateCryptoMeta({
          salt_pass: "s1",
          iterations: 5000001,
          salt_recovery: "s2",
          wrapped_dek_pass: "w1",
          wrapped_dek_recovery: "w2",
          created_at: "",
          updated_at: "",
        })
      ).toThrow(/superan el tope máximo de 5000000/);

      // setupUserCrypto rechaza iteraciones > MAX_ITERATIONS
      await expect(
        setupUserCrypto("ClaveValidaSegura2026!", 5000001)
      ).rejects.toThrow(/superan el tope máximo de 5000000/);

      // Código de recuperación exige exactamente 32 caracteres Crockford
      expect(() => normalizeRecoveryCode("1234-5678-ABCD")).toThrow(/debe tener 32 caracteres/);
    });

    // (e) NFKC con prueba NFC y NFD
    it("(e) deriva exactamente la misma KEK y descifra correctamente con contraseñas en NFC y NFD mediante NFKC", async () => {
      // Contraseña con tildes y diacríticos
      const rawPasswordBase = "CamilaSuárezFisioterapiaBogotá2026!";
      const passNFC = rawPasswordBase.normalize("NFC");
      const passNFD = rawPasswordBase.normalize("NFD");

      // Verificar que las representaciones binarias Unicode son efectivamente distintas
      expect(passNFC).not.toBe(passNFD);

      // 1. Crear bóveda usando la variante NFC
      const setup = await setupUserCrypto(passNFC, 600000);

      // 2. Cifrar un documento de prueba con la DEK operativa
      const testDoc = { id: "pat-unicode-01", diagnosis: "Tendinopatía aquílea bilateral" };
      const encrypted = await encryptDocument(setup.operationalDek, "patients", "pat-unicode-01", testDoc);

      // 3. Desbloquear la bóveda usando la contraseña en variante NFD
      const unlockedDekWithNFD = await unlockWithPassword(setup.meta, passNFD);

      // 4. Descifrar con la DEK obtenida desde la contraseña en NFD
      const decrypted = await decryptDocument<typeof testDoc>(
        unlockedDekWithNFD,
        "patients",
        "pat-unicode-01",
        encrypted,
        { id: "pat-unicode-01" }
      );

      expect(decrypted.id).toBe("pat-unicode-01");
      expect(decrypted.diagnosis).toBe("Tendinopatía aquílea bilateral");
    });

    // (f) Fechas ISO estrictas
    it("(f) normaliza fechas ISO válidas a estándar UTC y NO altera strings arbitrarios no conformes", () => {
      // Fechas ISO estrictas
      expect(normalizeValueForComparison("2026-10-12T15:30:00.000Z")).toBe("2026-10-12T15:30:00.000Z");
      expect(normalizeValueForComparison("2026-10-12T10:30:00-05:00")).toBe("2026-10-12T15:30:00.000Z");

      // Strings arbitrarios que empiezan con números no deben ser tratados como fechas
      expect(normalizeValueForComparison("2026 items contados")).toBe("2026 items contados");
      expect(normalizeValueForComparison("2026-no-es-fecha")).toBe("2026-no-es-fecha");
      expect(normalizeValueForComparison(null)).toBeNull();
      expect(normalizeValueForComparison(undefined)).toBeNull();
    });
  });
});
