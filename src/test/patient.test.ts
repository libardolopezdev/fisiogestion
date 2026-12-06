import { describe, it, expect } from "vitest";
import { Patient } from "@/domain/Patient";
import { Payment } from "@/domain/Payment";
import type { Patient as PatientRow, Payment as PaymentRow } from "@/lib/types";

describe("Patient", () => {
  const maria = () =>
    new Patient({
      id: "pac-1",
      documentType: "CC",
      documentNumber: "1020304050",
      firstName: "María Fernanda",
      lastName: "Gómez Ruiz",
      dob: "1990-05-10",
      phone: "3001234567",
    });

  it("arma el nombre completo y la etiqueta del documento", () => {
    const p = maria();
    expect(p.fullName).toBe("María Fernanda Gómez Ruiz");
    expect(p.documentLabel).toBe("CC 1020304050");
  });

  it("calcula la edad cumplida a partir de la fecha de nacimiento", () => {
    const hoy = new Date();
    const hace30 = new Date(hoy.getFullYear() - 30, hoy.getMonth(), hoy.getDate());
    const p = new Patient({
      documentNumber: "123",
      firstName: "Ana",
      lastName: "Pérez",
      dob: hace30.toISOString().slice(0, 10),
    });
    expect(p.age).toBe(30);
  });

  it("devuelve null si no hay fecha de nacimiento registrada", () => {
    const p = new Patient({
      documentNumber: "123",
      firstName: "Ana",
      lastName: "Pérez",
    });
    expect(p.age).toBeNull();
  });

  it("exige nombre, apellido y documento", () => {
    expect(
      () => new Patient({ documentNumber: "123", firstName: "", lastName: "Pérez" })
    ).toThrow(/nombre y apellido/);
    expect(
      () => new Patient({ documentNumber: "", firstName: "Ana", lastName: "Pérez" })
    ).toThrow(/número de documento/);
  });

  it("arma el enlace de WhatsApp con el indicativo de Colombia", () => {
    const enlace = maria().whatsappLink("Hola");
    expect(enlace).toContain("https://wa.me/573001234567");
    expect(enlace).toContain("text=Hola");
  });

  it("avisa cuando el paciente no tiene teléfono registrado", () => {
    const sinTelefono = new Patient({
      documentNumber: "123",
      firstName: "Ana",
      lastName: "Pérez",
    });
    expect(() => sinTelefono.whatsappLink("Hola")).toThrow(/no tiene teléfono/);
  });

  it("sabe si hay contacto de emergencia completo", () => {
    expect(maria().hasEmergencyContact).toBe(false);
    const conContacto = new Patient({
      documentNumber: "123",
      firstName: "Ana",
      lastName: "Pérez",
      emergencyContact: "Luis Pérez",
      emergencyPhone: "3009876543",
    });
    expect(conContacto.hasEmergencyContact).toBe(true);
  });

  it("conserva los datos al convertir desde y hacia la fila de la base", () => {
    const fila: PatientRow = {
      id: "pac-7",
      document_type: "CC",
      document_number: "1030405060",
      first_name: "Carlos Andrés",
      last_name: "Rodríguez Peña",
      dob: "1985-02-20",
      gender: "Masculino",
      marital_status: "Casado",
      occupation: "Ingeniero",
      phone: "3012223344",
      email: "carlos@example.com",
      address: "Carrera 50 #10-20",
      department: "Antioquia",
      municipality: "Medellín",
      insurance: "Sura",
      patient_type: "Particular",
      coverage: "Total",
      emergency_contact: "Laura Peña",
      emergency_phone: "3015556677",
      is_active: true,
    };
    expect(Patient.fromRow(fila).toRow()).toEqual(fila);
  });
});

describe("Payment", () => {
  it("distingue un pago de plan de un pago suelto", () => {
    const dePlan = new Payment({
      patientId: "pac-1",
      planId: "plan-1",
      amount: 120000,
      date: "2026-12-06",
    });
    const suelto = new Payment({
      patientId: "pac-1",
      amount: 120000,
      date: "2026-12-06",
    });

    expect(dePlan.isLoose).toBe(false);
    expect(suelto.isLoose).toBe(true);
    expect(dePlan.appliesToPlan("plan-1")).toBe(true);
    expect(dePlan.appliesToPlan("plan-2")).toBe(false);
    expect(suelto.appliesToPlan("")).toBe(false);
  });

  it("rechaza montos de cero o negativos", () => {
    expect(
      () => new Payment({ patientId: "pac-1", amount: 0, date: "2026-12-06" })
    ).toThrow(/mayor que cero/);
    expect(
      () => new Payment({ patientId: "pac-1", amount: -1000, date: "2026-12-06" })
    ).toThrow(/mayor que cero/);
  });

  it("un pago siempre pertenece a un paciente", () => {
    expect(
      () => new Payment({ patientId: "", amount: 1000, date: "2026-12-06" })
    ).toThrow(/pertenece a un paciente/);
  });

  it("conserva los datos al convertir desde y hacia la fila de la base", () => {
    const fila: PaymentRow = {
      id: "pag-1",
      patient_id: "pac-1",
      appointment_id: "cit-1",
      plan_id: "plan-1",
      amount: 120000,
      method: "Transferencia",
      date: "2026-12-06",
    };
    expect(Payment.fromRow(fila).toRow()).toEqual(fila);
  });
});
