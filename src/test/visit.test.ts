import { describe, it, expect } from "vitest";
import {
  HomeVisit,
  OfficeVisit,
  Visit,
  VirtualVisit,
} from "@/domain/Visit";
import type { Appointment, ServiceItem } from "@/lib/types";

const servicio: ServiceItem = {
  id: "sesion_general",
  name: "Sesión de fisioterapia general",
  duration_min: 60,
  rates: {
    consultorio: 70000,
    domicilio_medellin: 90000,
    domicilio_otros: 120000,
    virtual: 60000,
  },
};

const base = {
  id: "cit-1",
  patientId: "pac-1",
  serviceId: "sesion_general",
  startTime: "2026-12-07T14:00:00.000Z",
  endTime: "2026-12-07T15:00:00.000Z",
  status: "Pendiente" as const,
};

describe("Visit - polimorfismo por modalidad", () => {
  it("cada modalidad cobra la tarifa que le corresponde", () => {
    const consultorio = new OfficeVisit(base);
    const medellin = new HomeVisit({ ...base, subLocation: "medellin" });
    const otros = new HomeVisit({ ...base, subLocation: "otros" });
    const virtual = new VirtualVisit(base);

    expect(consultorio.priceFor(servicio)).toBe(70000);
    expect(medellin.priceFor(servicio)).toBe(90000);
    expect(otros.priceFor(servicio)).toBe(120000);
    expect(virtual.priceFor(servicio)).toBe(60000);
  });

  it("el domicilio ocupa la agenda con el desplazamiento de ida y vuelta", () => {
    const consultorio = new OfficeVisit(base);
    const domicilio = new HomeVisit({
      ...base,
      subLocation: "medellin",
      travelTime: 25,
    });

    expect(consultorio.sessionMinutes).toBe(60);
    expect(consultorio.blockedMinutes).toBe(60);
    expect(domicilio.sessionMinutes).toBe(60);
    expect(domicilio.blockedMinutes).toBe(110);
  });

  it("cada modalidad se muestra con su propia etiqueta", () => {
    expect(new OfficeVisit(base).locationLabel).toBe("Consultorio");
    expect(new HomeVisit({ ...base, subLocation: "medellin" }).locationLabel).toBe(
      "Domicilio en Medellín"
    );
    expect(new HomeVisit({ ...base, subLocation: "otros" }).locationLabel).toBe(
      "Domicilio fuera de Medellín"
    );
    expect(new VirtualVisit(base).locationLabel).toBe("Videollamada");
  });

  it("la fila de la base decide qué clase se construye", () => {
    const fila = (modality: Appointment["modality"]): Appointment => ({
      id: "cit-1",
      patient_id: "pac-1",
      service_id: "sesion_general",
      plan_id: "",
      modality,
      start_time: base.startTime,
      end_time: base.endTime,
      status: "Pendiente",
      address: "",
      price: 0,
    });

    expect(Visit.fromRow(fila("consultorio"))).toBeInstanceOf(OfficeVisit);
    expect(Visit.fromRow(fila("domicilio"))).toBeInstanceOf(HomeVisit);
    expect(Visit.fromRow(fila("virtual"))).toBeInstanceOf(VirtualVisit);
  });
});

describe("Visit - reglas de agenda", () => {
  it("detecta el cruce de horario entre dos citas", () => {
    const primera = new OfficeVisit(base);
    const cruzada = new OfficeVisit({
      ...base,
      id: "cit-2",
      startTime: "2026-12-07T14:30:00.000Z",
      endTime: "2026-12-07T15:30:00.000Z",
    });

    expect(primera.overlaps(cruzada)).toBe(true);
    expect(cruzada.overlaps(primera)).toBe(true);
  });

  it("dos citas seguidas sin solaparse no se consideran cruce", () => {
    const primera = new OfficeVisit(base);
    const siguiente = new OfficeVisit({
      ...base,
      id: "cit-2",
      startTime: "2026-12-07T15:00:00.000Z",
      endTime: "2026-12-07T16:00:00.000Z",
    });

    expect(primera.overlaps(siguiente)).toBe(false);
  });

  it("solo las citas asistidas generan deuda", () => {
    expect(new OfficeVisit({ ...base, status: "Asistió" }).isAttended).toBe(true);
    expect(new OfficeVisit({ ...base, status: "Canceló" }).isAttended).toBe(false);
    expect(new OfficeVisit({ ...base, status: "Pendiente" }).isAttended).toBe(false);
    expect(new OfficeVisit({ ...base, status: "Reprogramada" }).isAttended).toBe(false);
  });

  it("una cita sin plan es una cita suelta", () => {
    expect(new OfficeVisit(base).isLoose).toBe(true);
    expect(new OfficeVisit({ ...base, planId: "plan-1" }).isLoose).toBe(false);
  });

  it("rechaza una cita que termina antes de empezar", () => {
    expect(
      () =>
        new OfficeVisit({
          ...base,
          startTime: "2026-12-07T15:00:00.000Z",
          endTime: "2026-12-07T14:00:00.000Z",
        })
    ).toThrow(/terminar después/);
  });

  it("rechaza un desplazamiento negativo", () => {
    expect(
      () => new HomeVisit({ ...base, subLocation: "medellin", travelTime: -10 })
    ).toThrow(/no puede ser negativo/);
  });

  it("una cita siempre pertenece a un paciente", () => {
    expect(() => new OfficeVisit({ ...base, patientId: "" })).toThrow(
      /pertenece a un paciente/
    );
  });

  it("conserva los datos al convertir desde y hacia la fila de la base", () => {
    const domicilio: Appointment = {
      id: "cit-9",
      patient_id: "pac-9",
      service_id: "piso_pelvico",
      plan_id: "plan-9",
      modality: "domicilio",
      start_time: base.startTime,
      end_time: base.endTime,
      status: "Confirmada",
      address: "Calle 10 #20-30",
      price: 110000,
      sub_location: "medellin",
      travel_time: 20,
    };
    expect(Visit.fromRow(domicilio).toRow()).toEqual(domicilio);

    const virtual: Appointment = {
      id: "cit-10",
      patient_id: "pac-10",
      service_id: "sesion_general",
      plan_id: "",
      modality: "virtual",
      start_time: base.startTime,
      end_time: base.endTime,
      status: "Pendiente",
      address: "",
      price: 60000,
      meeting_link: "https://meet.example.com/abc",
    };
    expect(Visit.fromRow(virtual).toRow()).toEqual(virtual);
  });
});
