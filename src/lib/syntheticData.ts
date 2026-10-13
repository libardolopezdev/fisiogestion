import { Patient, PatientPlan, Appointment, Evaluation, Encounter, Correction, Payment } from "./types";
import { computeClinicalIntegrityHash } from "./e2eeCrypto";

const NOMBRES_COLOMBIANOS = [
  "Ángela", "Camila", "Mariana", "Sofía", "Isabella", "Daniela", "Luciana", "Gabriela",
  "Hernán Darío", "Santiago", "Sebastián", "Alejandro", "Nicolás", "Samuel", "Andrés Felipe", "David"
];

const APELLIDOS_COLOMBIANOS = [
  "Gómez-Peñaloza", "Restrepo", "Jaramillo", "Londoño", "Muñoz", "Cardona", "Gutiérrez", "Peláez",
  "Suárez", "Ospina", "Montoya", "Valencia", "Álvarez", "Castillo", "Herrera", "Vargas"
];

const EPS_LIST = ["Sura", "Sanitas", "Compensar", "Salud Total", "Coomeva", "Particular"];
const CIUDADES = ["Medellín", "Bogotá D.C.", "Envigado", "Bello", "Rionegro"];
const SERVICIOS = [
  "Fisioterapia General & Rehabilitación",
  "Piso Pélvico Especializado",
  "Rehabilitación Postquirúrgica",
  "Descarga Muscular & Terapia Miofascial"
];
const MODALIDADES: ("consultorio" | "domicilio" | "virtual")[] = ["consultorio", "domicilio", "virtual"];

// Firma sintética estándar (~12 KB)
const FAKE_SIGNATURE_NORMAL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAZAAAADICAYAAADG14FYAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAGXRFWHRTb2Z0d2FyZQB3d3cuaW5rc2NhcGUub3Jnm+48GgAAIABJREFUeJzs" +
  "A".repeat(12000) +
  "==";

// Caso borde: Firma sintética de tamaño máximo (~45 KB, prueba límite de canvas sin romper 1 MiB)
export const FAKE_SIGNATURE_MAX_SIZE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABLAAAAPoCAYAAACmK8uHAAAACXBIWXMAAC4jAAAuIwF4pT92AAAAGXRFWHRTb2Z0d2FyZQB3d3cuaW5rc2NhcGUub3Jnm+48GgAAIABJREFUeJzs" +
  "B".repeat(45000) +
  "==";

export interface SyntheticDatabase {
  patients: Patient[];
  patient_plans: PatientPlan[];
  appointments: Appointment[];
  evaluations: Evaluation[];
  encounters: Encounter[];
  encounter_corrections: Correction[];
  payments: Payment[];
  summary: {
    totalRecords: number;
    totalPatients: number;
    totalPlans: number;
    totalAppointments: number;
    totalEvaluations: number;
    signedEvaluations: number;
    totalEncounters: number;
    signedEncounters: number;
    totalCorrections: number;
    totalPayments: number;
  };
}

export async function generateSyntheticDataset(options?: {
  targetTotalRecords?: number;
}): Promise<SyntheticDatabase> {
  const targetTotal = options?.targetTotalRecords ?? 350;
  // Cada paciente genera en promedio ~7 registros vinculados (1 paciente, 1 plan, 2 citas, 1 evaluación, 1 evolución con corrección, 1 pago)
  const patientCount = Math.max(10, Math.floor(targetTotal / 7));

  const patients: Patient[] = [];
  const patient_plans: PatientPlan[] = [];
  const appointments: Appointment[] = [];
  const evaluations: Evaluation[] = [];
  const encounters: Encounter[] = [];
  const encounter_corrections: Correction[] = [];
  const payments: Payment[] = [];

  for (let i = 0; i < patientCount; i++) {
    const pId = crypto.randomUUID();
    const firstName = NOMBRES_COLOMBIANOS[i % NOMBRES_COLOMBIANOS.length]!;
    const lastName = APELLIDOS_COLOMBIANOS[(i * 3) % APELLIDOS_COLOMBIANOS.length]!;
    const docNum = (1000000000 + i * 137).toString();

    // Casos borde: tildes, eñes, campos vacíos y baja lógica
    const hasEmptyFields = i % 7 === 0;
    const isInactive = i === patientCount - 1;

    const patient: Patient = {
      id: pId,
      document_type: "CC",
      document_number: docNum,
      first_name: firstName,
      last_name: lastName,
      dob: "1988-07-22",
      gender: i % 2 === 0 ? "Femenino" : "Masculino",
      marital_status: i % 3 === 0 ? "Casado(a)" : "Soltero(a)",
      occupation: i % 2 === 0 ? "Diseñadora Gráfica" : "Contador Público",
      phone: `300${(1000000 + i * 23).toString()}`,
      email: hasEmptyFields ? "" : `${firstName.toLowerCase().replace(/[\s-áéíóú]/g, "")}.${lastName.toLowerCase().replace(/[\s-áéíóúñ]/g, "")}@ejemplo.com`,
      address: `Carrera ${15 + (i % 60)} # ${30 + (i % 50)}-${10 + (i % 80)}`,
      department: "Antioquia",
      municipality: CIUDADES[i % CIUDADES.length]!,
      insurance: EPS_LIST[i % EPS_LIST.length]!,
      patient_type: "Cotizante",
      coverage: "Plan Complementario EPS",
      emergency_contact: hasEmptyFields ? "" : `Familiar de ${firstName}`,
      emergency_phone: hasEmptyFields ? "" : "3115550199",
      is_active: !isInactive,
    };
    patients.push(patient);

    // 1 Plan por paciente
    const planId = crypto.randomUUID();
    const plan: PatientPlan = {
      id: planId,
      patient_id: pId,
      plan_name: `Paquete de 10 Sesiones - ${SERVICIOS[i % SERVICIOS.length]}`,
      total_sessions: 10,
      completed_sessions: (i % 10) + 1,
      total_fee: 950000,
      paid_amount: 475000,
      status: i % 4 === 0 ? "Completado" : "Activo",
    };
    patient_plans.push(plan);

    // 2 Citas por paciente
    for (let a = 0; a < 2; a++) {
      const apptId = crypto.randomUUID();
      const isAttended = a === 0;

      const appt: Appointment = {
        id: apptId,
        patient_id: pId,
        service_id: hasEmptyFields ? "" : "srv-fisioterapia",
        plan_id: planId,
        modality: MODALIDADES[(i + a) % MODALIDADES.length]!,
        start_time: `2026-10-${10 + (a % 15)}T09:00:00-05:00`,
        end_time: `2026-10-${10 + (a % 15)}T10:00:00-05:00`,
        status: isAttended ? "Asistió" : "Confirmada",
        address: patient.address,
        price: 95000,
      };
      appointments.push(appt);

      // Si asistió, generar evolución (encounter)
      if (isAttended) {
        const encId = crypto.randomUUID();
        const isSigned = i % 2 === 0;
        const signedAt = isSigned ? "2026-10-10T10:15:00-05:00" : null;

        // Caso borde: texto libre antiguo en algunas evoluciones
        const isLegacyFreeText = i % 5 === 0;
        const freeNoteText = isLegacyFreeText
          ? "Texto anterior: Paciente atendido previamente en formato no estructurado. Refiere dolor lumbar EVA 7/10 con irradiación a miembro inferior derecho. Se realiza terapia manual con buena tolerancia."
          : `Paciente refiere evolución favorable en sesión ${i + 1}. Disminución de dolor a la palpación en zona paravertebral.`;

        const encPayload: Encounter = {
          id: encId,
          patient_id: pId,
          appointment_id: apptId,
          date: "2026-10-10",
          eva_pain_score: i % 10,
          quick_observations: hasEmptyFields ? [] : ["Contractura moderada", "Tolerancia adecuada"],
          free_note: freeNoteText,
          signed_at: signedAt,
          is_locked: isSigned,
        };
        encounters.push(encPayload);

        // Si la evolución está firmada, añadir corrección al 30% de ellas
        if (isSigned && i % 3 === 0) {
          const corrId = crypto.randomUUID();
          const correction: Correction = {
            id: corrId,
            encounter_id: encId,
            text: `Aclaración y anexo médico: Se añade recomendación de pausas activas y ejercicios respiratorios para realizar en casa por Dra. Camila Suárez.`,
            author: "Dra. Camila Suárez",
            date: "2026-10-10T11:00:00-05:00",
          };
          encounter_corrections.push(correction);
        }
      }
    }

    // 1 Evaluación clínica por paciente
    const evalId = crypto.randomUUID();
    const evalSigned = i % 3 !== 0; // ~67% firmadas, 33% borradores
    const evalSignedAt = evalSigned ? "2026-10-08T15:30:00-05:00" : null;
    const evalSignedBy = evalSigned ? "Dra. Camila Suárez" : null;

    // Caso borde: firma de tamaño máximo en el paciente índice 2
    const signatureToUse = i === 2 ? FAKE_SIGNATURE_MAX_SIZE : FAKE_SIGNATURE_NORMAL;

    const clinicalData = {
      motivo_consulta: "Valoración fisioterapéutica por lumbago mecánico y disfunción pélvica.",
      antecedentes: {
        patologicos: "Ninguno",
        quirurgicos: i % 2 === 0 ? "Cesárea previa" : "Apendicectomía",
        alergias: hasEmptyFields ? "" : "Penicilina",
      },
      examen_fisico: {
        movilidad: "Limitada en flexión anterior",
        fuerza_muscular: "Escala Daniels 4/5",
        palpacion: "Puntos gatillo miofasciales activos en cuadrado lumbar",
      },
      diagnostico_cie10: "M54.5 - Lumbago no especificado",
      plan_tratamiento: "10 sesiones de fortalecimiento y terapia manual.",
    };

    let integrityHash: string | null = null;
    if (evalSigned) {
      // Cálculo estricto con la función clínica existente para firmas
      integrityHash = await computeClinicalIntegrityHash({
        id: evalId,
        patient_id: pId,
        date: "2026-10-08",
        type: i % 2 === 0 ? "Fisioterapia_General" : "Piso_Pelvico",
        clinical_data: clinicalData,
        signed_at: evalSignedAt,
        signed_by: evalSignedBy ?? undefined,
      });
    }

    const evaluation: Evaluation = {
      id: evalId,
      patient_id: pId,
      date: "2026-10-08",
      type: i % 2 === 0 ? "Fisioterapia_General" : "Piso_Pelvico",
      clinical_data: clinicalData,
      signed_at: evalSignedAt,
      is_locked: evalSigned,
      patient_signature: evalSigned ? signatureToUse : null,
      integrity_hash: integrityHash,
      signed_by: evalSignedBy,
    };
    evaluations.push(evaluation);

    // 1 Pago por paciente
    const payId = crypto.randomUUID();
    const payment: Payment = {
      id: payId,
      patient_id: pId,
      appointment_id: appointments[0]?.id ?? "",
      plan_id: planId,
      amount: 475000,
      method: i % 2 === 0 ? "Transferencia Bancolombia" : "Efectivo",
      date: "2026-10-08",
    };
    payments.push(payment);
  }

  const summary = {
    totalRecords:
      patients.length +
      patient_plans.length +
      appointments.length +
      evaluations.length +
      encounters.length +
      encounter_corrections.length +
      payments.length,
    totalPatients: patients.length,
    totalPlans: patient_plans.length,
    totalAppointments: appointments.length,
    totalEvaluations: evaluations.length,
    signedEvaluations: evaluations.filter((e) => e.is_locked).length,
    totalEncounters: encounters.length,
    signedEncounters: encounters.filter((e) => e.is_locked).length,
    totalCorrections: encounter_corrections.length,
    totalPayments: payments.length,
  };

  return {
    patients,
    patient_plans,
    appointments,
    evaluations,
    encounters,
    encounter_corrections,
    payments,
    summary,
  };
}
