import type {
  Appointment,
  ApptStatus,
  Modality,
  ServiceItem,
  ServiceRates,
} from "@/lib/types";

/**
 * Cita agendada con la fisioterapeuta.
 *
 * Cada modalidad cobra distinto y ocupa distinto la agenda: la de domicilio
 * suma el desplazamiento, la virtual no ocupa el consultorio. En vez de
 * repartir esa diferencia en condicionales por toda la aplicación, cada
 * modalidad es una subclase que responde por su propia tarifa y su propia
 * duración.
 */
export abstract class Visit {
  protected readonly _id: string;
  protected readonly _patientId: string;
  protected readonly _serviceId: string;
  protected readonly _planId: string;
  protected readonly _startTime: string;
  protected readonly _endTime: string;
  protected readonly _status: ApptStatus;
  protected readonly _address: string;
  protected readonly _price: number;

  protected constructor(data: {
    id: string;
    patientId: string;
    serviceId: string;
    planId?: string;
    startTime: string;
    endTime: string;
    status: ApptStatus;
    address?: string;
    price?: number;
  }) {
    if (!data.patientId) {
      throw new Error("Una cita siempre pertenece a un paciente.");
    }
    if (new Date(data.endTime).getTime() <= new Date(data.startTime).getTime()) {
      throw new Error("La cita debe terminar después de su hora de inicio.");
    }
    this._id = data.id;
    this._patientId = data.patientId;
    this._serviceId = data.serviceId;
    this._planId = data.planId ?? "";
    this._startTime = data.startTime;
    this._endTime = data.endTime;
    this._status = data.status;
    this._address = data.address ?? "";
    this._price = data.price ?? 0;
  }

  get id() {
    return this._id;
  }

  get patientId() {
    return this._patientId;
  }

  get serviceId() {
    return this._serviceId;
  }

  get planId() {
    return this._planId;
  }

  get startTime() {
    return this._startTime;
  }

  get endTime() {
    return this._endTime;
  }

  get status() {
    return this._status;
  }

  get price() {
    return this._price;
  }

  /** Minutos que dura la atención en sí. */
  get sessionMinutes(): number {
    const ms =
      new Date(this._endTime).getTime() - new Date(this._startTime).getTime();
    return Math.round(ms / 60000);
  }

  /** Una cita suelta es la que no está asociada a ningún plan. */
  get isLoose(): boolean {
    return !this._planId;
  }

  /**
   * Solo las citas asistidas generan deuda. Regla definida por la
   * profesional: canceladas, pendientes y reprogramadas no suman.
   */
  get isAttended(): boolean {
    return this._status === "Asistió";
  }

  /** Dos citas se cruzan si sus horarios se solapan en algún punto. */
  overlaps(other: Visit): boolean {
    return Visit.rangesOverlap(
      this._startTime,
      this._endTime,
      other.startTime,
      other.endTime
    );
  }

  /** Tarifa de esta cita según el servicio y la modalidad. */
  priceFor(service: ServiceItem): number {
    return service.rates[this.rateKey] ?? 0;
  }

  /** Modalidad de la cita. */
  abstract get modality(): Modality;

  /** Qué tarifa del servicio le corresponde a esta modalidad. */
  abstract get rateKey(): keyof ServiceRates;

  /** Minutos que la cita le ocupa realmente a la profesional. */
  abstract get blockedMinutes(): number;

  /** Dónde se atiende, para mostrar en la agenda. */
  abstract get locationLabel(): string;

  abstract toRow(): Appointment;

  /** Campos comunes, para que cada subclase arme su fila. */
  protected baseRow() {
    return {
      id: this._id,
      patient_id: this._patientId,
      service_id: this._serviceId,
      plan_id: this._planId,
      start_time: this._startTime,
      end_time: this._endTime,
      status: this._status,
      address: this._address,
      price: this._price,
    };
  }

  /**
   * Regla de cruce de horario, en un solo lugar. Dos intervalos se cruzan
   * cuando cada uno empieza antes de que el otro termine.
   */
  static rangesOverlap(
    startA: string,
    endA: string,
    startB: string,
    endB: string
  ): boolean {
    const a1 = new Date(startA).getTime();
    const a2 = new Date(endA).getTime();
    const b1 = new Date(startB).getTime();
    const b2 = new Date(endB).getTime();
    if ([a1, a2, b1, b2].some(Number.isNaN)) return false;
    return a1 < b2 && b1 < a2;
  }

  /**
   * Tarifa que le corresponde a una modalidad, sin necesidad de una cita
   * completa. La respuesta la da la subclase; aquí no hay condicionales.
   */
  static rateKeyFor(modality: Modality, subLocation?: string): keyof ServiceRates {
    return Visit.fromRow({
      id: "",
      patient_id: "-",
      service_id: "",
      plan_id: "",
      modality,
      start_time: "2000-01-01T00:00:00.000Z",
      end_time: "2000-01-01T01:00:00.000Z",
      status: "Pendiente",
      address: "",
      price: 0,
      sub_location: subLocation,
    }).rateKey;
  }

  /**
   * Crea la cita que corresponde a la modalidad de la fila.
   * Es el único lugar donde la modalidad decide una clase.
   */
  static fromRow(row: Appointment): Visit {
    const base = {
      id: row.id,
      patientId: row.patient_id,
      serviceId: row.service_id,
      planId: row.plan_id,
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
      address: row.address,
      price: row.price,
    };

    switch (row.modality) {
      case "domicilio":
        return new HomeVisit({
          ...base,
          subLocation: row.sub_location === "otros" ? "otros" : "medellin",
          travelTime: row.travel_time ?? 0,
        });
      case "virtual":
        return new VirtualVisit({ ...base, meetingLink: row.meeting_link ?? "" });
      default:
        return new OfficeVisit(base);
    }
  }
}

/** Cita en el consultorio. */
export class OfficeVisit extends Visit {
  get modality(): Modality {
    return "consultorio";
  }

  get rateKey(): keyof ServiceRates {
    return "consultorio";
  }

  get blockedMinutes(): number {
    return this.sessionMinutes;
  }

  get locationLabel(): string {
    return "Consultorio";
  }

  toRow(): Appointment {
    return { ...this.baseRow(), modality: this.modality };
  }
}

/** Cita a domicilio. Cobra más y ocupa el desplazamiento. */
export class HomeVisit extends Visit {
  private readonly _subLocation: "medellin" | "otros";
  private readonly _travelTime: number;

  constructor(data: {
    id: string;
    patientId: string;
    serviceId: string;
    planId?: string;
    startTime: string;
    endTime: string;
    status: ApptStatus;
    address?: string;
    price?: number;
    subLocation: "medellin" | "otros";
    travelTime?: number;
  }) {
    super(data);
    if ((data.travelTime ?? 0) < 0) {
      throw new Error("El tiempo de desplazamiento no puede ser negativo.");
    }
    this._subLocation = data.subLocation;
    this._travelTime = data.travelTime ?? 0;
  }

  get subLocation() {
    return this._subLocation;
  }

  get travelTime() {
    return this._travelTime;
  }

  get modality(): Modality {
    return "domicilio";
  }

  get rateKey(): keyof ServiceRates {
    return this._subLocation === "otros" ? "domicilio_otros" : "domicilio_medellin";
  }

  /** El desplazamiento también le ocupa la agenda, ida y vuelta. */
  get blockedMinutes(): number {
    return this.sessionMinutes + this._travelTime * 2;
  }

  get locationLabel(): string {
    return this._subLocation === "otros"
      ? "Domicilio fuera de Medellín"
      : "Domicilio en Medellín";
  }

  toRow(): Appointment {
    return {
      ...this.baseRow(),
      modality: this.modality,
      sub_location: this._subLocation,
      travel_time: this._travelTime,
    };
  }
}

/** Cita por videollamada. */
export class VirtualVisit extends Visit {
  private readonly _meetingLink: string;

  constructor(data: {
    id: string;
    patientId: string;
    serviceId: string;
    planId?: string;
    startTime: string;
    endTime: string;
    status: ApptStatus;
    address?: string;
    price?: number;
    meetingLink?: string;
  }) {
    super(data);
    this._meetingLink = data.meetingLink ?? "";
  }

  get meetingLink() {
    return this._meetingLink;
  }

  get modality(): Modality {
    return "virtual";
  }

  get rateKey(): keyof ServiceRates {
    return "virtual";
  }

  get blockedMinutes(): number {
    return this.sessionMinutes;
  }

  get locationLabel(): string {
    return "Videollamada";
  }

  toRow(): Appointment {
    return {
      ...this.baseRow(),
      modality: this.modality,
      meeting_link: this._meetingLink,
    };
  }
}
