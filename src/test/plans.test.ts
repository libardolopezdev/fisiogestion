import { describe, it, expect, vi, beforeEach } from "vitest";
import { planSummary, recomputePlan, looseSessionsSummary } from "@/lib/plans";
import * as dbModule from "@/lib/db";
import type { Appointment, Payment, PatientPlan } from "@/lib/types";

vi.mock("@/lib/db", () => ({
  getRow: vi.fn(),
  listRows: vi.fn(),
  saveRow: vi.fn(),
}));

describe("Módulo de Planes y Sesiones Sueltas (plans.ts)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("looseSessionsSummary - Reglas de Citas Sueltas", () => {
    it("paciente sin citas sueltas (saldo 0)", () => {
      // Sin citas ni pagos
      const res1 = looseSessionsSummary([], []);
      expect(res1.pending).toBe(0);
      expect(res1.total_fee).toBe(0);
      expect(res1.paid_amount).toBe(0);
      expect(res1.total_sessions).toBe(0);
      expect(res1.attended_sessions).toBe(0);

      // Con citas pero todas asignadas a un plan
      const res2 = looseSessionsSummary(
        [{ plan_id: "plan-1", status: "Asistió", price: 120000 }],
        [{ plan_id: "plan-1", amount: 120000 }]
      );
      expect(res2.pending).toBe(0);
      expect(res2.total_fee).toBe(0);
      expect(res2.total_sessions).toBe(0);
    });

    it("dos citas Asistió de 120.000 y un pago de 120.000 (saldo 120.000)", () => {
      const appts: Pick<Appointment, "plan_id" | "status" | "price">[] = [
        { plan_id: "", status: "Asistió", price: 120000 },
        { plan_id: "", status: "Asistió", price: 120000 },
      ];
      const pays: Pick<Payment, "plan_id" | "amount">[] = [
        { plan_id: "", amount: 120000 },
      ];

      const res = looseSessionsSummary(appts, pays);
      expect(res.total_fee).toBe(240000);
      expect(res.paid_amount).toBe(120000);
      expect(res.pending).toBe(120000);
      expect(res.attended_sessions).toBe(2);
      expect(res.total_sessions).toBe(2);
    });

    it("una cita Canceló no suma a la deuda", () => {
      const appts: Pick<Appointment, "plan_id" | "status" | "price">[] = [
        { plan_id: "", status: "Canceló", price: 120000 },
      ];
      const pays: Pick<Payment, "plan_id" | "amount">[] = [];

      const res = looseSessionsSummary(appts, pays);
      expect(res.total_fee).toBe(0);
      expect(res.pending).toBe(0);
      expect(res.attended_sessions).toBe(0);
      expect(res.total_sessions).toBe(1);
    });

    it("una cita Pendiente no suma a la deuda", () => {
      const appts: Pick<Appointment, "plan_id" | "status" | "price">[] = [
        { plan_id: "", status: "Pendiente", price: 120000 },
        { plan_id: "", status: "Reprogramada", price: 120000 },
        { plan_id: "", status: "Confirmada", price: 120000 },
      ];
      const pays: Pick<Payment, "plan_id" | "amount">[] = [];

      const res = looseSessionsSummary(appts, pays);
      expect(res.total_fee).toBe(0);
      expect(res.pending).toBe(0);
      expect(res.attended_sessions).toBe(0);
      expect(res.total_sessions).toBe(3);
    });

    it("un pago con plan_id no resta del saldo suelto", () => {
      const appts: Pick<Appointment, "plan_id" | "status" | "price">[] = [
        { plan_id: "", status: "Asistió", price: 120000 },
      ];
      const pays: Pick<Payment, "plan_id" | "amount">[] = [
        { plan_id: "plan-123", amount: 120000 },
      ];

      const res = looseSessionsSummary(appts, pays);
      expect(res.total_fee).toBe(120000);
      expect(res.paid_amount).toBe(0);
      expect(res.pending).toBe(120000);
    });

    it("el saldo pendiente nunca es negativo ante un pago mayor", () => {
      const appts: Pick<Appointment, "plan_id" | "status" | "price">[] = [
        { plan_id: "", status: "Asistió", price: 100000 },
      ];
      const pays: Pick<Payment, "plan_id" | "amount">[] = [
        { plan_id: "", amount: 150000 },
      ];

      const res = looseSessionsSummary(appts, pays);
      expect(res.total_fee).toBe(100000);
      expect(res.paid_amount).toBe(150000);
      expect(res.pending).toBe(0);
    });
  });

  describe("planSummary - Compatibilidad de Planes", () => {
    it("calcula sesiones y saldo pendientes de un plan", () => {
      const res = planSummary({
        total_sessions: 10,
        completed_sessions: 4,
        total_fee: 1200000,
        paid_amount: 500000,
      });

      expect(res).toEqual({
        remaining: 6,
        pending: 700000,
        pct: 40,
      });
    });

    it("maneja plan con cero sesiones", () => {
      const res = planSummary({
        total_sessions: 0,
        completed_sessions: 0,
        total_fee: 0,
        paid_amount: 0,
      });

      expect(res).toEqual({
        remaining: 0,
        pending: 0,
        pct: 0,
      });
    });
  });

  describe("recomputePlan - Recálculo de Sesiones y Pagos en DB", () => {
    const mockGetRow = vi.mocked(dbModule.getRow);
    const mockListRows = vi.mocked(dbModule.listRows);
    const mockSaveRow = vi.mocked(dbModule.saveRow);

    it("ignora llamada si planId está vacío", async () => {
      await recomputePlan("");
      expect(mockGetRow).not.toHaveBeenCalled();
    });

    it("recalcula sesiones asistidas y total pagado del plan correctamente", async () => {
      const planMock: PatientPlan = {
        id: "plan-test-1",
        patient_id: "patient-1",
        plan_name: "Plan 10 Sesiones",
        total_sessions: 10,
        completed_sessions: 1,
        total_fee: 1000000,
        paid_amount: 200000,
        status: "Activo",
      };

      const apptsMock: Partial<Appointment>[] = [
        { id: "a1", plan_id: "plan-test-1", status: "Asistió" },
        { id: "a2", plan_id: "plan-test-1", status: "Asistió" },
        { id: "a3", plan_id: "plan-test-1", status: "Canceló" },
        { id: "a4", plan_id: "plan-test-1", status: "Pendiente" },
      ];

      const paysMock: Partial<Payment>[] = [
        { id: "p1", plan_id: "plan-test-1", amount: 300000 },
        { id: "p2", plan_id: "plan-test-1", amount: 200000 },
      ];

      mockGetRow.mockResolvedValueOnce(planMock);
      mockListRows
        .mockResolvedValueOnce(apptsMock as Appointment[])
        .mockResolvedValueOnce(paysMock as Payment[]);

      await recomputePlan("plan-test-1");

      expect(mockGetRow).toHaveBeenCalledWith("patient_plans", "plan-test-1");
      expect(mockListRows).toHaveBeenCalledWith("appointments", "plan_id", "plan-test-1");
      expect(mockListRows).toHaveBeenCalledWith("payments", "plan_id", "plan-test-1");

      expect(mockSaveRow).toHaveBeenCalledWith("patient_plans", {
        ...planMock,
        completed_sessions: 2,
        paid_amount: 500000,
        status: "Activo",
      });
    });

    it("marca el plan como Completado cuando completed_sessions alcanza total_sessions", async () => {
      const planMock: PatientPlan = {
        id: "plan-test-2",
        patient_id: "patient-1",
        plan_name: "Plan Corto",
        total_sessions: 2,
        completed_sessions: 0,
        total_fee: 240000,
        paid_amount: 0,
        status: "Activo",
      };

      const apptsMock: Partial<Appointment>[] = [
        { id: "a1", plan_id: "plan-test-2", status: "Asistió" },
        { id: "a2", plan_id: "plan-test-2", status: "Asistió" },
      ];

      const paysMock: Partial<Payment>[] = [
        { id: "p1", plan_id: "plan-test-2", amount: 240000 },
      ];

      mockGetRow.mockResolvedValueOnce(planMock);
      mockListRows
        .mockResolvedValueOnce(apptsMock as Appointment[])
        .mockResolvedValueOnce(paysMock as Payment[]);

      await recomputePlan("plan-test-2");

      expect(mockSaveRow).toHaveBeenCalledWith("patient_plans", {
        ...planMock,
        completed_sessions: 2,
        paid_amount: 240000,
        status: "Completado",
      });
    });
  });
});
