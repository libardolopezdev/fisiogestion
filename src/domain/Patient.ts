import { waLink } from "@/lib/whatsapp";
import type { Patient as PatientRow } from "@/lib/types";

/**
 * Paciente atendido en el consultorio.
 *
 * Reúne sus datos de identificación y contacto, y resuelve lo que la agenda
 * y la historia clínica necesitan saber de él: cómo se llama, qué edad tiene
 * y por dónde se le escribe.
 */
export class Patient {
  private readonly _id: string;
  private readonly _documentType: string;
  private readonly _documentNumber: string;
  private readonly _firstName: string;
  private readonly _lastName: string;
  private readonly _dob: string;
  private readonly _phone: string;
  private readonly _email: string;
  private readonly _address: string;
  private readonly _municipality: string;
  private readonly _emergencyContact: string;
  private readonly _emergencyPhone: string;
  private readonly _isActive: boolean;
  private readonly _extra: Partial<PatientRow>;

  constructor(data: {
    id?: string;
    documentType?: string;
    documentNumber: string;
    firstName: string;
    lastName: string;
    dob?: string;
    phone?: string;
    email?: string;
    address?: string;
    municipality?: string;
    emergencyContact?: string;
    emergencyPhone?: string;
    isActive?: boolean;
    extra?: Partial<PatientRow>;
  }) {
    if (!data.firstName?.trim() || !data.lastName?.trim()) {
      throw new Error("El paciente necesita nombre y apellido.");
    }
    if (!data.documentNumber?.trim()) {
      throw new Error("El paciente necesita un número de documento.");
    }

    this._id = data.id ?? "";
    this._documentType = data.documentType ?? "";
    this._documentNumber = data.documentNumber.trim();
    this._firstName = data.firstName.trim();
    this._lastName = data.lastName.trim();
    this._dob = data.dob ?? "";
    this._phone = data.phone ?? "";
    this._email = data.email ?? "";
    this._address = data.address ?? "";
    this._municipality = data.municipality ?? "";
    this._emergencyContact = data.emergencyContact ?? "";
    this._emergencyPhone = data.emergencyPhone ?? "";
    this._isActive = data.isActive ?? true;
    this._extra = data.extra ?? {};
  }

  get id() {
    return this._id;
  }

  get documentType() {
    return this._documentType;
  }

  get documentNumber() {
    return this._documentNumber;
  }

  get firstName() {
    return this._firstName;
  }

  get lastName() {
    return this._lastName;
  }

  get phone() {
    return this._phone;
  }

  get email() {
    return this._email;
  }

  get address() {
    return this._address;
  }

  get municipality() {
    return this._municipality;
  }

  get isActive() {
    return this._isActive;
  }

  get fullName(): string {
    return `${this._firstName} ${this._lastName}`.trim();
  }

  /** Documento completo, como se muestra en la ficha. */
  get documentLabel(): string {
    return this._documentType
      ? `${this._documentType} ${this._documentNumber}`
      : this._documentNumber;
  }

  /** Edad cumplida en años, o null si no se registró la fecha de nacimiento. */
  get age(): number | null {
    if (!this._dob) return null;
    const nacimiento = new Date(this._dob);
    if (Number.isNaN(nacimiento.getTime())) return null;

    const hoy = new Date();
    let años = hoy.getFullYear() - nacimiento.getFullYear();
    const mes = hoy.getMonth() - nacimiento.getMonth();
    if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) {
      años -= 1;
    }
    return años >= 0 ? años : null;
  }

  get hasEmergencyContact(): boolean {
    return Boolean(this._emergencyContact && this._emergencyPhone);
  }

  /**
   * Enlace de WhatsApp con el mensaje ya escrito. Reutiliza waLink para no
   * repetir la normalización del indicativo.
   */
  whatsappLink(message: string): string {
    if (!this._phone) {
      throw new Error(`${this.fullName} no tiene teléfono registrado.`);
    }
    return waLink(this._phone, message);
  }

  static fromRow(row: PatientRow): Patient {
    return new Patient({
      id: row.id,
      documentType: row.document_type,
      documentNumber: row.document_number,
      firstName: row.first_name,
      lastName: row.last_name,
      dob: row.dob,
      phone: row.phone,
      email: row.email,
      address: row.address,
      municipality: row.municipality,
      emergencyContact: row.emergency_contact,
      emergencyPhone: row.emergency_phone,
      isActive: row.is_active,
      extra: {
        gender: row.gender,
        marital_status: row.marital_status,
        occupation: row.occupation,
        department: row.department,
        insurance: row.insurance,
        patient_type: row.patient_type,
        coverage: row.coverage,
      },
    });
  }

  toRow(): PatientRow {
    return {
      id: this._id,
      document_type: this._documentType,
      document_number: this._documentNumber,
      first_name: this._firstName,
      last_name: this._lastName,
      dob: this._dob,
      gender: this._extra.gender ?? "",
      marital_status: this._extra.marital_status ?? "",
      occupation: this._extra.occupation ?? "",
      phone: this._phone,
      email: this._email,
      address: this._address,
      department: this._extra.department ?? "",
      municipality: this._municipality,
      insurance: this._extra.insurance ?? "",
      patient_type: this._extra.patient_type ?? "",
      coverage: this._extra.coverage ?? "",
      emergency_contact: this._emergencyContact,
      emergency_phone: this._emergencyPhone,
      is_active: this._isActive,
    };
  }
}
