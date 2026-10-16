export type Modality = "consultorio" | "domicilio" | "virtual";
export type ApptStatus = "Pendiente" | "Confirmada" | "Asistió" | "Reprogramada" | "Canceló";
export const STATUSES: ApptStatus[] = [
  "Pendiente",
  "Confirmada",
  "Asistió",
  "Reprogramada",
  "Canceló",
];
export const MODALITIES: { value: Modality; label: string }[] = [
  { value: "consultorio", label: "Consultorio" },
  { value: "domicilio", label: "Domicilio" },
  { value: "virtual", label: "Virtual" },
];

export interface Patient {
  id: string;
  document_type: string;
  document_number: string;
  first_name: string;
  last_name: string;
  dob: string;
  gender: string;
  marital_status: string;
  occupation: string;
  phone: string;
  email: string;
  address: string;
  department: string;
  municipality: string;
  insurance: string;
  patient_type: string;
  coverage: string;
  emergency_contact: string;
  emergency_phone: string;
  is_active: boolean;
}
export interface PatientPlan {
  id: string;
  patient_id: string;
  plan_name: string;
  total_sessions: number;
  completed_sessions: number;
  total_fee: number;
  paid_amount: number;
  status: "Activo" | "Completado";
  /** ISO date string of plan expiry, optional */
  expires_at?: string;
  /** Linked service id, optional – used to filter plans by selected service */
  service_id?: string;
}
export interface Appointment {
  id: string;
  patient_id: string;
  service_id: string;
  plan_id: string;
  modality: Modality;
  start_time: string;
  end_time: string;
  status: ApptStatus;
  address: string;
  price: number;
  /** "medellin" | "otros" – filled when modality === "domicilio" */
  sub_location?: string;
  /** Travel time in minutes – filled when modality === "domicilio" */
  travel_time?: number;
  /** Video call URL – filled when modality === "virtual" */
  meeting_link?: string;
}
export interface Evaluation {
  id: string;
  patient_id: string;
  date: string;
  type: "Fisioterapia_General" | "Piso_Pelvico";
  clinical_data: Record<string, unknown>;
  signed_at: string | null;
  is_locked: boolean;
  patient_signature?: string | null;
  integrity_hash?: string | null;
  signed_by?: string | null;
}
export interface Encounter {
  id: string;
  patient_id: string;
  appointment_id: string;
  date: string;
  eva_pain_score: number;
  quick_observations: string[];
  free_note: string;
  signed_at: string | null;
  is_locked: boolean;
  integrity_hash?: string | null;
  signed_by?: string | null;
}
export interface Correction {
  id: string;
  /** id of the locked encounter or evaluation being corrected */
  encounter_id: string;
  text: string;
  author: string;
  date: string;
}
export interface Payment {
  id: string;
  patient_id: string;
  appointment_id: string;
  plan_id: string;
  amount: number;
  method: string;
  date: string;
}

/** Rates for a single service across all modalities/zones */
export interface ServiceRates {
  consultorio: number;
  domicilio_medellin: number;
  domicilio_otros: number;
  virtual: number;
}

/** A service in the clinic's catalogue */
export interface ServiceItem {
  id: string;
  name: string;
  /** Default duration in minutes */
  duration_min: number;
  rates: ServiceRates;
}

export const fullName = (p?: Pick<Patient, "first_name" | "last_name">) =>
  p ? `${p.first_name} ${p.last_name}`.trim() : "—";
