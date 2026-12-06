import { listRows, getRow, saveRow } from "./db";
import { TreatmentPlan } from "@/domain/TreatmentPlan";
import type { Appointment, Payment, PatientPlan } from "./types";

export function planSummary(p: Pick<PatientPlan, "total_sessions" | "completed_sessions" | "total_fee" | "paid_amount">) {
  const plan = new TreatmentPlan({
    totalSessions: p.total_sessions,
    totalFee: p.total_fee,
    completedSessions: p.completed_sessions,
    paidAmount: p.paid_amount,
  });
  return {
    remaining: plan.remainingSessions,
    pending: plan.pendingBalance,
    pct: plan.progressPct,
  };
}

/** Recompute sessions (from attended appointments) and paid amount (from payments). */
export async function recomputePlan(planId: string) {
  if (!planId) return;
  const row = await getRow<PatientPlan>("patient_plans", planId);
  if (!row) return;
  const appts = await listRows<Appointment>("appointments", "plan_id", planId);
  const pays = await listRows<Payment>("payments", "plan_id", planId);
  const completed = appts.filter((a) => a.status === "Asistió").length;
  const paid = pays.reduce((s, p) => s + Number(p.amount || 0), 0);

  // Si el plan quedó Activo o Completado lo decide TreatmentPlan, no este módulo.
  const plan = TreatmentPlan.fromRow({
    ...row,
    completed_sessions: completed,
    paid_amount: paid,
  });

  return saveRow<PatientPlan>("patient_plans", {
    ...row,
    completed_sessions: completed,
    paid_amount: paid,
    status: plan.status,
  });
}

/**
 * Solo cuentan las citas con estado Asistió. Definido por la profesional.
 * Citas canceladas, pendientes o reprogramadas no suman a la deuda.
 * Los pagos sin plan_id restan del total.
 */
export function looseSessionsSummary(
  appointments: Pick<Appointment, "plan_id" | "status" | "price">[] = [],
  payments: Pick<Payment, "plan_id" | "amount">[] = []
) {
  const looseAppts = appointments.filter((a) => !a.plan_id);
  const attendedAppts = looseAppts.filter((a) => a.status === "Asistió");

  const total_fee = attendedAppts.reduce((sum, a) => sum + Number(a.price || 0), 0);
  const paid_amount = payments
    .filter((p) => !p.plan_id)
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const pending = Math.max(0, total_fee - paid_amount);

  return {
    total_fee,
    paid_amount,
    pending,
    attended_sessions: attendedAppts.length,
    total_sessions: looseAppts.length,
  };
}
