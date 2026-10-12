import { listRows, getRow, saveRow } from "./db";
import type { Appointment, Payment, PatientPlan } from "./types";

export function planSummary(p: Pick<PatientPlan, "total_sessions" | "completed_sessions" | "total_fee" | "paid_amount">) {
  return {
    remaining: Math.max(0, p.total_sessions - p.completed_sessions),
    pending: Math.max(0, p.total_fee - p.paid_amount),
    pct: p.total_sessions ? Math.min(100, Math.round((p.completed_sessions / p.total_sessions) * 100)) : 0,
  };
}

/** Recompute sessions (from attended appointments) and paid amount (from payments). */
export async function recomputePlan(planId: string) {
  if (!planId) return;
  const plan = await getRow<PatientPlan>("patient_plans", planId);
  if (!plan) return;
  const appts = await listRows<Appointment>("appointments", "plan_id", planId);
  const pays = await listRows<Payment>("payments", "plan_id", planId);
  const completed = appts.filter((a) => a.status === "Asistió").length;
  const paid = pays.reduce((s, p) => s + Number(p.amount || 0), 0);
  return saveRow<PatientPlan>("patient_plans", {
    ...plan,
    completed_sessions: completed,
    paid_amount: paid,
    status: completed >= plan.total_sessions && plan.total_sessions > 0 ? "Completado" : "Activo",
  });
}
