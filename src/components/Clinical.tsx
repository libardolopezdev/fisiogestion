import { useState, useMemo, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import {
  Lock,
  PenLine,
  ChevronDown,
  FileText,
  ClipboardList,
  CheckCircle,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { Modal } from "./AppShell";
import { SignaturePad } from "./SignaturePad";
import { saveRow, useRows } from "@/lib/db";
import { fDate, fDateTime, todayKey } from "@/lib/format";
import type { Appointment, Correction, Encounter, Evaluation } from "@/lib/types";
import {
  loadEncryptedDraft,
  saveEncryptedDraft,
  removeEncryptedDraft,
  computeIntegrityHash,
  verifyEvaluationIntegrity,
  computeEncounterIntegrityHash,
  verifyEncounterIntegrity,
} from "@/lib/draftSecurity";
import { getAuthUser } from "@/lib/auth";

type Field = { k: string; label: string; kind?: "text" | "area" | "eva" };
const GENERAL: Field[] = [
  { k: "motivo", label: "Motivo de consulta", kind: "area" },
  { k: "enfermedad_actual", label: "Enfermedad actual", kind: "area" },
  {
    k: "antecedentes",
    label: "Antecedentes (patológicos, quirúrgicos, farmacológicos)",
    kind: "area",
  },
  { k: "diagnostico_medico", label: "Diagnóstico médico" },
  { k: "inspeccion", label: "Examen físico: inspección y postura", kind: "area" },
  { k: "palpacion", label: "Palpación", kind: "area" },
  { k: "arcos", label: "Arcos de movimiento", kind: "area" },
  { k: "fuerza", label: "Fuerza muscular (Daniels)", kind: "area" },
  { k: "marcha", label: "Marcha y equilibrio", kind: "area" },
  { k: "eva", label: "Dolor EVA (0-10)", kind: "eva" },
  { k: "diagnostico_ft", label: "Diagnóstico fisioterapéutico", kind: "area" },
  { k: "plan", label: "Plan de intervención y objetivos", kind: "area" },
];
const PELVICO: Field[] = [
  { k: "motivo", label: "Motivo de consulta", kind: "area" },
  { k: "gineco", label: "Antecedentes gineco-obstétricos (G/P/C/A, tipo de parto)", kind: "area" },
  { k: "urinario", label: "Síntomas urinarios (urgencia, escapes, frecuencia)", kind: "area" },
  { k: "intestinal", label: "Función intestinal", kind: "area" },
  { k: "sexual", label: "Función sexual / dispareunia", kind: "area" },
  { k: "inspeccion", label: "Inspección perineal", kind: "area" },
  { k: "oxford", label: "Fuerza de piso pélvico (Oxford modificada 0-5)" },
  { k: "perfect", label: "Esquema PERFECT", kind: "area" },
  { k: "prolapso", label: "Prolapso (POP-Q)" },
  { k: "diastasis", label: "Diástasis abdominal" },
  { k: "eva", label: "Dolor EVA (0-10)", kind: "eva" },
  { k: "plan", label: "Plan de intervención y objetivos", kind: "area" },
];
const DOWNTON = [
  { k: "caidas", label: "Caídas previas" },
  { k: "medicamentos", label: "Medicamentos (tranquilizantes, diuréticos, hipotensores…)" },
  { k: "deficit_sensorial", label: "Déficit sensorial (visual, auditivo, extremidades)" },
  { k: "confusion", label: "Estado mental confuso" },
  { k: "marcha_insegura", label: "Deambulación insegura / con ayuda" },
];
export const QUICK_OBS = [
  "Buena tolerancia",
  "Disminución del dolor",
  "Mejora en arcos",
  "Ejercicio terapéutico",
  "Electroterapia",
  "Terapia manual",
  "Crioterapia",
  "Termoterapia",
  "Educación al paciente",
  "Plan casero entregado",
  "Fatiga",
  "Dolor post-sesión",
];

export const downtonScore = (d: Record<string, boolean>) =>
  Object.values(d || {}).filter(Boolean).length;

function SignedBadge({ signed }: { signed: string | null }) {
  return signed ? (
    <span className="chip bg-success/10 text-success border-success/30">
      <Lock className="mr-1 size-3" /> Firmado {fDateTime(signed)}
    </span>
  ) : (
    <span className="chip chip-Pendiente">Borrador</span>
  );
}

function Corrections({ targetId, locked }: { targetId: string; locked: boolean }) {
  const list = (useRows<Correction>("encounter_corrections", "encounter_id", targetId) ?? []).sort(
    (a, b) => a.date.localeCompare(b.date),
  );
  const [text, setText] = useState("");
  if (!locked) return null;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="label">Correcciones (solo se pueden agregar)</div>
      {list.map((c) => (
        <div key={c.id} className="mb-2 rounded-xl bg-muted p-2 text-sm">
          <div className="text-xs text-muted-foreground">
            {fDateTime(c.date)} · {c.author}
          </div>
          {c.text}
        </div>
      ))}
      <div className="flex gap-2">
        <input
          className="input"
          placeholder="Agregar corrección…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          className="btn-outline"
          disabled={!text.trim()}
          onClick={async () => {
            await saveRow<Correction>("encounter_corrections", {
              id: "",
              encounter_id: targetId,
              text: text.trim(),
              author: "Ft. Camila Suárez",
              date: new Date().toISOString(),
            });
            setText("");
            toast.success("Corrección agregada");
          }}
        >
          <PenLine className="size-4" /> Corrección
        </button>
      </div>
    </div>
  );
}

import { PelvicEvaluationForm } from "./PelvicEvaluationForm";
import { PelvicEvaluationView } from "./PelvicEvaluationView";
import { Cie10Combobox } from "./Cie10Combobox";

export function EvaluationView({
  ev,
  onEdit,
}: {
  ev: Evaluation;
  onEdit?: (() => void) | undefined;
}) {
  const [integrity, setIntegrity] = useState<{ verified: boolean; isLegacy: boolean } | null>(null);

  useEffect(() => {
    let mounted = true;
    verifyEvaluationIntegrity(ev).then((res) => {
      if (mounted) setIntegrity(res);
    });
    return () => {
      mounted = false;
    };
  }, [ev]);

  if (ev.type === "Piso_Pelvico") {
    return <PelvicEvaluationView ev={ev} onEdit={onEdit} />;
  }
  const fields = GENERAL;
  const d = (ev.clinical_data as Record<string, any>) || {};

  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Evaluación Fisioterapia General</h3>
        <span className="text-sm text-muted-foreground">{fDate(ev.date)}</span>
        <SignedBadge signed={ev.signed_at} />
        {integrity && !integrity.isLegacy && integrity.verified && (
          <span className="chip bg-success/15 text-success border-success/30 font-semibold text-[11px]">
            <CheckCircle className="mr-1 size-3" /> Integridad verificada (sin cambios detectados)
          </span>
        )}
        {integrity && integrity.isLegacy && integrity.verified && ev.signed_at && (
          <span
            className="chip bg-muted text-muted-foreground border-border font-medium text-[11px]"
            title="Evaluación firmada con formato previo; contenido auténtico y protegido"
          >
            <CheckCircle className="mr-1 size-3 text-muted-foreground" /> Verificación heredada
          </span>
        )}
        {integrity && !integrity.verified && (
          <span className="chip bg-destructive/15 text-destructive border-destructive/30 font-bold text-[11px]">
            <AlertTriangle className="mr-1 size-3" /> Integridad alterada
          </span>
        )}
        {!ev.is_locked && onEdit && (
          <button className="btn-outline btn-sm ml-auto" onClick={onEdit}>
            Editar borrador
          </button>
        )}
      </div>
      {integrity && !integrity.verified && (
        <div className="rounded-xl border border-destructive/60 bg-destructive/10 p-2.5 text-xs text-destructive font-bold flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Aviso de integridad: El contenido no coincide con el hash original firmado con SHA-256.
          </span>
        </div>
      )}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {fields
          .filter((f) => d[f.k] !== undefined && d[f.k] !== "")
          .map((f) => (
            <div key={f.k}>
              <dt className="label">{f.label}</dt>
              <dd className="whitespace-pre-wrap">{String(d[f.k])}</dd>
            </div>
          ))}
        <div>
          <dt className="label">Riesgo de caída (Downton)</dt>
          <dd>
            {downtonScore(d["downton"])} / 5{" "}
            {downtonScore(d["downton"]) >= 3 ? "· Alto riesgo" : "· Bajo riesgo"}
          </dd>
        </div>
      </dl>
      {ev.patient_signature && (
        <div className="mt-4 border-t border-border pt-3">
          <div className="label mb-2">Firma Digital</div>
          <div className="bg-white rounded-xl inline-block p-2 border border-border/50">
            <img src={ev.patient_signature} alt="Firma" className="max-h-20 object-contain" />
          </div>
        </div>
      )}
      <Corrections targetId={ev.id} locked={ev.is_locked} />
    </div>
  );
}

export function EvaluationForm({
  open,
  onClose,
  patientId,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  patientId: string;
  initial?: Evaluation | undefined;
}) {
  const draftKey = `fg_draft_eval_${patientId}`;
  const [hasDraftNotice, setHasDraftNotice] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [signing, setSigning] = useState(false);
  const [type, setType] = useState<Evaluation["type"]>(initial?.type ?? "Piso_Pelvico");
  const [date, setDate] = useState(initial?.date ?? todayKey());
  const [data, setData] = useState<any>(initial?.clinical_data ?? { downton: {} });
  const fields = GENERAL;

  // Cargar borrador descifrado asíncronamente con WebCrypto CryptoKey
  useEffect(() => {
    if (initial) {
      setDraftLoaded(true);
      return;
    }
    loadEncryptedDraft<{ type: Evaluation["type"]; date: string; data: Record<string, any> }>(
      draftKey,
    ).then((saved) => {
      if (saved) {
        if (saved.type) setType(saved.type);
        if (saved.date) setDate(saved.date);
        if (saved.data) setData(saved.data);
        setHasDraftNotice(true);
      }
      setDraftLoaded(true);
    });
  }, [patientId, initial, draftKey]);

  // Auto-guardado cifrado en segundo plano (AES-GCM con CryptoKey no exportable y caducidad 24 horas)
  useEffect(() => {
    if (!initial && draftLoaded) {
      const hasValues = Object.keys(data).some(
        (k) => k !== "downton" && data[k] !== "" && data[k] !== undefined,
      );
      if (hasValues) {
        saveEncryptedDraft(draftKey, { type, date, data });
      }
    }
  }, [data, type, date, initial, draftKey, draftLoaded]);

  const clearDraft = () => {
    removeEncryptedDraft(draftKey);
    setData({ downton: {} });
    setHasDraftNotice(false);
    toast.info("Borrador descartado");
  };

  const save = async (sign: boolean, signatureData?: string) => {
    if (sign && !signatureData) {
      setShowSignaturePad(true);
      return;
    }
    try {
      // Snapshot de los antecedentes clínicos al momento de la firma
      const antecedentes_snapshot = {
        ant_personales: data.ant_personales,
        ant_personales_ninguno: data.ant_personales_ninguno,
        ant_quirurgicos: data.ant_quirurgicos,
        ant_quirurgicos_ninguno: data.ant_quirurgicos_ninguno,
        ant_alergicos: data.ant_alergicos,
        ant_alergicos_ninguno: data.ant_alergicos_ninguno,
        ant_farmacologicos: data.ant_farmacologicos,
        ant_farmacologicos_ninguno: data.ant_farmacologicos_ninguno,
        peso: data.peso,
        talla: data.talla,
        imc: data.imc,
        obs_aplica: data.obs_aplica,
        obs_embarazo_actual: data.obs_embarazo_actual,
        obs_partos: data.obs_partos,
        obs_cesareas: data.obs_cesareas,
        obs_abortos: data.obs_abortos,
        obs_gestaciones: data.obs_gestaciones,
        obs_forceps: data.obs_forceps,
        obs_forceps_detalle: data.obs_forceps_detalle,
        obs_episiotomia: data.obs_episiotomia,
        obs_episiotomia_detalle: data.obs_episiotomia_detalle,
        obs_menarca: data.obs_menarca,
        obs_ciclo_dias: data.obs_ciclo_dias,
        obs_fum: data.obs_fum,
        obs_fum_no_aplica: data.obs_fum_no_aplica,
        obs_anticonceptivos: data.obs_anticonceptivos,
        obs_anticonceptivo_otro: data.obs_anticonceptivo_otro,
        obs_observaciones: data.obs_observaciones,
        inf_aplica: data.inf_aplica,
        inf_tipo_parto: data.inf_tipo_parto,
        inf_a_termino: data.inf_a_termino,
        inf_peso_nacer: data.inf_peso_nacer,
        inf_talla_nacer: data.inf_talla_nacer,
        inf_complicaciones: data.inf_complicaciones,
        inf_enuresis: data.inf_enuresis,
        inf_infecciones: data.inf_infecciones,
        inf_cirugias: data.inf_cirugias,
        inf_control_esfinteres: data.inf_control_esfinteres,
        inf_observaciones: data.inf_observaciones,
        ant_obstetricos: data.ant_obstetricos,
        ant_infantiles: data.ant_infantiles,
        snapshot_at: new Date().toISOString(),
      };

      const finalClinicalData = {
        ...data,
        ...(sign ? { antecedentes_snapshot } : {}),
        downton_score: type === "Fisioterapia_General" ? downtonScore(data["downton"]) : undefined,
      };

      const evalId =
        initial?.id ||
        (window.crypto?.randomUUID ? window.crypto.randomUUID() : `eval_${Date.now()}`);
      const signedAt = sign ? initial?.signed_at || new Date().toISOString() : null;
      const currentUser = getAuthUser();
      const signedBy = sign ? currentUser?.name || "Ft. Camila Suárez" : undefined;

      let integrityHash: string | undefined = undefined;
      if (sign) {
        integrityHash = await computeIntegrityHash({
          id: evalId,
          patient_id: patientId,
          date,
          type,
          clinical_data: finalClinicalData,
          signed_at: signedAt,
          signed_by: signedBy,
        });
      }

      await saveRow<Evaluation>("evaluations", {
        id: evalId,
        patient_id: patientId,
        date,
        type,
        clinical_data: finalClinicalData,
        signed_at: signedAt,
        is_locked: sign,
        patient_signature: signatureData ?? initial?.patient_signature ?? null,
        ...(sign && integrityHash ? { integrity_hash: integrityHash, signed_by: signedBy } : {}),
      } as any);

      // Eliminar borrador cifrado al firmar
      removeEncryptedDraft(draftKey);
      toast.success(sign ? "Evaluación firmada y bloqueada" : "Borrador guardado");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${initial ? "Editar evaluación" : "Nueva evaluación"} · ${type === "Piso_Pelvico" ? "Piso Pélvico" : "Fisioterapia General"}`}
      size={type === "Piso_Pelvico" ? "xl" : "lg"}
      preventBackdropClose={true}
    >
      {showSignaturePad ? (
        <div className="py-4 flex flex-col items-center">
          <h3 className="font-bold mb-2">Firma del Paciente / Profesional</h3>
          <p className="text-sm text-muted-foreground mb-4 text-center">
            Por favor dibuje su firma a continuación. Al confirmar, la evaluación quedará firmada y
            bloqueada.
          </p>
          <SignaturePad
            onSave={(sig) => save(true, sig)}
            onCancel={() => setShowSignaturePad(false)}
          />
        </div>
      ) : (
        <>
          {hasDraftNotice && (
            <div className="mb-3 rounded-xl border border-primary/30 bg-primary-soft/60 p-2.5 text-xs text-foreground flex flex-wrap items-center justify-between gap-2 shadow-xs">
              <span>
                💡 <b>Borrador recuperado:</b> Se restauraron los datos que estabas ingresando
                previamente.
              </span>
              <button
                type="button"
                onClick={clearDraft}
                className="text-destructive font-bold underline hover:opacity-80 text-[11px] cursor-pointer"
              >
                Descartar borrador y empezar de cero
              </button>
            </div>
          )}

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-muted-foreground">Tipo de evaluación:</label>
              <select
                className="input h-8 text-xs font-bold py-1 px-2 border-border/80 w-auto"
                value={type}
                onChange={(e) => setType(e.target.value as Evaluation["type"])}
              >
                <option value="Piso_Pelvico">Piso Pélvico (Protocolo Especializado)</option>
                <option value="Fisioterapia_General">Fisioterapia General</option>
              </select>
            </div>
          </div>

          {type === "Piso_Pelvico" ? (
            <PelvicEvaluationForm
              patientId={patientId}
              data={data}
              setData={setData}
              date={date}
              setDate={setDate}
              onSave={save}
              onCancel={onClose}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Fecha</label>
                <input
                  type="date"
                  className="input"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              {fields.map((f) => (
                <div key={f.k} className={f.kind === "area" ? "sm:col-span-2" : ""}>
                  <label className="label">
                    {f.label}
                    {f.kind === "eva" ? `: ${data[f.k] ?? 0}` : ""}
                  </label>
                  {f.k === "diagnostico_medico" ? (
                    <Cie10Combobox
                      value={data[f.k] ?? ""}
                      onChange={(val) => setData({ ...data, [f.k]: val })}
                      placeholder="Buscar código CIE-10 (ej. M54.5, Lumbago...)"
                      context="general"
                    />
                  ) : f.kind === "area" ? (
                    <textarea
                      className="input"
                      value={data[f.k] ?? ""}
                      onChange={(e) => setData({ ...data, [f.k]: e.target.value })}
                    />
                  ) : f.kind === "eva" ? (
                    <input
                      type="range"
                      min={0}
                      max={10}
                      className="w-full accent-primary"
                      value={data[f.k] ?? 0}
                      onChange={(e) => setData({ ...data, [f.k]: Number(e.target.value) })}
                    />
                  ) : (
                    <input
                      className="input"
                      value={data[f.k] ?? ""}
                      onChange={(e) => setData({ ...data, [f.k]: e.target.value })}
                    />
                  )}
                </div>
              ))}
              <div className="sm:col-span-2 rounded-xl bg-muted p-3">
                <div className="label">
                  Escala de riesgo de caídas Downton · Puntaje: {downtonScore(data["downton"])} / 5
                </div>
                <div className="grid gap-1 sm:grid-cols-2">
                  {DOWNTON.map((d) => (
                    <label key={d.k} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="accent-primary"
                        checked={!!data["downton"]?.[d.k]}
                        onChange={(e) =>
                          setData({
                            ...data,
                            downton: { ...data["downton"], [d.k]: e.target.checked },
                          })
                        }
                      />{" "}
                      {d.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="sm:col-span-2 flex justify-end flex-wrap items-center gap-2 pt-3 border-t border-border/70">
                <button className="btn-outline" onClick={() => save(false)}>
                  Guardar borrador
                </button>
                {!signing ? (
                  <button className="btn-primary" onClick={() => setSigning(true)}>
                    <Lock className="size-4" /> Guardar y Firmar
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-300">
                      Una vez firmada no se puede editar; podrás agregar correcciones.
                    </span>
                    <button className="btn-ghost btn-sm text-xs" onClick={() => setSigning(false)}>
                      No
                    </button>
                    <button
                      className="btn-primary btn-sm text-xs font-bold"
                      onClick={() => {
                        setSigning(false);
                        save(true);
                      }}
                    >
                      <Lock className="size-3" /> Sí, Firmar
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export function EncounterView({
  en,
  onEdit,
}: {
  en: Encounter;
  onEdit?: (() => void) | undefined;
}) {
  const [integrity, setIntegrity] = useState<{ verified: boolean; isLegacy: boolean } | null>(null);

  useEffect(() => {
    let mounted = true;
    verifyEncounterIntegrity(en).then((res) => {
      if (mounted) setIntegrity(res);
    });
    return () => {
      mounted = false;
    };
  }, [en]);

  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold">Evolución</h3>
        <span className="text-sm text-muted-foreground">{fDate(en.date)}</span>
        <span className="chip bg-muted border-border">EVA {en.eva_pain_score}/10</span>
        <SignedBadge signed={en.signed_at} />
        {integrity && !integrity.isLegacy && integrity.verified && (
          <span className="chip bg-success/15 text-success border-success/30 font-semibold text-[11px]">
            <CheckCircle className="mr-1 size-3" /> Integridad verificada (sin cambios detectados)
          </span>
        )}
        {integrity && integrity.isLegacy && integrity.verified && en.signed_at && (
          <span
            className="chip bg-muted text-muted-foreground border-border font-medium text-[11px]"
            title="Evolución firmada con formato previo; contenido auténtico y protegido"
          >
            <CheckCircle className="mr-1 size-3 text-muted-foreground" /> Verificación heredada
          </span>
        )}
        {integrity && !integrity.verified && (
          <span className="chip bg-destructive/15 text-destructive border-destructive/30 font-bold text-[11px]">
            <AlertTriangle className="mr-1 size-3" /> Integridad alterada
          </span>
        )}
        {!en.is_locked && onEdit && (
          <button className="btn-outline btn-sm ml-auto" onClick={onEdit}>
            Editar borrador
          </button>
        )}
      </div>
      {integrity && !integrity.verified && (
        <div className="rounded-xl border border-destructive/60 bg-destructive/10 p-2.5 text-xs text-destructive font-bold flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Aviso de integridad: El contenido de esta evolución no coincide con el hash original
            firmado con SHA-256.
          </span>
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {en.quick_observations.map((o) => (
          <span key={o} className="chip bg-primary-soft text-accent-foreground border-transparent">
            {o}
          </span>
        ))}
      </div>
      <p className="whitespace-pre-wrap text-sm">{en.free_note}</p>
      <Corrections targetId={en.id} locked={en.is_locked} />
    </div>
  );
}

export function EncounterForm({
  open,
  onClose,
  patientId,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  patientId: string;
  initial?: Encounter | undefined;
}) {
  const draftKey = `fg_draft_enc_${patientId}`;
  const [draftLoaded, setDraftLoaded] = useState(false);
  const appts = (useRows<Appointment>("appointments", "patient_id", patientId) ?? []).sort((a, b) =>
    b.start_time.localeCompare(a.start_time),
  );
  const [apptId, setApptId] = useState(initial?.appointment_id ?? "");
  const [date, setDate] = useState(initial?.date ?? todayKey());
  const [eva, setEva] = useState(initial?.eva_pain_score ?? 0);
  const [obs, setObs] = useState<string[]>(initial?.quick_observations ?? []);
  const [note, setNote] = useState(initial?.free_note ?? "");

  useEffect(() => {
    if (initial) {
      setDraftLoaded(true);
      return;
    }
    loadEncryptedDraft<{ apptId: string; date: string; eva: number; obs: string[]; note: string }>(
      draftKey,
    ).then((saved) => {
      if (saved) {
        if (saved.apptId) setApptId(saved.apptId);
        if (saved.date) setDate(saved.date);
        if (typeof saved.eva === "number") setEva(saved.eva);
        if (saved.obs) setObs(saved.obs);
        if (saved.note) setNote(saved.note);
      }
      setDraftLoaded(true);
    });
  }, [patientId, initial, draftKey]);

  // Auto-guardado cifrado
  useEffect(() => {
    if (!initial && draftLoaded && (note || obs.length > 0 || apptId)) {
      saveEncryptedDraft(draftKey, { apptId, date, eva, obs, note });
    }
  }, [apptId, date, eva, obs, note, initial, draftKey, draftLoaded]);

  const save = async (sign: boolean) => {
    try {
      const encId =
        initial?.id ||
        (window.crypto?.randomUUID ? window.crypto.randomUUID() : `enc_${Date.now()}`);
      const signedAt = sign ? initial?.signed_at || new Date().toISOString() : null;
      const currentUser = getAuthUser();
      const signedBy = sign ? currentUser?.name || "Ft. Camila Suárez" : undefined;

      let integrityHash: string | undefined = undefined;
      if (sign) {
        integrityHash = await computeEncounterIntegrityHash({
          id: encId,
          patient_id: patientId,
          appointment_id: apptId,
          date,
          eva_pain_score: eva,
          quick_observations: obs,
          free_note: note,
          signed_at: signedAt,
        });
      }

      await saveRow<Encounter>("encounters", {
        id: encId,
        patient_id: patientId,
        appointment_id: apptId,
        date,
        eva_pain_score: eva,
        quick_observations: obs,
        free_note: note,
        signed_at: signedAt,
        is_locked: sign,
        ...(sign && integrityHash ? { integrity_hash: integrityHash, signed_by: signedBy } : {}),
      } as any);
      removeEncryptedDraft(draftKey);
      toast.success(sign ? "Evolución firmada y bloqueada" : "Borrador guardado");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Editar evolución" : "Nueva evolución"}
      preventBackdropClose={true}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Cita asociada</label>
          <select className="input" value={apptId} onChange={(e) => setApptId(e.target.value)}>
            <option value="">Sin cita</option>
            {appts.map((a) => (
              <option key={a.id} value={a.id}>
                {fDateTime(a.start_time)} · {a.status}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Fecha</label>
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Dolor EVA: {eva}/10</label>
          <input
            type="range"
            min={0}
            max={10}
            value={eva}
            className="w-full accent-primary"
            onChange={(e) => setEva(Number(e.target.value))}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Observaciones rápidas</label>
          <div className="flex flex-wrap gap-2">
            {QUICK_OBS.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setObs(obs.includes(o) ? obs.filter((x) => x !== o) : [...obs, o])}
                className={`chip cursor-pointer ${obs.includes(o) ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border"}`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="label">Nota de evolución</label>
          <textarea
            className="input min-h-32"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2 flex justify-end gap-2">
          <button className="btn-outline" onClick={() => save(false)}>
            Guardar borrador
          </button>
          <button
            className="btn-primary"
            onClick={() =>
              confirm("Al firmar, la evolución no se podrá modificar. ¿Continuar?") && save(true)
            }
          >
            <Lock className="size-4" /> Guardar y Firmar
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── ClinicalTimeline ────────────────────────────────────────────────────────────────

export interface ClinicalTimelineItem {
  id: string;
  kind: "eval" | "enc";
  date: string;
  is_locked: boolean;
  label: string;
  patientName?: string;
  patientId?: string;
  /** The full record */
  ev?: Evaluation;
  en?: Encounter;
}

/**
 * Renders a collapsible list of clinical records (evaluations + encounters).
 * - All rows collapsed by default.
 * - Click to expand the full view.
 * - Draft records show an "Editar borrador" button if callbacks are provided.
 */
export function ClinicalTimeline({
  items,
  onEditEval,
  onEditEnc,
}: {
  items: ClinicalTimelineItem[];
  onEditEval?: (ev: Evaluation) => void;
  onEditEnc?: (en: Encounter) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  if (!items.length) {
    return <div className="card text-sm text-muted-foreground">Sin registros clínicos aún.</div>;
  }

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const allOpen = items.length > 0 && items.every((i) => expanded[i.id]);
  const toggleAll = () => {
    if (allOpen) {
      setExpanded({});
    } else {
      const all: Record<string, boolean> = {};
      items.forEach((i) => {
        all[i.id] = true;
      });
      setExpanded(all);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
        <span>
          {items.length} {items.length === 1 ? "registro clínico" : "registros clínicos"}
        </span>
        <button
          type="button"
          onClick={toggleAll}
          className="hover:text-foreground font-semibold underline underline-offset-2 transition-colors cursor-pointer"
        >
          {allOpen ? "Colapsar todos" : "Expandir todos"}
        </button>
      </div>

      <div className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card shadow-soft overflow-hidden">
        {items.map((item) => {
          const open = !!expanded[item.id];
          const isDraft = !item.is_locked;
          return (
            <div key={item.id} className="transition-colors">
              {/* Row header — always visible */}
              <div
                onClick={() => toggle(item.id)}
                className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-accent/40 cursor-pointer select-none transition-colors text-left"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggle(item.id);
                  }
                }}
              >
                {item.kind === "eval" ? (
                  <FileText className="size-4 shrink-0 text-primary" />
                ) : (
                  <ClipboardList className="size-4 shrink-0 text-virtual" />
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.patientName && item.patientId ? (
                      <Link
                        to="/pacientes/$id"
                        params={{ id: item.patientId }}
                        onClick={(e) => e.stopPropagation()}
                        className="font-bold text-sm text-primary hover:underline"
                      >
                        {item.patientName}
                      </Link>
                    ) : item.patientName ? (
                      <span className="font-bold text-sm text-foreground">{item.patientName}</span>
                    ) : null}
                    {item.patientName && <span className="text-muted-foreground text-xs">•</span>}
                    <span className="font-semibold text-sm text-foreground">{item.label}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">{fDate(item.date)}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isDraft ? (
                    <>
                      <span className="chip chip-Pendiente text-xs">Borrador</span>
                      {((item.kind === "eval" && onEditEval) ||
                        (item.kind === "enc" && onEditEnc)) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (item.kind === "eval" && item.ev && onEditEval) onEditEval(item.ev);
                            if (item.kind === "enc" && item.en && onEditEnc) onEditEnc(item.en);
                          }}
                          className="btn-outline btn-sm py-1 px-2.5 text-xs font-semibold flex items-center gap-1.5 shadow-xs hover:border-primary"
                        >
                          <PenLine className="size-3" /> Editar
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="chip bg-success/10 text-success border-success/30 text-xs flex items-center gap-1">
                      <Lock className="size-2.5" /> Firmado
                    </span>
                  )}
                  <div className="p-1 rounded-lg text-muted-foreground">
                    <ChevronDown
                      className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                    />
                  </div>
                </div>
              </div>

              {/* Expanded content */}
              {open && (
                <div className="border-t border-border px-4 pb-4 pt-3 bg-muted/20">
                  {item.kind === "eval" && item.ev && (
                    <EvaluationView
                      ev={item.ev}
                      onEdit={
                        !item.is_locked && onEditEval ? () => onEditEval(item.ev!) : undefined
                      }
                    />
                  )}
                  {item.kind === "enc" && item.en && (
                    <EncounterView
                      en={item.en}
                      onEdit={!item.is_locked && onEditEnc ? () => onEditEnc(item.en!) : undefined}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
