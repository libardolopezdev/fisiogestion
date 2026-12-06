import type { Payment as PaymentRow } from "@/lib/types";

/**
 * Pago registrado de un paciente.
 *
 * Un pago puede abonarse a un plan o quedar suelto, asociado solo a una cita.
 * Los pagos sueltos son los que descuentan del saldo de citas sin plan.
 */
export class Payment {
  private readonly _id: string;
  private readonly _patientId: string;
  private readonly _appointmentId: string;
  private readonly _planId: string;
  private readonly _amount: number;
  private readonly _method: string;
  private readonly _date: string;

  constructor(data: {
    id?: string;
    patientId: string;
    appointmentId?: string;
    planId?: string;
    amount: number;
    method?: string;
    date: string;
  }) {
    if (!data.patientId) {
      throw new Error("Un pago siempre pertenece a un paciente.");
    }
    if (!Number.isFinite(data.amount) || data.amount <= 0) {
      throw new Error("El monto del pago debe ser mayor que cero.");
    }

    this._id = data.id ?? "";
    this._patientId = data.patientId;
    this._appointmentId = data.appointmentId ?? "";
    this._planId = data.planId ?? "";
    this._amount = data.amount;
    this._method = data.method ?? "";
    this._date = data.date;
  }

  get id() {
    return this._id;
  }

  get patientId() {
    return this._patientId;
  }

  get appointmentId() {
    return this._appointmentId;
  }

  get planId() {
    return this._planId;
  }

  get amount() {
    return this._amount;
  }

  get method() {
    return this._method;
  }

  get date() {
    return this._date;
  }

  /** Un pago suelto no está abonado a ningún plan. */
  get isLoose(): boolean {
    return !this._planId;
  }

  /** Indica si este pago abona al plan indicado. */
  appliesToPlan(planId: string): boolean {
    return Boolean(planId) && this._planId === planId;
  }

  static fromRow(row: PaymentRow): Payment {
    return new Payment({
      id: row.id,
      patientId: row.patient_id,
      appointmentId: row.appointment_id,
      planId: row.plan_id,
      amount: row.amount,
      method: row.method,
      date: row.date,
    });
  }

  toRow(): PaymentRow {
    return {
      id: this._id,
      patient_id: this._patientId,
      appointment_id: this._appointmentId,
      plan_id: this._planId,
      amount: this._amount,
      method: this._method,
      date: this._date,
    };
  }
}
