/**
 * NewAppointmentDialog – v2
 * Complete redesign per spec:
 *  - Fields in order: Paciente, Servicio, Modalidad, Plan, Fecha, Hora, Duración, Valor
 *  - Service dropdown from catalogue with auto-fill of duration/price
 *  - Hour selector in 12 h blocks of 15 min with end-time preview
 *  - Modality selector with teal/orange/purple filled buttons + checkmark
 *  - Domicilio → address (pre-filled from patient) + travel time + sub-location
 *  - Virtual → meeting link
 *  - Plan dropdown: active plans filtered by service, shows used/total + expiry
 *  - Patient selector with masked document (last 4 digits) + "+ Nuevo paciente"
 *  - Plan selector with "+ Crear plan nuevo"
 *  - Overlap conflict warning
 *  - Sticky footer with Cancel / Save always visible
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, AlertTriangle, X, ChevronDown, User, CalendarDays, Clock } from "lucide-react";
import { saveRow, useRows, listRows } from "@/lib/db";
import { todayKey, cop } from "@/lib/format";
import { MODALITIES, fullName, type Appointment, type Modality, type Patient, type PatientPlan } from "@/lib/types";
import { getTemplates, render, waLink } from "@/lib/whatsapp";
import { fDate, fTime } from "@/lib/format";
import { getServices, getServiceRate } from "@/lib/services";
import { Visit } from "@/domain/Visit";
import { TreatmentPlan } from "@/domain/TreatmentPlan";
import { PatientForm, PlanForm } from "./PatientForm";

// ─── helpers ────────────────────────────────────────────────────────────────

/** Returns all 15-min slots from 06:00 to 22:00 in 12-h format */
function buildTimeSlots(): { value: string; label: string }[] {
  const slots: { value: string; label: string }[] = [];
  for (let h = 6; h <= 22; h++) {
    for (let m = 0; m < 60; m += 15) {
      if (h === 22 && m > 0) break;
      const h24 = String(h).padStart(2, "0");
      const mm = String(m).padStart(2, "0");
      const value = `${h24}:${mm}`;
      const ampm = h < 12 ? "AM" : "PM";
      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      const label = `${h12}:${mm} ${ampm}`;
      slots.push({ value, label });
    }
  }
  return slots;
}

const TIME_SLOTS = buildTimeSlots();

/** Calculates end time label given start value (HH:MM) and duration (min) */
function calcEndLabel(startValue: string, durationMin: number): string {
  const [h = 0, m = 0] = startValue.split(":").map(Number);
  const totalMin = h * 60 + m + durationMin;
  const eh = Math.floor(totalMin / 60) % 24;
  const em = totalMin % 60;
  const ampm = eh < 12 ? "AM" : "PM";
  const h12 = eh === 0 ? 12 : eh > 12 ? eh - 12 : eh;
  return `${h12}:${String(em).padStart(2, "0")} ${ampm}`;
}

/** Builds an ISO start_time string combining dateKey (yyyy-mm-dd) and timeValue (HH:MM) in Bogotá */
function buildStartTime(dateKey: string, timeValue: string): string {
  return new Date(`${dateKey}T${timeValue}:00-05:00`).toISOString();
}

/** Masks all but the last 4 digits of a document number */
function maskDoc(doc: string): string {
  if (!doc || doc.length <= 4) return doc;
  return "···" + doc.slice(-4);
}

// ─── PatientSearchSelect ─────────────────────────────────────────────────────

function PatientSearchSelect({ value, patients, onChange, onNewPatient }: {
  value: string;
  patients: Patient[];
  onChange: (id: string) => void;
  onNewPatient: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return patients.filter((p) => p.is_active).slice(0, 8);
    return patients.filter((p) =>
      p.is_active && (
        fullName(p).toLowerCase().includes(q) ||
        p.document_number.toLowerCase().includes(q) ||
        p.document_number.slice(-4).includes(q)
      )
    ).slice(0, 8);
  }, [patients, query]);

  const selected = patients.find((p) => p.id === value);

  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <div
        className="input flex items-center gap-2 cursor-pointer"
        onClick={() => { setOpen(!open); if (!open) setQuery(""); }}
      >
        <User className="size-4 text-muted-foreground shrink-0" />
        <span className="flex-1 truncate text-sm">{selected ? fullName(selected) : <span className="text-muted-foreground">Buscar paciente…</span>}</span>
        <ChevronDown className={`size-4 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-border bg-card shadow-lg overflow-hidden">
          <div className="p-2 border-b border-border">
            <input
              autoFocus
              className="input h-8 text-sm"
              placeholder="Nombre o últimos 4 dígitos del doc…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {filtered.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => { onChange(p.id); setOpen(false); setQuery(""); }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-accent flex items-center justify-between gap-2 ${p.id === value ? "bg-primary-soft text-primary font-semibold" : ""}`}
              >
                <span className="truncate">{fullName(p)}</span>
                <span className="text-xs text-muted-foreground shrink-0">{p.document_type} ···{p.document_number.slice(-4)}</span>
              </button>
            ))}
            {filtered.length === 0 && <p className="px-3 py-3 text-sm text-muted-foreground">Sin resultados</p>}
          </div>
          <button
            type="button"
            onClick={() => { setOpen(false); onNewPatient(); }}
            className="w-full text-left px-3 py-2.5 text-sm font-semibold text-primary border-t border-border hover:bg-accent flex items-center gap-2"
          >
            <span className="text-lg leading-none">+</span> Nuevo paciente
          </button>
        </div>
      )}
    </div>
  );
}

// ─── ModalityButton ──────────────────────────────────────────────────────────

const MOD_STYLES: Record<Modality, { bg: string; border: string; text: string; dotBg: string }> = {
  consultorio: { bg: "bg-consultorio/10", border: "border-consultorio", text: "text-consultorio", dotBg: "bg-consultorio" },
  domicilio:   { bg: "bg-domicilio/10",   border: "border-domicilio",   text: "text-domicilio",   dotBg: "bg-domicilio" },
  virtual:     { bg: "bg-virtual/10",     border: "border-virtual",     text: "text-virtual",     dotBg: "bg-virtual" },
};

function ModalityButton({ value, current, label, onChange }: {
  value: Modality; current: Modality; label: string; onChange: (m: Modality) => void;
}) {
  const s = MOD_STYLES[value];
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onChange(value)}
      className={`flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 h-10 text-sm font-semibold transition-all cursor-pointer ${
        active ? `${s.bg} ${s.border} ${s.text}` : "border-input bg-card text-muted-foreground hover:border-muted-foreground"
      }`}
    >
      {active
        ? <Check className={`size-3.5 shrink-0 ${s.text}`} />
        : <span className={`size-2.5 rounded-full ${s.dotBg} opacity-50`} />}
      {label}
    </button>
  );
}

// ─── Conflict checker ────────────────────────────────────────────────────────

async function findConflict(startIso: string, endIso: string, excludeId = ""): Promise<Appointment | undefined> {
  const all = await listRows<Appointment>("appointments");
  return all.find((a) =>
    a.id !== excludeId &&
    a.status !== "Canceló" &&
    Visit.rangesOverlap(a.start_time, a.end_time, startIso, endIso)
  );
}

// ─── Main dialog ─────────────────────────────────────────────────────────────

export function NewAppointmentDialog({ open, onClose, presetPatient }: {
  open: boolean; onClose: () => void; presetPatient?: string | undefined;
}) {
  const patients = useRows<Patient>("patients") ?? [];
  const services = useMemo(() => getServices(), [open]);

  // ── field state ──
  const [pid, setPid] = useState("");
  const plans = useRows<PatientPlan>("patient_plans", "patient_id", pid) ?? [];
  const [planId, setPlanId] = useState("");
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [modality, setModality] = useState<Modality>("consultorio");
  const [subLoc, setSubLoc] = useState("medellin"); // "medellin" | "otros"
  const [dateKey, setDateKey] = useState(todayKey());
  const [timeValue, setTimeValue] = useState("08:00");
  const [duration, setDuration] = useState(60);
  const [price, setPrice] = useState(0);
  const [address, setAddress] = useState("");
  const [travelTime, setTravelTime] = useState(30);
  const [meetingLink, setMeetingLink] = useState("");
  const [conflict, setConflict] = useState<Appointment | undefined>();
  const [sending, setSending] = useState(false);

  // ── sub-modals ──
  const [showNewPatient, setShowNewPatient] = useState(false);
  const [showNewPlan, setShowNewPlan] = useState(false);

  // ── derived ──
  const selectedService = services.find((s) => s.id === serviceId);
  const hasPlan = !!planId;
  const isInPlan = hasPlan;
  // Solo un plan con servicio pactado puede fijar el servicio de la cita. Un plan
  // sin servicio no restringe nada, y bloquear el campo en ese caso haría creer
  // que existe una regla que no existe.
  const planServiceId = plans.find((x) => x.id === planId)?.service_id;
  const serviceLockedByPlan = !!planServiceId;
  const startIso = buildStartTime(dateKey, timeValue);
  const endIso = new Date(new Date(startIso).getTime() + duration * 60000).toISOString();
  const endLabel = calcEndLabel(timeValue, duration);

  // Active plans filtered by service (or all if no service linked)
  const filteredPlans = plans.filter(
    (p) => p.status === "Activo" && (!p.service_id || p.service_id === serviceId)
  );

  // ── effects ──

  // Reset on open
  useEffect(() => {
    if (!open) return;
    setPid(presetPatient ?? "");
    setPlanId("");
    const firstSvc = services[0];
    setServiceId(firstSvc?.id ?? "");
    setModality("consultorio");
    setSubLoc("medellin");
    setDateKey(todayKey());
    setTimeValue("08:00");
    setDuration(firstSvc?.duration_min ?? 60);
    setPrice(firstSvc?.rates.consultorio ?? 0);
    setAddress("");
    setTravelTime(30);
    setMeetingLink("");
    setConflict(undefined);
  }, [open]);

  // Fill address from patient
  useEffect(() => {
    const p = patients.find((x) => x.id === pid);
    if (p) setAddress(p.address ?? "");
    // Auto-select active plan
    const active = plans.find((x) => x.status === "Activo" && (!x.service_id || x.service_id === serviceId));
    setPlanId(active?.id ?? "");
  }, [pid]);

  // Auto-fill duration + price from service × modality (unless plan)
  useEffect(() => {
    if (isInPlan) return; // plan overrides price
    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return;
    setDuration(svc.duration_min);
    const key = Visit.rateKeyFor(modality, subLoc);
    setPrice(svc.rates[key] ?? 0);
  }, [serviceId, modality, subLoc]);

  // El plan manda sobre el servicio. Deshabilitar el campo no alcanza: se podía
  // quitar el plan, cambiar el servicio y volver a seleccionarlo, y la cita quedaba
  // guardada con un servicio distinto al pactado. Con la regla en el estado, el
  // orden de los clics deja de importar.
  useEffect(() => {
    const row = plans.find((x) => x.id === planId);
    if (!row) return;
    const resolved = TreatmentPlan.fromRow(row).serviceIdFor(serviceId);
    if (resolved !== serviceId) setServiceId(resolved);
  }, [planId, plans, serviceId]);

  // Price from plan
  useEffect(() => {
    const pl = plans.find((x) => x.id === planId);
    if (pl && pl.total_sessions) setPrice(Math.round(pl.total_fee / pl.total_sessions));
  }, [planId, plans]);

  // Conflict check
  useEffect(() => {
    if (!open || !pid) { setConflict(undefined); return; }
    findConflict(startIso, endIso).then(setConflict);
  }, [startIso, endIso, open, pid]);

  // ── submit ──
  const submit = async (sendWa: boolean) => {
    if (!pid) { toast.error("Seleccione un paciente"); return; }
    setSending(true);
    try {
      const appt = await saveRow<Appointment>("appointments", {
        id: "", patient_id: pid, plan_id: planId, service_id: serviceId, modality,
        start_time: startIso, end_time: endIso,
        status: "Pendiente",
        address: modality === "domicilio" ? address : "",
        price: isInPlan ? 0 : price,
        sub_location: modality === "domicilio" ? subLoc : undefined,
        travel_time: modality === "domicilio" ? travelTime : undefined,
        meeting_link: modality === "virtual" ? meetingLink : undefined,
      } as Appointment);
      toast.success("Cita creada");
      if (sendWa) {
        const p = patients.find((x) => x.id === pid)!;
        const t = getTemplates().bienvenida.body;
        window.open(waLink(p.phone, render(t, {
          nombre: p.first_name,
          fecha: fDate(appt.start_time),
          hora: fTime(appt.start_time),
          modalidad: MODALITIES.find((m) => m.value === modality)!.label,
        })), "_blank");
      }
      onClose();
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <>
      {/* Overlay */}
      <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Dialog */}
      <div
        className="fixed inset-x-0 bottom-0 z-50 flex flex-col bg-card rounded-t-2xl shadow-2xl md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:w-[680px] md:max-h-[92vh]"
        style={{ maxHeight: "92dvh" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-border shrink-0">
          <h2 className="font-display text-lg font-extrabold">Nueva cita</h2>
          <button type="button" onClick={onClose} className="btn-ghost p-1.5 h-8 w-8 rounded-lg text-muted-foreground">
            <X className="size-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">

          {/* 1. Paciente */}
          <div>
            <label className="label flex items-center gap-1"><User className="size-3" /> Paciente *</label>
            <PatientSearchSelect
              value={pid}
              patients={patients}
              onChange={setPid}
              onNewPatient={() => setShowNewPatient(true)}
            />
          </div>

          {/* 2. Servicio */}
          <div>
            <label className="label">Servicio *</label>
            <select
              className="input"
              value={serviceId}
              disabled={serviceLockedByPlan}
              onChange={(e) => setServiceId(e.target.value)}
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            {serviceLockedByPlan && (
              <p className="mt-1 text-xs text-muted-foreground">Este servicio lo fija el plan de tratamiento.</p>
            )}
          </div>

          {/* 3. Modalidad */}
          <div>
            <label className="label">Modalidad *</label>
            <div className="grid grid-cols-3 gap-2">
              {MODALITIES.map((m) => (
                <ModalityButton
                  key={m.value}
                  value={m.value}
                  current={modality}
                  label={m.label}
                  onChange={(v) => { setModality(v); setConflict(undefined); }}
                />
              ))}
            </div>

            {/* Sub-location (domicilio) */}
            {modality === "domicilio" && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[{ v: "medellin", l: "Medellín" }, { v: "otros", l: "Otros municipios" }].map(({ v, l }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setSubLoc(v)}
                    className={`flex items-center justify-center gap-1 rounded-xl border h-9 text-xs font-semibold transition-all ${subLoc === v ? "bg-domicilio/10 border-domicilio text-domicilio" : "border-input bg-card text-muted-foreground hover:border-muted-foreground"}`}
                  >
                    {subLoc === v && <Check className="size-3" />} {l}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4. Plan de tratamiento */}
          <div>
            <label className="label">Plan de tratamiento</label>
            <select
              className="input"
              value={planId}
              onChange={(e) => {
                if (e.target.value === "__new__") { setShowNewPlan(true); }
                else { setPlanId(e.target.value); }
              }}
            >
              <option value="">Sin plan (sesión suelta)</option>
              {filteredPlans.map((p) => {
                const exp = p.expires_at ? ` · vence ${new Date(p.expires_at).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })}` : "";
                return (
                  <option key={p.id} value={p.id}>
                    {p.plan_name} ({p.completed_sessions}/{p.total_sessions}){exp}
                  </option>
                );
              })}
              {!pid && <option disabled>— Seleccione paciente primero —</option>}
              <option value="__new__">+ Crear plan nuevo</option>
            </select>
            {isInPlan && (
              <p className="mt-1 text-xs text-virtual font-semibold">✓ Incluido en el plan · precio bloqueado</p>
            )}
          </div>

          {/* 5–6. Fecha y Hora */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label flex items-center gap-1"><CalendarDays className="size-3" /> Fecha *</label>
              <input
                type="date"
                className="input"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
              />
            </div>
            <div>
              <label className="label flex items-center gap-1"><Clock className="size-3" /> Hora *</label>
              <select
                className="input"
                value={timeValue}
                onChange={(e) => setTimeValue(e.target.value)}
              >
                {TIME_SLOTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground -mt-2">
            Fin estimado: <span className="font-semibold text-foreground">{endLabel}</span>
          </p>

          {/* 7. Duración */}
          <div>
            <label className="label">Duración (minutos)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={15}
                step={15}
                className="input flex-1"
                value={duration}
                onChange={(e) => setDuration(Math.max(15, Number(e.target.value)))}
              />
              <span className="text-xs text-muted-foreground shrink-0">→ fin {endLabel}</span>
            </div>
          </div>

          {/* 8. Valor */}
          <div>
            <label className="label">Valor (COP)</label>
            {isInPlan ? (
              <div className="input flex items-center gap-2 bg-muted text-muted-foreground cursor-not-allowed">
                <span className="text-sm font-semibold">Incluido en el plan</span>
              </div>
            ) : (
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">$</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  className="input pl-6"
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                />
              </div>
            )}
            {!isInPlan && selectedService && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tarifa sugerida: <span className="font-semibold">{cop(selectedService.rates[Visit.rateKeyFor(modality, subLoc)])}</span>
              </p>
            )}
          </div>

          {/* Domicilio extras */}
          {modality === "domicilio" && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-domicilio/5 border border-domicilio/20">
              <div className="col-span-2">
                <label className="label text-domicilio">Dirección de la visita</label>
                <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Ej: Cra 43A # 18-12, El Poblado" />
              </div>
              <div>
                <label className="label text-domicilio">Tiempo de traslado (min)</label>
                <input type="number" min={0} step={5} className="input" value={travelTime} onChange={(e) => setTravelTime(Number(e.target.value))} />
              </div>
            </div>
          )}

          {/* Virtual extras */}
          {modality === "virtual" && (
            <div className="p-3 rounded-xl bg-virtual/5 border border-virtual/20">
              <label className="label text-virtual">Enlace de la sesión</label>
              <input className="input" type="url" value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="https://meet.google.com/… o Zoom" />
            </div>
          )}

          {/* Conflict warning */}
          {conflict && (
            <div className="flex items-start gap-2 rounded-xl bg-warning/10 border border-warning/40 px-3 py-2.5">
              <AlertTriangle className="size-4 text-warning shrink-0 mt-0.5" />
              <p className="text-xs text-foreground">
                <span className="font-semibold">Cruce de horario:</span> ya existe una cita de{" "}
                {fTime(conflict.start_time)} a {fTime(conflict.end_time)} en ese intervalo.
              </p>
            </div>
          )}

        </div>

        {/* Sticky footer */}
        <div className="shrink-0 px-5 py-4 border-t border-border bg-card flex flex-col sm:flex-row gap-2 sm:justify-end">
          <button type="button" className="btn-outline order-2 sm:order-1" onClick={onClose} disabled={sending}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-whatsapp order-3 sm:order-2"
            onClick={() => submit(true)}
            disabled={sending || !pid}
          >
            Guardar y confirmar WhatsApp
          </button>
          <button
            type="button"
            className="btn-primary order-1 sm:order-3"
            onClick={() => submit(false)}
            disabled={sending || !pid}
          >
            Guardar cita
          </button>
        </div>
      </div>

      {/* Sub-modals */}
      {showNewPatient && (
        <PatientForm
          open
          onClose={() => setShowNewPatient(false)}
        />
      )}
      {showNewPlan && pid && (
        <PlanForm
          open
          patientId={pid}
          onClose={() => setShowNewPlan(false)}
        />
      )}
    </>
  );
}
