import { describe, it, expect } from "vitest";
import { TreatmentPlan } from "@/domain/TreatmentPlan";
import {
  ClinicalRecord,
  EncounterRecord,
  EvaluationRecord,
} from "@/domain/ClinicalRecord";
import type { Encounter, Evaluation, PatientPlan } from "@/lib/types";

describe("TreatmentPlan - encapsulamiento del saldo", () => {
  const nuevoPlan = () =>
    new TreatmentPlan({
      id: "plan-1",
      patientId: "pac-1",
      name: "Plan 10 sesiones",
      totalSessions: 10,
      totalFee: 1200000,
      completedSessions: 4,
      paidAmount: 500000,
    });

  it("calcula sesiones restantes, saldo y avance", () => {
    const plan = nuevoPlan();
    expect(plan.remainingSessions).toBe(6);
    expect(plan.pendingBalance).toBe(700000);
    expect(plan.progressPct).toBe(40);
  });

  it("acumula un pago válido y baja el saldo", () => {
    const plan = nuevoPlan();
    plan.registerPayment(200000);
    expect(plan.paidAmount).toBe(700000);
    expect(plan.pendingBalance).toBe(500000);
  });

  it("rechaza un pago que supera el saldo pendiente", () => {
    const plan = nuevoPlan();
    expect(() => plan.registerPayment(800000)).toThrow(/supera el saldo/);
    expect(plan.paidAmount).toBe(500000);
  });

  it("rechaza montos de cero o negativos", () => {
    const plan = nuevoPlan();
    expect(() => plan.registerPayment(0)).toThrow(/mayor que cero/);
    expect(() => plan.registerPayment(-50000)).toThrow(/mayor que cero/);
  });

  it("marca el plan como Completado al cumplir la última sesión", () => {
    const plan = new TreatmentPlan({
      totalSessions: 2,
      totalFee: 240000,
      completedSessions: 1,
    });
    expect(plan.status).toBe("Activo");
    plan.registerSession();
    expect(plan.status).toBe("Completado");
    expect(plan.remainingSessions).toBe(0);
  });

  it("no deja registrar más sesiones de las contratadas", () => {
    const plan = new TreatmentPlan({ totalSessions: 1, totalFee: 0 });
    plan.registerSession();
    expect(() => plan.registerSession()).toThrow(/ya cumplió/);
  });

  it("rechaza un plan con valores negativos", () => {
    expect(() => new TreatmentPlan({ totalSessions: -1, totalFee: 0 })).toThrow();
    expect(() => new TreatmentPlan({ totalSessions: 1, totalFee: -5 })).toThrow();
  });

  it("conserva los datos al convertir desde y hacia la fila de la base", () => {
    const row: PatientPlan = {
      id: "plan-9",
      patient_id: "pac-9",
      plan_name: "Plan corto",
      total_sessions: 4,
      completed_sessions: 2,
      total_fee: 480000,
      paid_amount: 240000,
      status: "Activo",
    };
    expect(TreatmentPlan.fromRow(row).toRow()).toEqual(row);
  });
});

describe("ClinicalRecord - herencia y polimorfismo", () => {
  const evaluacion = () =>
    new EvaluationRecord({
      id: "ev-1",
      patientId: "pac-1",
      date: "2026-12-06",
      type: "Piso_Pelvico",
      clinicalData: { motivo: "dolor lumbar" },
    });

  const evolucion = () =>
    new EncounterRecord({
      id: "en-1",
      patientId: "pac-1",
      appointmentId: "cit-1",
      date: "2026-12-06",
      painScore: 4,
      freeNote: "Mejora la movilidad.",
    });

  it("las dos clases son registros clínicos", () => {
    expect(evaluacion()).toBeInstanceOf(ClinicalRecord);
    expect(evolucion()).toBeInstanceOf(ClinicalRecord);
  });

  it("cada tipo de registro se resume a su manera", () => {
    expect(evaluacion().summary).toBe("Evaluación inicial · Piso pélvico");
    expect(evolucion().summary).toBe("Evolución · dolor 4/10");
  });

  it("cada tipo de registro conoce su propia colección", () => {
    expect(evaluacion().collection).toBe("evaluations");
    expect(evolucion().collection).toBe("encounters");
  });

  it("firmar bloquea el registro y queda sin poder editarse", () => {
    const nota = evolucion();
    expect(nota.isSigned).toBe(false);
    expect(nota.isEditable).toBe(true);

    nota.sign("Ximena Suárez", "hash-de-prueba");

    expect(nota.isSigned).toBe(true);
    expect(nota.isLocked).toBe(true);
    expect(nota.isEditable).toBe(false);
    expect(nota.signedBy).toBe("Ximena Suárez");
    expect(() => nota.assertEditable()).toThrow(/corrección/);
  });

  it("un registro firmado no se puede volver a firmar", () => {
    const nota = evolucion();
    nota.sign("Ximena Suárez", "hash-de-prueba");
    expect(() => nota.sign("Otra persona", "otro-hash")).toThrow(/ya está firmado/);
  });

  it("no firma sin identificar quién firma ni sin hash", () => {
    expect(() => evolucion().sign("", "hash")).toThrow(/quién firma/);
    expect(() => evolucion().sign("Ximena Suárez", "")).toThrow(/hash/);
  });

  it("el dolor solo se acepta entre 0 y 10", () => {
    const fuera = new EncounterRecord({
      id: "en-2",
      patientId: "pac-1",
      appointmentId: "cit-1",
      date: "2026-12-06",
      painScore: 12,
      freeNote: "Nota",
    });
    expect(() => fuera.validate()).toThrow(/entre 0 y 10/);
  });

  it("una nota de evolución vacía no se firma", () => {
    const vacia = new EncounterRecord({
      id: "en-3",
      patientId: "pac-1",
      appointmentId: "cit-1",
      date: "2026-12-06",
      painScore: 3,
    });
    expect(() => vacia.sign("Ximena Suárez", "hash")).toThrow(/no puede quedar vacía/);
  });

  it("una evaluación sin datos clínicos no se firma", () => {
    const sinDatos = new EvaluationRecord({
      id: "ev-2",
      patientId: "pac-1",
      date: "2026-12-06",
      type: "Fisioterapia_General",
    });
    expect(() => sinDatos.sign("Ximena Suárez", "hash")).toThrow(/datos clínicos/);
  });

  it("un registro clínico siempre pertenece a un paciente", () => {
    expect(
      () =>
        new EncounterRecord({
          id: "en-4",
          patientId: "",
          appointmentId: "cit-1",
          date: "2026-12-06",
          painScore: 1,
          freeNote: "Nota",
        })
    ).toThrow(/pertenece a un paciente/);
  });

  it("conserva los datos al convertir desde y hacia la fila de la base", () => {
    const filaEvaluacion: Evaluation = {
      id: "ev-5",
      patient_id: "pac-5",
      date: "2026-11-30",
      type: "Fisioterapia_General",
      clinical_data: { motivo: "control" },
      signed_at: null,
      is_locked: false,
      patient_signature: null,
      integrity_hash: null,
      signed_by: null,
    };
    expect(EvaluationRecord.fromRow(filaEvaluacion).toRow()).toEqual(filaEvaluacion);

    const filaEvolucion: Encounter = {
      id: "en-5",
      patient_id: "pac-5",
      appointment_id: "cit-5",
      date: "2026-11-30",
      eva_pain_score: 6,
      quick_observations: ["Mejora el rango articular"],
      free_note: "",
      signed_at: null,
      is_locked: false,
      integrity_hash: null,
      signed_by: null,
    };
    expect(EncounterRecord.fromRow(filaEvolucion).toRow()).toEqual(filaEvolucion);
  });
});

describe("TreatmentPlan - el plan manda sobre el servicio de la cita", () => {
  const planConServicio = (serviceId?: string) =>
    new TreatmentPlan({
      id: "plan-1",
      patientId: "pac-1",
      name: "Plan 10 sesiones",
      totalSessions: 10,
      totalFee: 1200000,
      completedSessions: 0,
      paidAmount: 0,
      serviceId,
    });

  it("impone su servicio pactado sobre el que traiga la cita", () => {
    const plan = planConServicio("piso_pelvico");
    expect(plan.serviceIdFor("valoracion")).toBe("piso_pelvico");
  });

  it("devuelve el mismo servicio cuando ya coincide", () => {
    const plan = planConServicio("piso_pelvico");
    expect(plan.serviceIdFor("piso_pelvico")).toBe("piso_pelvico");
  });

  it("no impone ninguno si el plan no tiene servicio pactado", () => {
    const plan = planConServicio(undefined);
    expect(plan.serviceIdFor("masoterapia")).toBe("masoterapia");
  });

  it("conserva la regla al reconstruir el plan desde la base de datos", () => {
    const fila: PatientPlan = {
      id: "plan-2",
      patient_id: "pac-1",
      plan_name: "Plan piso pélvico",
      total_sessions: 12,
      completed_sessions: 3,
      total_fee: 900000,
      paid_amount: 300000,
      status: "Activo",
      service_id: "piso_pelvico",
    };
    const plan = TreatmentPlan.fromRow(fila);
    expect(plan.serviceId).toBe("piso_pelvico");
    expect(plan.serviceIdFor("electroterapia")).toBe("piso_pelvico");
    expect(plan.toRow().service_id).toBe("piso_pelvico");
  });
});
