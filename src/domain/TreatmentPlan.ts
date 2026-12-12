import type { PatientPlan } from "@/lib/types";

/**
 * Plan de tratamiento contratado por un paciente.
 *
 * Las sesiones cumplidas y el monto pagado son privados: solo cambian por
 * registerSession() y registerPayment(). Así ningún módulo puede dejar el plan
 * en un estado imposible, como pagado de más o con más sesiones cumplidas de
 * las contratadas.
 */
export class TreatmentPlan {
  private readonly _id: string;
  private readonly _patientId: string;
  private readonly _name: string;
  private readonly _totalSessions: number;
  private readonly _totalFee: number;
  private readonly _expiresAt?: string;
  private readonly _serviceId?: string;

  private _completedSessions: number;
  private _paidAmount: number;

  constructor(data: {
    id?: string;
    patientId?: string;
    name?: string;
    totalSessions: number;
    totalFee: number;
    completedSessions?: number;
    paidAmount?: number;
    expiresAt?: string;
    serviceId?: string;
  }) {
    if (data.totalSessions < 0) {
      throw new Error("Las sesiones contratadas no pueden ser negativas.");
    }
    if (data.totalFee < 0) {
      throw new Error("El valor del plan no puede ser negativo.");
    }

    this._id = data.id ?? "";
    this._patientId = data.patientId ?? "";
    this._name = data.name ?? "";
    this._totalSessions = data.totalSessions;
    this._totalFee = data.totalFee;
    this._completedSessions = data.completedSessions ?? 0;
    this._paidAmount = data.paidAmount ?? 0;
    this._expiresAt = data.expiresAt;
    this._serviceId = data.serviceId;
  }

  get id() {
    return this._id;
  }

  get patientId() {
    return this._patientId;
  }

  get name() {
    return this._name;
  }

  get totalSessions() {
    return this._totalSessions;
  }

  get completedSessions() {
    return this._completedSessions;
  }

  get totalFee() {
    return this._totalFee;
  }

  get paidAmount() {
    return this._paidAmount;
  }

  get remainingSessions(): number {
    return Math.max(0, this._totalSessions - this._completedSessions);
  }

  get pendingBalance(): number {
    return Math.max(0, this._totalFee - this._paidAmount);
  }

  get progressPct(): number {
    if (!this._totalSessions) return 0;
    return Math.min(
      100,
      Math.round((this._completedSessions / this._totalSessions) * 100)
    );
  }

  get status(): PatientPlan["status"] {
    const done =
      this._completedSessions >= this._totalSessions && this._totalSessions > 0;
    return done ? "Completado" : "Activo";
  }

  get isExpired(): boolean {
    if (!this._expiresAt) return false;
    return new Date(this._expiresAt).getTime() < Date.now();
  }

  /** Abona un pago. Rechaza montos no positivos y pagos sobre el saldo. */
  get serviceId(): string | undefined {
    return this._serviceId;
  }

  /**
   * Servicio con el que debe quedar una cita de este plan. Si el plan tiene un
   * servicio pactado, ese manda sobre el que venga seleccionado en el formulario.
   * Un plan sin servicio pactado no impone ninguno y respeta el que traiga la cita.
   */
  serviceIdFor(requestedServiceId: string): string {
    return this._serviceId || requestedServiceId;
  }

  registerPayment(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("El monto del pago debe ser mayor que cero.");
    }
    if (amount > this.pendingBalance) {
      throw new Error(
        `El pago de ${amount} supera el saldo pendiente de ${this.pendingBalance}.`
      );
    }
    this._paidAmount += amount;
  }

  /** Marca una sesión del plan como cumplida. */
  registerSession(): void {
    if (this.remainingSessions === 0) {
      throw new Error("El plan ya cumplió todas sus sesiones contratadas.");
    }
    this._completedSessions += 1;
  }

  static fromRow(row: PatientPlan): TreatmentPlan {
    return new TreatmentPlan({
      id: row.id,
      patientId: row.patient_id,
      name: row.plan_name,
      totalSessions: row.total_sessions,
      totalFee: row.total_fee,
      completedSessions: row.completed_sessions,
      paidAmount: row.paid_amount,
      expiresAt: row.expires_at,
      serviceId: row.service_id,
    });
  }

  toRow(): PatientPlan {
    return {
      id: this._id,
      patient_id: this._patientId,
      plan_name: this._name,
      total_sessions: this._totalSessions,
      completed_sessions: this._completedSessions,
      total_fee: this._totalFee,
      paid_amount: this._paidAmount,
      status: this.status,
      expires_at: this._expiresAt,
      service_id: this._serviceId,
    };
  }
}
