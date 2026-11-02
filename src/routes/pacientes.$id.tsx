import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { MessageCircle, Printer } from "lucide-react";
import { PageTitle, useNewAppt } from "@/components/AppShell";
import { PatientForm, PlanForm } from "@/components/PatientForm";
import { ClinicalTimeline, type ClinicalTimelineItem, EncounterForm, EvaluationForm } from "@/components/Clinical";
import { PrintableHistory } from "@/components/PrintableHistory";
import { AppointmentCard } from "@/components/AppointmentCard";
import { useRow, useRows } from "@/lib/db";
import { cop, fDate } from "@/lib/format";
import { planSummary, looseSessionsSummary } from "@/lib/plans";
import { fullName, type Appointment, type Encounter, type Evaluation, type Patient, type PatientPlan, type Payment } from "@/lib/types";
import { waLink } from "@/lib/whatsapp";

export const Route = createFileRoute("/pacientes/$id")({
  head: () => ({
    meta: [
      { title: "Perfil del paciente — FisioGestión" },
      { name: "description", content: "Datos, plan de tratamiento e historia clínica del paciente." },
      { property: "og:title", content: "Perfil del paciente — FisioGestión" },
      { property: "og:description", content: "Datos, plan de tratamiento e historia clínica del paciente." },
    ],
  }),
  component: Perfil,
});

export function PlanCard({ plan }: { plan: PatientPlan }) {
  const s = planSummary(plan);
  const payPct = plan.total_fee ? Math.min(100, Math.round((plan.paid_amount / plan.total_fee) * 100)) : 0;
  return (
    <div className="card">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="font-bold">{plan.plan_name}</h3>
        <span className={`chip ml-auto ${plan.status === "Activo" ? "chip-Confirmada" : "chip-Asistió"}`}>{plan.status}</span>
      </div>
      <div className="label">Sesiones</div>
      <div className="progress"><div style={{ width: `${s.pct}%` }} /></div>
      <div className="mt-1 mb-3 text-sm font-semibold">{plan.completed_sessions} / {plan.total_sessions} completadas | {s.remaining} pendientes</div>
      <div className="label">Estado financiero</div>
      <div className="progress"><div className="bg-success!" style={{ width: `${payPct}%` }} /></div>
      <div className="mt-1 grid grid-cols-3 text-sm">
        <div><div className="text-xs text-muted-foreground">Total plan</div><b>{cop(plan.total_fee)}</b></div>
        <div><div className="text-xs text-muted-foreground">Pagado</div><b className="text-success">{cop(plan.paid_amount)}</b></div>
        <div><div className="text-xs text-muted-foreground">Saldo pendiente</div><b className={s.pending ? "text-destructive" : ""}>{cop(s.pending)}</b></div>
      </div>
    </div>
  );
}

export function LooseSessionsCard({
  summary,
}: {
  summary: ReturnType<typeof looseSessionsSummary>;
}) {
  const payPct = summary.total_fee
    ? Math.min(100, Math.round((summary.paid_amount / summary.total_fee) * 100))
    : summary.paid_amount > 0 ? 100 : 0;
  const sessionPct = summary.total_sessions
    ? Math.min(100, Math.round((summary.attended_sessions / summary.total_sessions) * 100))
    : 0;

  return (
    <div className="card">
      <div className="mb-3 flex items-center gap-2">
        <h3 className="font-bold">Citas sueltas (sin plan)</h3>
        <span className={`chip ml-auto ${summary.pending > 0 ? "chip-Pendiente" : "chip-Asistió"}`}>
          {summary.pending > 0 ? "Saldo pendiente" : "Al día"}
        </span>
      </div>
      <div className="label">Sesiones</div>
      <div className="progress"><div style={{ width: `${sessionPct}%` }} /></div>
      <div className="mt-1 mb-3 text-sm font-semibold">
        {summary.attended_sessions} / {summary.total_sessions} asistidas
      </div>
      <div className="label">Estado financiero</div>
      <div className="progress"><div className="bg-success!" style={{ width: `${payPct}%` }} /></div>
      <div className="mt-1 grid grid-cols-3 text-sm">
        <div><div className="text-xs text-muted-foreground">Total asistidas</div><b>{cop(summary.total_fee)}</b></div>
        <div><div className="text-xs text-muted-foreground">Pagado</div><b className="text-success">{cop(summary.paid_amount)}</b></div>
        <div><div className="text-xs text-muted-foreground">Saldo pendiente</div><b className={summary.pending ? "text-destructive" : ""}>{cop(summary.pending)}</b></div>
      </div>
    </div>
  );
}

function Perfil() {
  const { id } = Route.useParams();
  const p = useRow<Patient>("patients", id);
  const plans = useRows<PatientPlan>("patient_plans", "patient_id", id) ?? [];
  const appts = (useRows<Appointment>("appointments", "patient_id", id) ?? []).sort((a, b) => b.start_time.localeCompare(a.start_time));
  const evals = (useRows<Evaluation>("evaluations", "patient_id", id) ?? []).sort((a, b) => b.date.localeCompare(a.date));
  const encs = (useRows<Encounter>("encounters", "patient_id", id) ?? []).sort((a, b) => b.date.localeCompare(a.date));
  const payments = useRows<Payment>("payments", "patient_id", id) ?? [];
  const openAppt = useNewAppt();
  const [modal, setModal] = useState<null | "edit" | "plan" | "eval" | "enc">(null);
  const [editEval, setEditEval] = useState<Evaluation>();
  const [editEnc, setEditEnc] = useState<Encounter>();
  const [tab, setTab] = useState<"historia" | "citas" | "datos">("historia");

  const looseAppts = useMemo(() => appts.filter((a) => !a.plan_id), [appts]);
  const looseSummary = useMemo(() => looseSessionsSummary(looseAppts, payments), [looseAppts, payments]);

  if (p === undefined) return null;
  if (p === null) return <div className="card">Paciente no encontrado. <Link to="/pacientes" search={{ q: undefined }} className="text-primary">Volver</Link></div>;
  const active = plans.find((x) => x.status === "Activo");

  return (
    <>
      <div className="no-print">
        <PageTitle title={fullName(p)} sub={`${p.document_type} ${p.document_number} · ${p.phone} · ${p.insurance || "Particular"}`} action={
          <div className="flex flex-wrap gap-2">
            <a className="btn-whatsapp btn-sm" href={waLink(p.phone, `¡Hola ${p.first_name}!`)} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> WhatsApp</a>
            <button className="btn-outline btn-sm" onClick={() => setModal("edit")}>Editar datos</button>
            <button className="btn-outline btn-sm" onClick={() => openAppt(p.id)}>+ Cita</button>
            <button className="btn-primary btn-sm" onClick={() => { setEditEval(undefined); setModal("eval"); }}>+ Nueva Evaluación</button>
            <button className="btn-primary btn-sm" onClick={() => { setEditEnc(undefined); setModal("enc"); }}>+ Nueva Evolución</button>
          </div>
        } />
        <div className="mb-6 grid gap-4 md:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between"><h2 className="font-bold">Plan de tratamiento activo</h2><button className="btn-ghost btn-sm" onClick={() => setModal("plan")}>+ Nuevo plan</button></div>
            {active ? <PlanCard plan={active} /> : <div className="card text-sm text-muted-foreground">Sin plan activo.</div>}
          </div>
          <div className="flex flex-col gap-4">
            {looseAppts.length > 0 && (
              <div>
                <h2 className="mb-2 font-bold">Citas individuales</h2>
                <LooseSessionsCard summary={looseSummary} />
              </div>
            )}
            {plans.filter((x) => x.status !== "Activo").length > 0 && (
              <div><h2 className="mb-2 font-bold">Planes completados</h2><div className="flex flex-col gap-2">{plans.filter((x) => x.status !== "Activo").map((pl) => <PlanCard key={pl.id} plan={pl} />)}</div></div>
            )}
          </div>
        </div>
        <div className="mb-4 flex gap-1 border-b border-border">
          {(["historia", "citas", "datos"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 text-sm font-semibold border-b-2 ${tab === t ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}>
              {t === "historia" ? "Historia clínica" : t === "citas" ? "Citas" : "Datos personales"}
            </button>
          ))}
        </div>
        {tab === "historia" && (
          <div className="flex flex-col gap-3">
            <div className="flex justify-between items-center mb-2">
              <h3 className="font-bold text-foreground">Registros Clínicos</h3>
              <button className="btn-outline btn-sm font-bold bg-white shadow-sm" onClick={() => window.print()}>
                <Printer className="size-4" /> Imprimir Documento Oficial
              </button>
            </div>
            <ClinicalTimeline
              items={[
                ...evals.map((e) => ({
                  id: e.id,
                  kind: "eval" as const,
                  date: e.date,
                  is_locked: e.is_locked,
                  label: e.type === "Piso_Pelvico" ? "Evaluación Piso Pélvico" : "Evaluación Fisioterapia General",
                  ev: e,
                })),
                ...encs.map((e) => ({
                  id: e.id,
                  kind: "enc" as const,
                  date: e.date,
                  is_locked: e.is_locked,
                  label: "Evolución",
                  en: e,
                })),
              ].sort((a, b) => b.date.localeCompare(a.date))}
              onEditEval={(e) => { setEditEval(e); setModal("eval"); }}
              onEditEnc={(e) => { setEditEnc(e); setModal("enc"); }}
            />
          </div>
        )}
        {tab === "citas" && <div className="flex flex-col gap-3">{appts.map((a) => <div key={a.id}><div className="mb-1 text-xs font-bold text-muted-foreground">{fDate(a.start_time)}</div><AppointmentCard a={a} patient={p} /></div>)}</div>}
        {tab === "datos" && (
          <div className="card grid gap-3 text-sm sm:grid-cols-3">
            {([
              ["Fecha de nacimiento", p.dob ? fDate(p.dob + "T12:00:00-05:00") : ""], ["Género", p.gender], ["Estado civil", p.marital_status],
              ["Ocupación", p.occupation], ["Correo", p.email], ["Dirección", p.address], ["Municipio", `${p.municipality}, ${p.department}`],
              ["Aseguradora", p.insurance], ["Tipo de paciente", p.patient_type], ["Cobertura", p.coverage],
              ["Contacto de emergencia", `${p.emergency_contact} ${p.emergency_phone}`],
            ] as [string, string][]).map(([k, v]) => <div key={k}><div className="label">{k}</div>{v || "—"}</div>)}
          </div>
        )}
      </div>

      <PrintableHistory patient={p} evals={evals} encs={encs} />
      {modal === "edit" && <PatientForm open onClose={() => setModal(null)} initial={p} />}
      {modal === "plan" && <PlanForm open onClose={() => setModal(null)} patientId={p.id} />}
      {modal === "eval" && <EvaluationForm open onClose={() => setModal(null)} patientId={p.id} initial={editEval} />}
      {modal === "enc" && <EncounterForm open onClose={() => setModal(null)} patientId={p.id} initial={editEnc} />}
    </>
  );
}
