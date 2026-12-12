import { Link } from "@tanstack/react-router";
import { MapPin, MessageCircle, Bell, Send } from "lucide-react";
import { getRow, listRows, saveRow } from "@/lib/db";
import { cop, fDate, fTime } from "@/lib/format";
import { recomputePlan, planSummary } from "@/lib/plans";
import { getServices } from "@/lib/services";
import { MODALITIES, STATUSES, fullName, type Appointment, type ApptStatus, type Patient, type PatientPlan } from "@/lib/types";
import { getTemplates, postSessionTemplate, render, waLink } from "@/lib/whatsapp";

export async function sendPostSession(a: Appointment, p: Patient) {
  const tpl = getTemplates();
  const plan = a.plan_id ? await getRow<PatientPlan>("patient_plans", a.plan_id) : undefined;
  const future = (await listRows<Appointment>("appointments", "patient_id", p.id))
    .filter((x) => x.start_time > a.start_time && x.status !== "Canceló")
    .sort((x, y) => x.start_time.localeCompare(y.start_time))[0];
  const total = plan?.total_sessions ?? 1;
  const current = plan?.completed_sessions ?? 1;
  const s = plan ? planSummary(plan) : { remaining: 0, pending: 0 };
  const key = postSessionTemplate(current, total);
  const text = render(tpl[key].body, {
    nombre: p.first_name,
    sesion_actual: current,
    total_sesiones: total,
    sesiones_faltantes: s.remaining,
    fecha_proxima_cita: future ? fDate(future.start_time) : "por agendar",
    hora: future ? fTime(future.start_time) : "--:--",
    estado_pago: s.pending > 0 ? `saldo pendiente ${cop(s.pending)}` : "a paz y salvo",
  });
  window.open(waLink(p.phone, text), "_blank");
}

export function AppointmentCard({ a, patient }: { a: Appointment; patient?: Patient | undefined }) {
  const mod = MODALITIES.find((m) => m.value === a.modality)!;
  const setStatus = async (status: ApptStatus) => {
    await saveRow<Appointment>("appointments", { ...a, status });
    await recomputePlan(a.plan_id);
  };
  const reminder = () => {
    if (!patient) return;
    const text = render(getTemplates().recordatorio.body, { nombre: patient.first_name, fecha: fDate(a.start_time), hora: fTime(a.start_time), modalidad: mod.label });
    window.open(waLink(patient.phone, text), "_blank");
  };
  // La cita guarda el identificador del servicio; en pantalla va el nombre.
  const serviceLabel = getServices().find((s) => s.id === a.service_id)?.name ?? a.service_id;
  return (
    <div className={`card mod-${a.modality} mod-bar flex flex-col gap-3 sm:flex-row sm:items-center`}>
      <div className="w-20 shrink-0">
        <div className="font-display text-xl font-extrabold">{fTime(a.start_time)}</div>
        <div className="text-xs text-muted-foreground">a {fTime(a.end_time)}</div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {patient ? (
            <Link to="/pacientes/$id" params={{ id: patient.id }} className="font-bold hover:text-primary">{fullName(patient)}</Link>
          ) : <span className="font-bold">Paciente</span>}
          <span className="chip mod-soft border-transparent">{mod.label}</span>
          <span className={`chip chip-${a.status}`}>{a.status}</span>
        </div>
        <div className="text-sm text-muted-foreground truncate">{serviceLabel}{a.price ? ` · ${cop(a.price)}` : ""}{a.address ? ` · ${a.address}` : ""}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-8 w-auto text-xs" value={a.status} onChange={(e) => setStatus(e.target.value as ApptStatus)} aria-label="Estado">
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        {a.modality === "domicilio" && a.address && (
          <a className="btn-outline btn-sm" target="_blank" rel="noreferrer"
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.address + ", Medellín, Colombia")}`}>
            <MapPin className="size-4" /> Cómo llegar
          </a>
        )}
        {patient && a.status !== "Asistió" && (
          <button className="btn-outline btn-sm" onClick={reminder}><Bell className="size-4" /> Recordar</button>
        )}
        {patient && a.status === "Asistió" && (
          <button className="btn-whatsapp btn-sm" onClick={() => sendPostSession(a, patient)}><Send className="size-4" /> Resumen</button>
        )}
        {patient && <a className="btn-ghost btn-sm" href={waLink(patient.phone, "")} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle className="size-4" /></a>}
      </div>
    </div>
  );
}
