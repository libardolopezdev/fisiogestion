import { useState, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { BookmarkCheck, ChevronDown } from "lucide-react";
import { Modal } from "./AppShell";
import { saveRow, useRows } from "@/lib/db";
import { fullName, type Patient, type PatientPlan } from "@/lib/types";

const F: { k: keyof Patient; label: string; type?: string; opts?: string[] }[] = [
  { k: "document_type", label: "Tipo de documento", opts: ["CC", "TI", "CE", "PA", "RC", "PPT"] },
  { k: "document_number", label: "Número de documento" },
  { k: "first_name", label: "Nombres" },
  { k: "last_name", label: "Apellidos" },
  { k: "dob", label: "Fecha de nacimiento", type: "date" },
  { k: "gender", label: "Género", opts: ["Femenino", "Masculino", "Otro"] },
  { k: "marital_status", label: "Estado civil", opts: ["Soltero(a)", "Casado(a)", "Unión libre", "Separado(a)", "Viudo(a)"] },
  { k: "occupation", label: "Ocupación" },
  { k: "phone", label: "Celular (WhatsApp)", type: "tel" },
  { k: "email", label: "Correo electrónico", type: "email" },
  { k: "address", label: "Dirección" },
  { k: "department", label: "Departamento" },
  { k: "municipality", label: "Municipio" },
  { k: "insurance", label: "EPS / Aseguradora" },
  { k: "patient_type", label: "Tipo de paciente", opts: ["Particular", "Prepagada", "Póliza", "EPS"] },
  { k: "coverage", label: "Cobertura" },
  { k: "emergency_contact", label: "Contacto de emergencia" },
  { k: "emergency_phone", label: "Teléfono de emergencia", type: "tel" },
];

const EMPTY = { department: "Antioquia", municipality: "Medellín", document_type: "CC", patient_type: "Particular", is_active: true } as Partial<Patient>;

export function PatientForm({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Patient }) {
  const [p, setP] = useState<Partial<Patient>>(initial ?? EMPTY);
  const navigate = useNavigate();
  const patients = useRows<Patient>("patients") ?? [];

  const duplicatePatient = useMemo(() => {
    const docType = p.document_type?.trim();
    const docNum = p.document_number?.trim();
    if (!docType || !docNum) return null;
    return (
      patients.find(
        (item) =>
          item.id !== initial?.id &&
          item.document_type === docType &&
          (item.document_number || "").trim() === docNum
      ) ?? null
    );
  }, [patients, p.document_type, p.document_number, initial?.id]);

  const save = async () => {
    if (!p.document_number || !p.document_number.trim()) {
      toast.error("El número de documento es obligatorio");
      return;
    }
    if (!p.first_name || !p.phone) {
      toast.error("Nombre y celular son obligatorios");
      return;
    }
    if (!initial && duplicatePatient) {
      toast.error(
        `Ya existe un paciente registrado con ese número de documento. Busca '${fullName(duplicatePatient)}' en el listado.`
      );
      return;
    }
    await saveRow<Patient>("patients", { ...(p as Patient), id: p.id ?? "" });
    toast.success("Paciente guardado");
    if (!initial) setP(EMPTY);
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title={initial ? "Editar paciente" : "Nuevo paciente"}>
      <div className="grid gap-3 sm:grid-cols-2">
        {F.map((f) => (
          <div key={f.k}>
            <label className="label">{f.label}</label>
            {f.opts ? (
              <select className="input" value={(p[f.k] as string) ?? ""} onChange={(e) => setP({ ...p, [f.k]: e.target.value })}>
                <option value="">—</option>{f.opts.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input className="input" type={f.type ?? "text"} value={(p[f.k] as string) ?? ""} onChange={(e) => setP({ ...p, [f.k]: e.target.value })} />
            )}
            {f.k === "document_number" && duplicatePatient && (
              <div className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-950 dark:text-amber-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>
                    ⚠️ Ya existe un paciente con este documento:{" "}
                    <strong>{fullName(duplicatePatient)}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate({
                        to: "/pacientes/$id",
                        params: { id: duplicatePatient.id },
                      });
                    }}
                    className="font-semibold underline text-amber-800 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-100 text-left shrink-0 cursor-pointer"
                  >
                    Ver paciente →
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={!!p.is_active} onChange={(e) => setP({ ...p, is_active: e.target.checked })} /> Paciente activo</label>
        <div className="sm:col-span-2 flex justify-end"><button className="btn-primary" onClick={save}>Guardar paciente</button></div>
      </div>
    </Modal>
  );
}

// ─── Plan templates (localStorage) ─────────────────────────────────────────
const TPL_KEY = "fg_plan_templates_v1";
export interface PlanTemplate { name: string; sessions: number; fee: number; }

export function getPlanTemplates(): PlanTemplate[] {
  try { const r = localStorage.getItem(TPL_KEY); if (r) return JSON.parse(r); } catch { /* */ }
  return [
    { name: "Plan básico (5 sesiones)", sessions: 5, fee: 350000 },
    { name: "Plan estándar (10 sesiones)", sessions: 10, fee: 650000 },
    { name: "Plan intensivo (20 sesiones)", sessions: 20, fee: 1200000 },
    { name: "Plan de rehabilitación piso pélvico", sessions: 12, fee: 900000 },
  ];
}

export function savePlanTemplate(tpl: PlanTemplate): void {
  const list = getPlanTemplates();
  // update if name matches, else append
  const idx = list.findIndex((t) => t.name === tpl.name);
  if (idx >= 0) list[idx] = tpl; else list.push(tpl);
  localStorage.setItem(TPL_KEY, JSON.stringify(list));
}

export function deletePlanTemplate(name: string): void {
  const list = getPlanTemplates().filter((t) => t.name !== name);
  localStorage.setItem(TPL_KEY, JSON.stringify(list));
}

// ─── PlanForm ────────────────────────────────────────────────────────────────

export function PlanForm({ open, onClose, patientId }: { open: boolean; onClose: () => void; patientId: string }) {
  const [templates, setTemplates] = useState<PlanTemplate[]>(() => getPlanTemplates());
  const [name, setName] = useState("Plan estándar (10 sesiones)");
  const [sessions, setSessions] = useState(10);
  const [fee, setFee] = useState(650000);
  const [tplOpen, setTplOpen] = useState(false);

  const applyTemplate = (t: PlanTemplate) => {
    setName(t.name); setSessions(t.sessions); setFee(t.fee); setTplOpen(false);
  };

  const saveAsTemplate = () => {
    const tpl: PlanTemplate = { name, sessions, fee };
    savePlanTemplate(tpl);
    setTemplates(getPlanTemplates());
    toast.success(`Plantilla "${name}" guardada`);
  };

  const removeTemplate = (tplName: string) => {
    deletePlanTemplate(tplName);
    setTemplates(getPlanTemplates());
    toast.success("Plantilla eliminada");
  };

  const save = async () => {
    if (!name.trim()) { toast.error("Ingrese un nombre para el plan"); return; }
    await saveRow<PatientPlan>("patient_plans", {
      id: "", patient_id: patientId, plan_name: name,
      total_sessions: sessions, completed_sessions: 0,
      total_fee: fee, paid_amount: 0, status: "Activo",
    });
    toast.success("Plan creado");
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Nuevo plan de tratamiento">
      <div className="grid gap-3 sm:grid-cols-3">

        {/* Template selector */}
        <div className="sm:col-span-3">
          <label className="label">Usar plantilla</label>
          <div className="relative">
            <button
              type="button"
              onClick={() => setTplOpen(!tplOpen)}
              className="input flex items-center justify-between gap-2 cursor-pointer text-left text-sm"
            >
              <span className="text-muted-foreground">Seleccionar plantilla guardada…</span>
              <ChevronDown className={`size-4 text-muted-foreground shrink-0 transition-transform ${tplOpen ? "rotate-180" : ""}`} />
            </button>
            {tplOpen && (
              <div className="absolute z-50 mt-1 w-full rounded-xl border border-border bg-card shadow-lg overflow-hidden">
                {templates.length === 0 && (
                  <p className="px-3 py-3 text-sm text-muted-foreground">No hay plantillas guardadas aún.</p>
                )}
                {templates.map((t) => (
                  <div key={t.name} className="flex items-center gap-1 px-2 hover:bg-accent">
                    <button
                      type="button"
                      onClick={() => applyTemplate(t)}
                      className="flex-1 text-left py-2.5 text-sm"
                    >
                      <span className="font-medium">{t.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{t.sessions} ses. · ${new Intl.NumberFormat("es-CO").format(t.fee)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTemplate(t.name)}
                      title="Eliminar plantilla"
                      className="p-1 text-muted-foreground hover:text-destructive rounded"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Fields */}
        <div className="sm:col-span-3">
          <label className="label">Nombre del plan</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label">Total sesiones</label>
          <input type="number" className="input" value={sessions} onChange={(e) => setSessions(Number(e.target.value))} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Valor total (COP)</label>
          <input type="number" className="input" value={fee} onChange={(e) => setFee(Number(e.target.value))} />
        </div>

        {/* Actions */}
        <div className="sm:col-span-3 flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            className="btn-outline btn-sm flex items-center gap-1.5 text-xs"
            onClick={saveAsTemplate}
            title="Guarda estos valores como plantilla reutilizable"
          >
            <BookmarkCheck className="size-3.5" />
            Guardar como plantilla
          </button>
          <button className="btn-primary" onClick={save}>Crear plan</button>
        </div>
      </div>
    </Modal>
  );
}
