import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Modal, PageTitle } from "@/components/AppShell";
import { getRow, saveRow, useRows } from "@/lib/db";
import { cop, fDate, todayKey } from "@/lib/format";
import { planSummary, recomputePlan } from "@/lib/plans";
import { fullName, type Patient, type PatientPlan, type Payment } from "@/lib/types";
import { getTemplates, render, waLink } from "@/lib/whatsapp";

export const Route = createFileRoute("/pagos")({
  head: () => ({
    meta: [
      { title: "Pagos — FisioGestión" },
      { name: "description", content: "Registro de pagos y recibos por WhatsApp." },
      { property: "og:title", content: "Pagos — FisioGestión" },
      { property: "og:description", content: "Registro de pagos y recibos por WhatsApp." },
    ],
  }),
  component: Pagos,
});

const METHODS = ["Efectivo", "Nequi", "Daviplata", "Transferencia Bancolombia", "Tarjeta"];

async function sendReceipt(pay: Payment, p: Patient) {
  const plan = pay.plan_id ? await getRow<PatientPlan>("patient_plans", pay.plan_id) : undefined;
  const text = render(getTemplates().recibo.body, {
    nombre: p.first_name, valor: cop(pay.amount), metodo: pay.method, fecha: fDate(pay.date),
    saldo: plan ? cop(planSummary(plan).pending) : cop(0),
  });
  window.open(waLink(p.phone, text), "_blank");
}

function Pagos() {
  const patients = useRows<Patient>("patients") ?? [];
  const pmap = new Map(patients.map((p) => [p.id, p]));
  const pays = (useRows<Payment>("payments") ?? []).sort((a, b) => b.date.localeCompare(a.date));
  const [open, setOpen] = useState(false);
  const [pid, setPid] = useState("");
  const plans = useRows<PatientPlan>("patient_plans", "patient_id", pid) ?? [];
  const [planId, setPlanId] = useState("");
  const [amount, setAmount] = useState(120000);
  const [method, setMethod] = useState<string>("Efectivo");
  const [date, setDate] = useState(todayKey());
  const month = todayKey().slice(0, 7);
  const monthTotal = pays.filter((p) => p.date.startsWith(month)).reduce((s, p) => s + p.amount, 0);

  const save = async (wa: boolean) => {
    if (!pid || !amount) { toast.error("Paciente y valor son obligatorios"); return; }
    const pay = await saveRow<Payment>("payments", { id: "", patient_id: pid, plan_id: planId, appointment_id: "", amount, method, date });
    await recomputePlan(planId);
    toast.success("Pago registrado");
    if (wa) await sendReceipt(pay, pmap.get(pid)!);
    setOpen(false);
  };

  return (
    <>
      <PageTitle title="Pagos" sub={`Recaudo del mes: ${cop(monthTotal)}`} action={<button className="btn-primary" onClick={() => setOpen(true)}>+ Registrar pago</button>} />
      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="p-3">Fecha</th><th>Paciente</th><th>Método</th><th className="text-right">Valor</th><th /></tr></thead>
          <tbody>
            {pays.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <td className="p-3">{p.date.split("-").reverse().join("/")}</td>
                <td>{fullName(pmap.get(p.patient_id))}</td>
                <td>{p.method}</td>
                <td className="text-right font-bold">{cop(p.amount)}</td>
                <td className="p-2 text-right">{pmap.get(p.patient_id) && <button className="btn-ghost btn-sm" onClick={() => sendReceipt(p, pmap.get(p.patient_id)!)}><MessageCircle className="size-4" /> Recibo</button>}</td>
              </tr>
            ))}
            {!pays.length && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Sin pagos registrados.</td></tr>}
          </tbody>
        </table>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Registrar pago">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className="label">Paciente</label>
            <select className="input" value={pid} onChange={(e) => { setPid(e.target.value); setPlanId(""); }}>
              <option value="">Seleccione…</option>{patients.map((p) => <option key={p.id} value={p.id}>{fullName(p)}</option>)}
            </select></div>
          <div><label className="label">Plan</label>
            <select className="input" value={planId} onChange={(e) => setPlanId(e.target.value)}>
              <option value="">Sin plan</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.plan_name} · saldo {cop(planSummary(p).pending)}</option>)}
            </select></div>
          <div><label className="label">Valor (COP)</label><input type="number" className="input" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
          <div><label className="label">Método</label><select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label className="label">Fecha</label><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button className="btn-outline" onClick={() => save(false)}>Guardar</button>
            <button className="btn-whatsapp" onClick={() => save(true)}>Guardar y enviar recibo</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
