import type { Encounter, Evaluation } from "@/lib/types";

/**
 * Registro clínico de un paciente.
 *
 * Reúne lo que comparten la evaluación inicial y la nota de evolución: la
 * fecha, la firma, el bloqueo y el hash de integridad. Una vez firmado, el
 * registro queda bloqueado y no admite cambios; las correcciones se guardan
 * aparte, como lo exige la historia clínica.
 *
 * El hash se calcula en draftSecurity.ts. Aquí solo se conserva y se consulta.
 */
export abstract class ClinicalRecord {
  protected readonly _id: string;
  protected readonly _patientId: string;
  protected readonly _date: string;
  protected _signedAt: string | null;
  protected _isLocked: boolean;
  protected _integrityHash: string | null;
  protected _signedBy: string | null;

  protected constructor(data: {
    id: string;
    patientId: string;
    date: string;
    signedAt?: string | null;
    isLocked?: boolean;
    integrityHash?: string | null;
    signedBy?: string | null;
  }) {
    if (!data.patientId) {
      throw new Error("Un registro clínico siempre pertenece a un paciente.");
    }
    this._id = data.id;
    this._patientId = data.patientId;
    this._date = data.date;
    this._signedAt = data.signedAt ?? null;
    this._isLocked = data.isLocked ?? false;
    this._integrityHash = data.integrityHash ?? null;
    this._signedBy = data.signedBy ?? null;
  }

  get id() {
    return this._id;
  }

  get patientId() {
    return this._patientId;
  }

  get date() {
    return this._date;
  }

  get signedAt() {
    return this._signedAt;
  }

  get signedBy() {
    return this._signedBy;
  }

  get integrityHash() {
    return this._integrityHash;
  }

  get isSigned(): boolean {
    return this._signedAt !== null;
  }

  get isLocked(): boolean {
    return this._isLocked;
  }

  get isEditable(): boolean {
    return !this._isLocked;
  }

  /**
   * Firma el registro y lo bloquea. El hash llega ya calculado desde
   * draftSecurity.ts, que es donde vive esa responsabilidad.
   */
  sign(signedBy: string, integrityHash: string): void {
    if (this._isLocked) {
      throw new Error("El registro ya está firmado y no se puede volver a firmar.");
    }
    if (!signedBy) {
      throw new Error("La firma necesita identificar a quién firma.");
    }
    if (!integrityHash) {
      throw new Error("La firma necesita el hash de integridad del registro.");
    }
    this.validate();
    this._signedBy = signedBy;
    this._integrityHash = integrityHash;
    this._signedAt = new Date().toISOString();
    this._isLocked = true;
  }

  /** Lanza error si el registro ya está bloqueado. */
  assertEditable(): void {
    if (this._isLocked) {
      throw new Error(
        "El registro está firmado. Para cambiarlo hay que agregar una corrección."
      );
    }
  }

  /** Colección donde se guarda. Cada subclase sabe la suya. */
  abstract get collection(): "evaluations" | "encounters";

  /** Texto corto para mostrar el registro en un listado. */
  abstract get summary(): string;

  /** Cada subclase valida sus propios campos clínicos. */
  abstract validate(): void;
}

/** Evaluación inicial del paciente. */
export class EvaluationRecord extends ClinicalRecord {
  private readonly _type: Evaluation["type"];
  private readonly _clinicalData: Record<string, unknown>;
  private readonly _patientSignature: string | null;

  constructor(data: {
    id: string;
    patientId: string;
    date: string;
    type: Evaluation["type"];
    clinicalData?: Record<string, unknown>;
    patientSignature?: string | null;
    signedAt?: string | null;
    isLocked?: boolean;
    integrityHash?: string | null;
    signedBy?: string | null;
  }) {
    super(data);
    this._type = data.type;
    this._clinicalData = data.clinicalData ?? {};
    this._patientSignature = data.patientSignature ?? null;
  }

  get type() {
    return this._type;
  }

  get clinicalData() {
    return this._clinicalData;
  }

  get patientSignature() {
    return this._patientSignature;
  }

  get collection(): "evaluations" {
    return "evaluations";
  }

  get summary(): string {
    const label =
      this._type === "Piso_Pelvico" ? "Piso pélvico" : "Fisioterapia general";
    return `Evaluación inicial · ${label}`;
  }

  validate(): void {
    if (!this._type) {
      throw new Error("La evaluación necesita un tipo.");
    }
    if (Object.keys(this._clinicalData).length === 0) {
      throw new Error("La evaluación no tiene datos clínicos registrados.");
    }
  }

  static fromRow(row: Evaluation): EvaluationRecord {
    return new EvaluationRecord({
      id: row.id,
      patientId: row.patient_id,
      date: row.date,
      type: row.type,
      clinicalData: row.clinical_data,
      patientSignature: row.patient_signature ?? null,
      signedAt: row.signed_at,
      isLocked: row.is_locked,
      integrityHash: row.integrity_hash ?? null,
      signedBy: row.signed_by ?? null,
    });
  }

  toRow(): Evaluation {
    return {
      id: this._id,
      patient_id: this._patientId,
      date: this._date,
      type: this._type,
      clinical_data: this._clinicalData,
      signed_at: this._signedAt,
      is_locked: this._isLocked,
      patient_signature: this._patientSignature,
      integrity_hash: this._integrityHash,
      signed_by: this._signedBy,
    };
  }
}

/** Nota de evolución de una sesión. */
export class EncounterRecord extends ClinicalRecord {
  /** Escala visual analóga del dolor: va de 0 a 10. */
  static readonly MIN_PAIN = 0;
  static readonly MAX_PAIN = 10;

  private readonly _appointmentId: string;
  private readonly _painScore: number;
  private readonly _quickObservations: string[];
  private readonly _freeNote: string;

  constructor(data: {
    id: string;
    patientId: string;
    appointmentId: string;
    date: string;
    painScore: number;
    quickObservations?: string[];
    freeNote?: string;
    signedAt?: string | null;
    isLocked?: boolean;
    integrityHash?: string | null;
    signedBy?: string | null;
  }) {
    super(data);
    this._appointmentId = data.appointmentId;
    this._painScore = data.painScore;
    this._quickObservations = data.quickObservations ?? [];
    this._freeNote = data.freeNote ?? "";
  }

  get appointmentId() {
    return this._appointmentId;
  }

  get painScore() {
    return this._painScore;
  }

  get quickObservations() {
    return [...this._quickObservations];
  }

  get freeNote() {
    return this._freeNote;
  }

  get collection(): "encounters" {
    return "encounters";
  }

  get summary(): string {
    return `Evolución · dolor ${this._painScore}/${EncounterRecord.MAX_PAIN}`;
  }

  validate(): void {
    const { MIN_PAIN, MAX_PAIN } = EncounterRecord;
    if (!Number.isFinite(this._painScore)) {
      throw new Error("La nota de evolución necesita un valor de dolor.");
    }
    if (this._painScore < MIN_PAIN || this._painScore > MAX_PAIN) {
      throw new Error(
        `El dolor se registra entre ${MIN_PAIN} y ${MAX_PAIN}. Se recibió ${this._painScore}.`
      );
    }
    if (!this._quickObservations.length && !this._freeNote.trim()) {
      throw new Error("La nota de evolución no puede quedar vacía.");
    }
  }

  static fromRow(row: Encounter): EncounterRecord {
    return new EncounterRecord({
      id: row.id,
      patientId: row.patient_id,
      appointmentId: row.appointment_id,
      date: row.date,
      painScore: row.eva_pain_score,
      quickObservations: row.quick_observations,
      freeNote: row.free_note,
      signedAt: row.signed_at,
      isLocked: row.is_locked,
      integrityHash: row.integrity_hash ?? null,
      signedBy: row.signed_by ?? null,
    });
  }

  toRow(): Encounter {
    return {
      id: this._id,
      patient_id: this._patientId,
      appointment_id: this._appointmentId,
      date: this._date,
      eva_pain_score: this._painScore,
      quick_observations: this._quickObservations,
      free_note: this._freeNote,
      signed_at: this._signedAt,
      is_locked: this._isLocked,
      integrity_hash: this._integrityHash,
      signed_by: this._signedBy,
    };
  }
}
