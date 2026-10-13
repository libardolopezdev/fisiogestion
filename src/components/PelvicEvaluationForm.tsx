import { useState, useMemo, useEffect } from "react";
import { Lock, Save, ArrowLeft, ArrowRight, User, Stethoscope, Droplet, Activity, AlertTriangle, Eye, Award } from "lucide-react";
import { useRow } from "@/lib/db";
import type { Patient } from "@/lib/types";
import { Cie10Combobox } from "./Cie10Combobox";
import { todayKey } from "@/lib/format";

interface PelvicFormProps {
  patientId: string;
  data: any;
  setData: React.Dispatch<React.SetStateAction<any>>;
  date: string;
  setDate: (d: string) => void;
  onSave: (sign: boolean) => Promise<void>;
  onCancel: () => void;
}

const TABS = [
  { id: "id", label: "1. Identificación", icon: User },
  { id: "antecedentes", label: "2. Antecedentes", icon: Stethoscope },
  { id: "urologia", label: "3. Urología", icon: Droplet },
  { id: "coloproctologia", label: "4. Coloproctología", icon: Activity },
  { id: "riesgo_dolor", label: "5. Riesgo y Dolor", icon: AlertTriangle },
  { id: "fisico", label: "6. Examen Físico", icon: Activity },
  { id: "perineal", label: "7. Piso Pélvico", icon: Eye },
  { id: "plan", label: "8. Calidad y Plan", icon: Award },
] as const;

export function PelvicEvaluationForm({
  patientId,
  data,
  setData,
  date,
  setDate,
  onSave,
  onCancel,
}: PelvicFormProps) {
  const patient = useRow<Patient>("patients", patientId);
  const [activeTab, setActiveTab] = useState<typeof TABS[number]["id"]>("id");
  const [signing, setSigning] = useState(false);

  // Por defecto, fecha de hoy si no está definida
  useEffect(() => {
    if (!date) setDate(todayKey());
  }, [date, setDate]);

  // Helper setter
  const setField = (field: string, value: any) => {
    setData((prev: any) => ({ ...prev, [field]: value }));
  };

  // Pre-fill from patient if not set
  useEffect(() => {
    if (patient) {
      setData((prev: any) => {
        const next = { ...prev };
        if (!next.edad && patient.dob) {
          const birth = new Date(patient.dob);
          const ageDifMs = Date.now() - birth.getTime();
          const ageDate = new Date(ageDifMs);
          next.edad = Math.abs(ageDate.getUTCFullYear() - 1970);
        }
        if (!next.ocupacion && patient.occupation) next.ocupacion = patient.occupation;
        if (!next.estado_civil && patient.marital_status) next.estado_civil = patient.marital_status;
        return next;
      });
    }
  }, [patient, setData]);

  // Antropometría: soporte para coma o punto decimal
  const parseDecimal = (val: any): number | null => {
    if (val === undefined || val === null || val === "") return null;
    const clean = String(val).replace(",", ".").trim();
    const num = parseFloat(clean);
    return isNaN(num) ? null : num;
  };

  const pesoNum = parseDecimal(data.peso);
  const tallaNum = parseDecimal(data.talla);
  const pesoWarning = pesoNum !== null && (pesoNum < 20 || pesoNum > 300);
  const tallaWarning = tallaNum !== null && (tallaNum < 0.5 || tallaNum > 2.5);

  // Calculated IMC con 1 decimal
  const imc = useMemo(() => {
    if (!pesoNum || !tallaNum || tallaNum <= 0) return null;
    const val = (pesoNum / (tallaNum * tallaNum)).toFixed(1);
    let cat = "Normal";
    const num = parseFloat(val);
    if (num < 18.5) cat = "Bajo peso";
    else if (num >= 25 && num < 30) cat = "Sobrepeso";
    else if (num >= 30) cat = "Obesidad";
    return { val, cat };
  }, [pesoNum, tallaNum]);

  // Sexo y edad del paciente
  const patientAge = useMemo(() => {
    if (data.edad) return Number(data.edad);
    if (!patient?.dob) return 0;
    const birth = new Date(patient.dob);
    const ageDifMs = Date.now() - birth.getTime();
    const ageDate = new Date(ageDifMs);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
  }, [data.edad, patient?.dob]);

  const isFemale = useMemo(() => {
    if (!patient?.gender) return false;
    const g = patient.gender.trim().toLowerCase();
    return g.startsWith("f") || g === "femenino" || g === "mujer";
  }, [patient?.gender]);

  const isMale = useMemo(() => {
    if (!patient?.gender) return false;
    const g = patient.gender.trim().toLowerCase();
    return g.startsWith("m") || g === "masculino" || g === "hombre";
  }, [patient?.gender]);

  // Obstétricos por defecto: visible y activada si es mujer y > 10 años
  const qualifiesObstetricsByDefault = isFemale && patientAge > 10;
  const isObstetricsActive = data.obs_aplica !== undefined ? !!data.obs_aplica : qualifiesObstetricsByDefault;

  // Gestaciones (G) calculado y de solo lectura: partos + cesáreas + abortos + (1 si hay embarazo actual)
  const partosCount = Math.max(0, parseInt(String(data.obs_partos ?? 0), 10) || 0);
  const cesareasCount = Math.max(0, parseInt(String(data.obs_cesareas ?? 0), 10) || 0);
  const abortosCount = Math.max(0, parseInt(String(data.obs_abortos ?? 0), 10) || 0);
  const embActualCount = data.obs_embarazo_actual ? 1 : 0;
  const gestacionesTotal = partosCount + cesareasCount + abortosCount + embActualCount;

  const currentTabIndex = TABS.findIndex((t) => t.id === activeTab);

  return (
    <div className="space-y-5">
      {/* Patient Header Banner */}
      {patient && (
        <div className="rounded-xl border border-primary/20 bg-primary-soft/40 p-3.5 text-xs text-foreground flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div>
            <span className="font-extrabold text-primary text-sm uppercase">
              {patient.first_name} {patient.last_name}
            </span>
            <div className="text-muted-foreground mt-0.5">
              <span><b>ID:</b> {patient.document_type} {patient.document_number}</span> · 
              <span className="ml-1"><b>ARL/EPS:</b> {patient.insurance || "N/A"}</span> · 
              <span className="ml-1"><b>Correo:</b> {patient.email || "N/A"}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="font-semibold text-muted-foreground">Fecha Evaluación:</label>
            <input
              type="date"
              className="input h-8 text-xs bg-card py-1 px-2 border-border/80"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/70 scrollbar-none">
        {TABS.map((t) => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <t.icon className="size-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Identificación y Remisión */}
      {activeTab === "id" && (
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <Cie10Combobox
              label="Código DX Principal"
              placeholder="Ej. N39.3 o escribe diagnóstico..."
              value={data.dx_principal ?? ""}
              onChange={(val) => setField("dx_principal", val)}
              context="pelvico"
            />
          </div>
          <div>
            <Cie10Combobox
              label="Código DX Secundario"
              placeholder="Ej. R32, N81.1 o escribe diagnóstico..."
              value={data.dx_secundario ?? ""}
              onChange={(val) => setField("dx_secundario", val)}
              context="pelvico"
            />
          </div>
          <div>
            <label className="label">Edad (años)</label>
            <input
              type="number"
              className="input"
              placeholder="Edad"
              value={data.edad ?? ""}
              onChange={(e) => setField("edad", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Ocupación</label>
            <input
              className="input"
              placeholder="Ocupación o actividad"
              value={data.ocupacion ?? ""}
              onChange={(e) => setField("ocupacion", e.target.value)}
            />
          </div>
          <div>
            <label className="label">Estado civil</label>
            <select
              className="input"
              value={data.estado_civil ?? ""}
              onChange={(e) => setField("estado_civil", e.target.value)}
            >
              <option value="">Seleccione...</option>
              <option value="Soltero(a)">Soltero(a)</option>
              <option value="Casado(a)">Casado(a)</option>
              <option value="Union libre">Unión libre</option>
              <option value="Divorciado(a)">Divorciado(a)</option>
              <option value="Viudo(a)">Viudo(a)</option>
              <option value="No aplica">No aplica</option>
            </select>
          </div>
          <div>
            <label className="label">Especialidad remitente</label>
            <select
              className="input"
              value={data.especialidad_remitente ?? "No Aplica"}
              onChange={(e) => setField("especialidad_remitente", e.target.value)}
            >
              <option value="No Aplica">No Aplica</option>
              <option value="Urólogo">Urólogo</option>
              <option value="Ginecólogo">Ginecólogo</option>
              <option value="Coloproctólogo">Coloproctólogo</option>
              <option value="Médico General">Médico General</option>
              <option value="Nefrólogo">Nefrólogo</option>
              <option value="Otro">Otro</option>
            </select>
          </div>
          {data.especialidad_remitente === "Otro" && (
            <div className="sm:col-span-2">
              <label className="label">Especificar otra especialidad</label>
              <input
                className="input"
                placeholder="Nombre de la especialidad..."
                value={data.especialidad_remitente_otro ?? ""}
                onChange={(e) => setField("especialidad_remitente_otro", e.target.value)}
              />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="label">Motivo de consulta</label>
            <textarea
              className="input min-h-20"
              placeholder="Describa el motivo por el cual acude el/la paciente..."
              value={data.motivo ?? ""}
              onChange={(e) => setField("motivo", e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Tab 2: Antecedentes */}
      {activeTab === "antecedentes" && (
        <div className="space-y-5">
          {/* 1. Personales, Quirúrgicos, Alérgicos y Farmacológicos */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Antecedentes Personales</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={!!data.ant_personales_ninguno}
                    onChange={(e) => setField("ant_personales_ninguno", e.target.checked)}
                  />
                  Ninguno conocido
                </label>
              </div>
              <textarea
                disabled={!!data.ant_personales_ninguno}
                className="input min-h-16 disabled:opacity-50 disabled:bg-muted text-xs"
                placeholder={data.ant_personales_ninguno ? "Sin antecedentes personales conocidos" : "Patologías previas, crónicas, etc."}
                value={data.ant_personales_ninguno ? "" : (data.ant_personales ?? "")}
                onChange={(e) => setField("ant_personales", e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Antecedentes Quirúrgicos</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={!!data.ant_quirurgicos_ninguno}
                    onChange={(e) => setField("ant_quirurgicos_ninguno", e.target.checked)}
                  />
                  Ninguno conocido
                </label>
              </div>
              <textarea
                disabled={!!data.ant_quirurgicos_ninguno}
                className="input min-h-16 disabled:opacity-50 disabled:bg-muted text-xs"
                placeholder={data.ant_quirurgicos_ninguno ? "Sin antecedentes quirúrgicos conocidos" : "Cirugías ginecológicas, abdominales, etc."}
                value={data.ant_quirurgicos_ninguno ? "" : (data.ant_quirurgicos ?? "")}
                onChange={(e) => setField("ant_quirurgicos", e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Antecedentes Alérgicos</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={!!data.ant_alergicos_ninguno}
                    onChange={(e) => setField("ant_alergicos_ninguno", e.target.checked)}
                  />
                  Ninguno conocido
                </label>
              </div>
              <textarea
                disabled={!!data.ant_alergicos_ninguno}
                className="input min-h-16 disabled:opacity-50 disabled:bg-muted text-xs"
                placeholder={data.ant_alergicos_ninguno ? "Sin antecedentes alérgicos conocidos" : "Medicamentos, látex, alimentos, etc."}
                value={data.ant_alergicos_ninguno ? "" : (data.ant_alergicos ?? "")}
                onChange={(e) => setField("ant_alergicos", e.target.value)}
              />
              {!data.ant_alergicos_ninguno && (
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  <span className="text-[10px] text-muted-foreground font-semibold">Opciones rápidas:</span>
                  {["Látex", "Medicamentos", "Alimentos", "Otro"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        const cur = (data.ant_alergicos ?? "").trim();
                        if (cur.includes(opt)) return;
                        const next = cur ? `${cur}, ${opt}` : opt;
                        setField("ant_alergicos", next);
                      }}
                      className="chip text-[10px] bg-muted hover:bg-primary-soft hover:text-primary cursor-pointer border-border transition-colors py-0.5 px-2"
                    >
                      + {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Antecedentes Farmacológicos</label>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary size-3.5"
                    checked={!!data.ant_farmacologicos_ninguno}
                    onChange={(e) => setField("ant_farmacologicos_ninguno", e.target.checked)}
                  />
                  Ninguno conocido
                </label>
              </div>
              <textarea
                disabled={!!data.ant_farmacologicos_ninguno}
                className="input min-h-16 disabled:opacity-50 disabled:bg-muted text-xs"
                placeholder={data.ant_farmacologicos_ninguno ? "Sin antecedentes farmacológicos conocidos" : "Medicamentos actuales y dosis"}
                value={data.ant_farmacologicos_ninguno ? "" : (data.ant_farmacologicos ?? "")}
                onChange={(e) => setField("ant_farmacologicos", e.target.value)}
              />
            </div>
          </div>

          {/* 3. Antropometría: acepta coma o punto decimal y advierte fuera de rango */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">Antropometría</h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Peso (Kg)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  className={`input ${pesoWarning ? "border-amber-400 focus:border-amber-500 bg-amber-50/20" : ""}`}
                  placeholder="Ej. 65 o 65,5"
                  value={data.peso ?? ""}
                  onChange={(e) => setField("peso", e.target.value)}
                />
                {pesoWarning && (
                  <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="size-3 shrink-0" />
                    Advertencia: peso fuera de 20 a 300 kg
                  </p>
                )}
              </div>
              <div>
                <label className="label">Talla (Mts)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  className={`input ${tallaWarning ? "border-amber-400 focus:border-amber-500 bg-amber-50/20" : ""}`}
                  placeholder="Ej. 1.65 o 1,65"
                  value={data.talla ?? ""}
                  onChange={(e) => setField("talla", e.target.value)}
                />
                {tallaWarning && (
                  <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="size-3 shrink-0" />
                    Advertencia: talla fuera de 0,5 a 2,5 m
                  </p>
                )}
              </div>
              <div>
                <label className="label">IMC Calculado</label>
                <div className="h-10 rounded-xl border border-input bg-muted/60 px-3 flex items-center justify-between text-xs font-bold text-foreground">
                  <span>{imc ? `${imc.val} kg/m²` : "—"}</span>
                  {imc && (
                    <span className="chip text-[10px] bg-primary-soft text-primary border-primary/30">
                      {imc.cat}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Antecedentes Obstétricos (Plegable con casilla Aplica) */}
          {isMale && !isObstetricsActive ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 p-3.5 flex items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Antecedentes Obstétricos:</span> Ocultos por defecto en pacientes masculinos.
              </div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-primary cursor-pointer hover:underline">
                <input
                  type="checkbox"
                  checked={isObstetricsActive}
                  onChange={(e) => setField("obs_aplica", e.target.checked)}
                  className="accent-primary size-3.5"
                />
                Aplica (Activar manualmente)
              </label>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card p-4 transition-all">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5 mb-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-primary">Antecedentes Obstétricos</h4>
                  {isMale && (
                    <span className="chip text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/30">Activado manual</span>
                  )}
                </div>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-foreground">
                  <input
                    type="checkbox"
                    checked={isObstetricsActive}
                    onChange={(e) => setField("obs_aplica", e.target.checked)}
                    className="accent-primary size-3.5"
                  />
                  Aplica
                </label>
              </div>

              {isObstetricsActive ? (
                <div className="space-y-3.5">
                  {/* Preservación de texto libre anterior */}
                  {data.ant_obstetricos && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-xs">
                      <span className="font-bold text-amber-700 dark:text-amber-400">Texto anterior (formato antiguo):</span>
                      <p className="whitespace-pre-wrap mt-0.5 text-muted-foreground">{data.ant_obstetricos}</p>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {/* Gestaciones (solo lectura calculada) */}
                    <div>
                      <label className="label">Gestaciones (G) · Calculado</label>
                      <input
                        type="text"
                        readOnly
                        value={gestacionesTotal}
                        className="input bg-muted/80 font-bold cursor-not-allowed text-primary"
                      />
                      <span className="text-[10px] text-muted-foreground">P ({partosCount}) + C ({cesareasCount}) + A ({abortosCount}) + Emb ({embActualCount})</span>
                    </div>

                    {/* Embarazo actual */}
                    <div className="flex items-center">
                      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer mt-4">
                        <input
                          type="checkbox"
                          className="accent-primary size-4"
                          checked={!!data.obs_embarazo_actual}
                          onChange={(e) => setField("obs_embarazo_actual", e.target.checked)}
                        />
                        Embarazo actual (+1 G)
                      </label>
                    </div>

                    {/* Partos vaginales */}
                    <div>
                      <label className="label">Partos vaginales (P)</label>
                      <input
                        type="number"
                        min={0}
                        className="input"
                        placeholder="0"
                        value={data.obs_partos ?? ""}
                        onChange={(e) => setField("obs_partos", Math.max(0, parseInt(e.target.value, 10) || 0))}
                      />
                    </div>

                    {/* Cesáreas */}
                    <div>
                      <label className="label">Cesáreas (C)</label>
                      <input
                        type="number"
                        min={0}
                        className="input"
                        placeholder="0"
                        value={data.obs_cesareas ?? ""}
                        onChange={(e) => setField("obs_cesareas", Math.max(0, parseInt(e.target.value, 10) || 0))}
                      />
                    </div>

                    {/* Abortos */}
                    <div>
                      <label className="label">Abortos (A)</label>
                      <input
                        type="number"
                        min={0}
                        className="input"
                        placeholder="0"
                        value={data.obs_abortos ?? ""}
                        onChange={(e) => setField("obs_abortos", Math.max(0, parseInt(e.target.value, 10) || 0))}
                      />
                    </div>

                    {/* Fórceps */}
                    <div>
                      <label className="label">Fórceps</label>
                      <div className="flex items-center gap-4 mt-2">
                        <label className="flex items-center gap-1 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="obs_forceps"
                            checked={data.obs_forceps !== "si"}
                            onChange={() => setField("obs_forceps", "no")}
                            className="accent-primary"
                          />
                          No
                        </label>
                        <label className="flex items-center gap-1 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="obs_forceps"
                            checked={data.obs_forceps === "si"}
                            onChange={() => setField("obs_forceps", "si")}
                            className="accent-primary"
                          />
                          Sí
                        </label>
                      </div>
                      {data.obs_forceps === "si" && (
                        <input
                          type="text"
                          placeholder="Detalle fórceps..."
                          className="input text-xs mt-1.5"
                          value={data.obs_forceps_detalle ?? ""}
                          onChange={(e) => setField("obs_forceps_detalle", e.target.value)}
                        />
                      )}
                    </div>

                    {/* Episiotomía */}
                    <div>
                      <label className="label">Episiotomía</label>
                      <div className="flex items-center gap-4 mt-2">
                        <label className="flex items-center gap-1 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="obs_episiotomia"
                            checked={data.obs_episiotomia !== "si"}
                            onChange={() => setField("obs_episiotomia", "no")}
                            className="accent-primary"
                          />
                          No
                        </label>
                        <label className="flex items-center gap-1 text-xs cursor-pointer">
                          <input
                            type="radio"
                            name="obs_episiotomia"
                            checked={data.obs_episiotomia === "si"}
                            onChange={() => setField("obs_episiotomia", "si")}
                            className="accent-primary"
                          />
                          Sí
                        </label>
                      </div>
                      {data.obs_episiotomia === "si" && (
                        <input
                          type="text"
                          placeholder="Detalle episiotomía..."
                          className="input text-xs mt-1.5"
                          value={data.obs_episiotomia_detalle ?? ""}
                          onChange={(e) => setField("obs_episiotomia_detalle", e.target.value)}
                        />
                      )}
                    </div>

                    {/* Menarca */}
                    <div>
                      <label className="label">Menarca (edad en años)</label>
                      <input
                        type="number"
                        min={5}
                        max={30}
                        placeholder="Ej. 12"
                        className="input"
                        value={data.obs_menarca ?? ""}
                        onChange={(e) => setField("obs_menarca", e.target.value)}
                      />
                    </div>

                    {/* Duración del ciclo */}
                    <div>
                      <label className="label">Duración ciclo (días)</label>
                      <input
                        type="number"
                        min={10}
                        max={90}
                        placeholder="Ej. 28"
                        className="input"
                        value={data.obs_ciclo_dias ?? ""}
                        onChange={(e) => setField("obs_ciclo_dias", e.target.value)}
                      />
                    </div>

                    {/* FUM */}
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="label mb-0">FUM (Fecha última menstruación)</label>
                        <label className="flex items-center gap-1 text-xs text-muted-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!data.obs_fum_no_aplica}
                            onChange={(e) => setField("obs_fum_no_aplica", e.target.checked)}
                            className="accent-primary size-3.5"
                          />
                          No aplica / menopausia
                        </label>
                      </div>
                      <input
                        type="date"
                        disabled={!!data.obs_fum_no_aplica}
                        className="input disabled:opacity-50 disabled:bg-muted text-xs"
                        value={data.obs_fum_no_aplica ? "" : (data.obs_fum ?? "")}
                        onChange={(e) => setField("obs_fum", e.target.value)}
                      />
                    </div>

                    {/* Método anticonceptivo */}
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="label">Método anticonceptivo (selección múltiple)</label>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {[
                          { id: "ninguno", label: "Ninguno" },
                          { id: "pildora", label: "Píldora" },
                          { id: "diu", label: "DIU" },
                          { id: "implante", label: "Implante" },
                          { id: "inyectable", label: "Inyectable" },
                          { id: "preservativo", label: "Preservativo" },
                          { id: "esterilizacion", label: "Esterilización" },
                          { id: "otro", label: "Otro" },
                        ].map((m) => {
                          const list: string[] = Array.isArray(data.obs_anticonceptivos) ? data.obs_anticonceptivos : [];
                          const isSel = list.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                let next: string[];
                                if (m.id === "ninguno") {
                                  next = isSel ? [] : ["ninguno"];
                                } else {
                                  const filtered = list.filter((x) => x !== "ninguno");
                                  next = isSel ? filtered.filter((x) => x !== m.id) : [...filtered, m.id];
                                }
                                setField("obs_anticonceptivos", next);
                              }}
                              className={`chip cursor-pointer text-xs ${
                                isSel
                                  ? "bg-primary text-primary-foreground border-primary font-bold"
                                  : "bg-muted/70 text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                      {Array.isArray(data.obs_anticonceptivos) && data.obs_anticonceptivos.includes("otro") && (
                        <input
                          type="text"
                          placeholder="Especifique otro método anticonceptivo..."
                          className="input mt-2 text-xs"
                          value={data.obs_anticonceptivo_otro ?? ""}
                          onChange={(e) => setField("obs_anticonceptivo_otro", e.target.value)}
                        />
                      )}
                    </div>

                    {/* Observaciones Obstétricas */}
                    <div className="sm:col-span-2 lg:col-span-4">
                      <label className="label">Observaciones obstétricas (opcional)</label>
                      <textarea
                        className="input min-h-16 text-xs"
                        placeholder="Observaciones adicionales sobre gestaciones, partos o antecedentes gineco-obstétricos..."
                        value={data.obs_observaciones ?? ""}
                        onChange={(e) => setField("obs_observaciones", e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  Sección desactivada. Marque la casilla "Aplica" para registrar los antecedentes obstétricos.
                </p>
              )}
            </div>
          )}

          {/* 2. Antecedentes Infantiles (Plegable con casilla Aplica) */}
          <div className="rounded-xl border border-border bg-card p-4 transition-all">
            <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5 mb-3">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-primary">Antecedentes Infantiles</h4>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-foreground">
                <input
                  type="checkbox"
                  checked={!!data.inf_aplica}
                  onChange={(e) => setField("inf_aplica", e.target.checked)}
                  className="accent-primary size-3.5"
                />
                Aplica
              </label>
            </div>

            {data.inf_aplica ? (
              <div className="space-y-3.5">
                {/* Preservación de texto libre anterior */}
                {data.ant_infantiles && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">Texto anterior (formato antiguo):</span>
                    <p className="whitespace-pre-wrap mt-0.5 text-muted-foreground">{data.ant_infantiles}</p>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="label">Tipo de parto</label>
                    <select
                      className="input text-xs"
                      value={data.inf_tipo_parto ?? ""}
                      onChange={(e) => setField("inf_tipo_parto", e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      <option value="vaginal">Vaginal</option>
                      <option value="cesarea">Cesárea</option>
                      <option value="instrumentado">Instrumentado</option>
                    </select>
                  </div>

                  <div>
                    <label className="label">A término</label>
                    <select
                      className="input text-xs"
                      value={data.inf_a_termino ?? ""}
                      onChange={(e) => setField("inf_a_termino", e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      <option value="si">Sí (A término)</option>
                      <option value="no_pretermino">No (Pretérmino)</option>
                      <option value="no_postermino">No (Postérmino)</option>
                    </select>
                  </div>

                  <div>
                    <label className="label">Semanas de gestación</label>
                    <input
                      type="number"
                      min={20}
                      max={45}
                      placeholder="Ej. 38"
                      className="input text-xs"
                      value={data.inf_semanas ?? ""}
                      onChange={(e) => setField("inf_semanas", e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="label">Peso al nacer (kg)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Ej. 3,2"
                      className="input text-xs"
                      value={data.inf_peso_nacer ?? ""}
                      onChange={(e) => setField("inf_peso_nacer", e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="label">Talla al nacer (cm)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Ej. 50"
                      className="input text-xs"
                      value={data.inf_talla_nacer ?? ""}
                      onChange={(e) => setField("inf_talla_nacer", e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="label">Edad control de esfínteres</label>
                    <input
                      type="text"
                      placeholder="Ej. 2 años / 24 meses"
                      className="input text-xs"
                      value={data.inf_control_esfinteres ?? ""}
                      onChange={(e) => setField("inf_control_esfinteres", e.target.value)}
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="label">Complicaciones al nacer</label>
                    <input
                      type="text"
                      placeholder="N/A por defecto o detallar..."
                      className="input text-xs"
                      value={data.inf_complicaciones ?? "N/A"}
                      onChange={(e) => setField("inf_complicaciones", e.target.value)}
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="label mb-1.5">Condiciones infantiles</label>
                    <div className="flex flex-wrap gap-4">
                      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-primary size-4"
                          checked={!!data.inf_enuresis}
                          onChange={(e) => setField("inf_enuresis", e.target.checked)}
                        />
                        Enuresis infantil
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-primary size-4"
                          checked={!!data.inf_infecciones}
                          onChange={(e) => setField("inf_infecciones", e.target.checked)}
                        />
                        Infecciones recurrentes
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          className="accent-primary size-4"
                          checked={!!data.inf_cirugias}
                          onChange={(e) => setField("inf_cirugias", e.target.checked)}
                        />
                        Cirugías congénitas
                      </label>
                    </div>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="label">Observaciones infantiles (opcional)</label>
                    <textarea
                      className="input min-h-16 text-xs"
                      placeholder="Observaciones adicionales sobre antecedentes de la infancia..."
                      value={data.inf_observaciones ?? ""}
                      onChange={(e) => setField("inf_observaciones", e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">
                Sección desactivada. Marque la casilla "Aplica" para registrar los antecedentes infantiles.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Antecedentes Urológicos */}
      {activeTab === "urologia" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label">Infecciones urinarias o vaginal</label>
              <input
                className="input"
                placeholder="Frecuencia o tratamientos..."
                value={data.uro_infecciones ?? ""}
                onChange={(e) => setField("uro_infecciones", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Deseo de orinar</label>
              <input
                className="input"
                placeholder="Normal, ausente, tardío..."
                value={data.uro_deseo ?? ""}
                onChange={(e) => setField("uro_deseo", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Frecuencia diurna miccional</label>
              <input
                className="input"
                placeholder="Ej. 6 a 8 veces/día"
                value={data.uro_frecuencia_diurna ?? ""}
                onChange={(e) => setField("uro_frecuencia_diurna", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Nicturia</label>
              <input
                className="input"
                placeholder="Ej. 1 a 2 veces por noche"
                value={data.uro_nicturia ?? ""}
                onChange={(e) => setField("uro_nicturia", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Sensación Vesical</label>
              <select
                className="input"
                value={data.uro_sensacion_vesical ?? "Normal"}
                onChange={(e) => setField("uro_sensacion_vesical", e.target.value)}
              >
                <option value="Normal">Normal</option>
                <option value="Aumentada">Aumentada</option>
                <option value="Disminuida">Disminuida</option>
                <option value="Ausente">Ausente</option>
              </select>
            </div>
            <div>
              <label className="label">Sensación de urgencia</label>
              <select
                className="input"
                value={data.uro_urgencia ?? "No"}
                onChange={(e) => setField("uro_urgencia", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
                <option value="Ocasional">Ocasional</option>
              </select>
            </div>
            <div>
              <label className="label">Dificultad iniciar micción</label>
              <select
                className="input"
                value={data.uro_dificultad_inicio ?? "No"}
                onChange={(e) => setField("uro_dificultad_inicio", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Valsalva al orinar (Pujo)</label>
              <select
                className="input"
                value={data.uro_valsalva ?? "No"}
                onChange={(e) => setField("uro_valsalva", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Tenesmo vesical</label>
              <select
                className="input"
                value={data.uro_tenesmo ?? "No"}
                onChange={(e) => setField("uro_tenesmo", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
          </div>

          {/* Checklist de Escapes al esfuerzo */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-2.5">
              Escapes Involuntarios de Orina
            </h4>
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
              {[
                { k: "escape_reir", label: "Al reír" },
                { k: "escape_toser", label: "Al toser" },
                { k: "escape_estornudar", label: "Al estornudar" },
                { k: "escape_movimiento", label: "Al movimiento" },
                { k: "escape_ejercicio", label: "Al hacer ejercicio" },
                { k: "escape_caminar", label: "Al caminar" },
                { k: "escape_urgencia", label: "A la urgencia" },
              ].map((esc) => (
                <label key={esc.k} className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-primary size-4 rounded"
                    checked={!!data[esc.k]}
                    onChange={(e) => setField(esc.k, e.target.checked)}
                  />
                  <span>{esc.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label">Hematuria (sangre)</label>
              <select
                className="input"
                value={data.uro_hematuria ?? "No"}
                onChange={(e) => setField("uro_hematuria", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Goteo pos-miccional</label>
              <select
                className="input"
                value={data.uro_goteo ?? "No"}
                onChange={(e) => setField("uro_goteo", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Disuria (dolor)</label>
              <select
                className="input"
                value={data.uro_disuria ?? "No"}
                onChange={(e) => setField("uro_disuria", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Enuresis (dormido)</label>
              <select
                className="input"
                value={data.uro_enuresis ?? "No"}
                onChange={(e) => setField("uro_enuresis", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Stop al orinar (corta chorro)</label>
              <select
                className="input"
                value={data.uro_stop ?? "No"}
                onChange={(e) => setField("uro_stop", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Calidad del chorro</label>
              <select
                className="input"
                value={data.uro_chorro ?? "2 normal"}
                onChange={(e) => setField("uro_chorro", e.target.value)}
              >
                <option value="1 potente">1 - Potente</option>
                <option value="2 normal">2 - Normal</option>
                <option value="3 débil">3 - Débil</option>
                <option value="4 intermitente">4 - Intermitente</option>
                <option value="5 gotas">5 - Gotas</option>
              </select>
            </div>
            <div>
              <label className="label">Protección y unidades / día</label>
              <input
                className="input"
                placeholder="Toallas, protectores, pañales..."
                value={data.uro_proteccion ?? ""}
                onChange={(e) => setField("uro_proteccion", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Sensación de peso vaginal</label>
              <select
                className="input"
                value={data.uro_peso_vaginal ?? "No"}
                onChange={(e) => setField("uro_peso_vaginal", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
                <option value="No aplica">No aplica</option>
              </select>
            </div>
            <div>
              <label className="label">Ayuda Digital (Reposicionar prolapso)</label>
              <select
                className="input"
                value={data.uro_ayuda_digital ?? "No"}
                onChange={(e) => setField("uro_ayuda_digital", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
          </div>

          {/* Función sexual / esfera pélvica masculina/femenina */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Esfera Sexual / Eréctil y Control de Esfínteres
            </h4>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              <div>
                <label className="label">¿Logra una Erección?</label>
                <select
                  className="input"
                  value={data.uro_ereccion ?? "No aplica"}
                  onChange={(e) => setField("uro_ereccion", e.target.value)}
                >
                  <option value="No aplica">No aplica</option>
                  <option value="Si">Sí</option>
                  <option value="No">No</option>
                  <option value="Parcial">Parcial</option>
                </select>
              </div>
              <div>
                <label className="label">¿Erección Satisfactoria?</label>
                <select
                  className="input"
                  value={data.uro_ereccion_satisfactoria ?? "No aplica"}
                  onChange={(e) => setField("uro_ereccion_satisfactoria", e.target.value)}
                >
                  <option value="No aplica">No aplica</option>
                  <option value="Si">Sí</option>
                  <option value="No">No</option>
                </select>
              </div>
              <div>
                <label className="label">Eyaculación Precoz</label>
                <input
                  className="input"
                  placeholder="Mínimo estímulo, antes o pos penetración..."
                  value={data.uro_eyaculacion_precoz ?? ""}
                  onChange={(e) => setField("uro_eyaculacion_precoz", e.target.value)}
                />
              </div>
              <div>
                <label className="label">Erección Refleja</label>
                <input
                  className="input"
                  placeholder="Observaciones..."
                  value={data.uro_ereccion_refleja ?? ""}
                  onChange={(e) => setField("uro_ereccion_refleja", e.target.value)}
                />
              </div>
              <div>
                <label className="label">Posiciones antiorina</label>
                <input
                  className="input"
                  placeholder="Posturas que adopta..."
                  value={data.uro_posiciones_antiorina ?? ""}
                  onChange={(e) => setField("uro_posiciones_antiorina", e.target.value)}
                />
              </div>
              <div>
                <label className="label">¿Controla Esfínteres, desde qué edad?</label>
                <input
                  className="input"
                  placeholder="Ej. Sí, desde los 3 años"
                  value={data.uro_control_esfinteres ?? ""}
                  onChange={(e) => setField("uro_control_esfinteres", e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Antecedentes Coloproctológicos */}
      {activeTab === "coloproctologia" && (
        <div className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label">Deseo defecatorio</label>
              <input
                className="input"
                placeholder="Normal, disminuido, ausente, etc."
                value={data.colo_deseo ?? ""}
                onChange={(e) => setField("colo_deseo", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Frecuencia fecal</label>
              <input
                className="input"
                placeholder="Ej. 1 vez al día, cada 2 días..."
                value={data.colo_frecuencia ?? ""}
                onChange={(e) => setField("colo_frecuencia", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Escala de Bristol</label>
              <select
                className="input"
                value={data.colo_bristol ?? "Tipo 4"}
                onChange={(e) => setField("colo_bristol", e.target.value)}
              >
                <option value="Tipo 1">Tipo 1 - Bolas duras separadas (estreñimiento severo)</option>
                <option value="Tipo 2">Tipo 2 - Forma de salchicha grumosa</option>
                <option value="Tipo 3">Tipo 3 - Salchicha con grietas en superficie</option>
                <option value="Tipo 4">Tipo 4 - Salchicha o serpiente suave y lisa (óptimo)</option>
                <option value="Tipo 5">Tipo 5 - Trozos blandos con bordes claros</option>
                <option value="Tipo 6">Tipo 6 - Blanda, bordes desgarrados</option>
                <option value="Tipo 7">Tipo 7 - Acuosa, completamente líquida (diarrea)</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Incontinencia Fecal
            </h4>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary size-4 rounded"
                  checked={!!data.incontinencia_solidos}
                  onChange={(e) => setField("incontinencia_solidos", e.target.checked)}
                />
                <span>Sólidos (S)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary size-4 rounded"
                  checked={!!data.incontinencia_gases}
                  onChange={(e) => setField("incontinencia_gases", e.target.checked)}
                />
                <span>Gases (G)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-primary size-4 rounded"
                  checked={!!data.incontinencia_diarrea}
                  onChange={(e) => setField("incontinencia_diarrea", e.target.checked)}
                />
                <span>Diarrea (D)</span>
              </label>
            </div>
            <div className="mt-3">
              <label className="label">Circunstancia del escape</label>
              <input
                className="input"
                placeholder="Al esfuerzo, inadvertido, ante urgencia..."
                value={data.colo_circunstancia_escape ?? ""}
                onChange={(e) => setField("colo_circunstancia_escape", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="label">Evacuación incompleta</label>
              <select
                className="input"
                value={data.colo_evacuacion_incompleta ?? "No"}
                onChange={(e) => setField("colo_evacuacion_incompleta", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Tenesmo rectal</label>
              <select
                className="input"
                value={data.colo_tenesmo_rectal ?? "No"}
                onChange={(e) => setField("colo_tenesmo_rectal", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Valsalva (Pujo defecatorio)</label>
              <select
                className="input"
                value={data.colo_valsalva ?? "No"}
                onChange={(e) => setField("colo_valsalva", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Maniobras manuales para evacuar</label>
              <select
                className="input"
                value={data.colo_maniobras_manuales ?? "No"}
                onChange={(e) => setField("colo_maniobras_manuales", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
              </select>
            </div>
            <div>
              <label className="label">Hematoquecia / Rectorragia</label>
              <select
                className="input"
                value={data.colo_sangrado ?? "No"}
                onChange={(e) => setField("colo_sangrado", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí (Sangre en heces)</option>
              </select>
            </div>
            <div>
              <label className="label">Estreñimiento</label>
              <select
                className="input"
                value={data.colo_estrenimiento ?? "No"}
                onChange={(e) => setField("colo_estrenimiento", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Si">Sí</option>
                <option value="Cronico">Crónico</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Factores de Riesgo y Dolor Pélvico */}
      {activeTab === "riesgo_dolor" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Factores de Riesgo
            </h4>
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {[
                { k: "riesgo_tabaquismo", label: "Tabaquismo" },
                { k: "riesgo_bebidas", label: "Bebidas estimulantes (café, té, gaseosas)" },
                { k: "riesgo_deporte", label: "Actividad deportiva" },
                { k: "riesgo_fajas", label: "Uso de fajas compresivas" },
                { k: "riesgo_cargas", label: "Cargas pesadas" },
              ].map((r) => (
                <div key={r.k} className="flex items-center justify-between p-2 rounded-lg bg-muted/60 text-xs">
                  <span className="font-semibold text-foreground pr-2">{r.label}</span>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setField(r.k, "Si")}
                      className={`btn-sm h-7 px-2.5 rounded-md text-xs font-bold ${
                        data[r.k] === "Si" ? "bg-primary text-white" : "btn-outline"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => setField(r.k, "No")}
                      className={`btn-sm h-7 px-2.5 rounded-md text-xs font-bold ${
                        data[r.k] === "No" ? "bg-muted-foreground/30 text-foreground" : "btn-outline"
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dolor Pélvico */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Dolor Pélvico
            </h4>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="label">¿Hace cuánto tiene dolor? (Tiempo de evolución)</label>
                <input
                  className="input"
                  placeholder="Ej. 6 meses, 1 año..."
                  value={data.dolor_tiempo ?? ""}
                  onChange={(e) => setField("dolor_tiempo", e.target.value)}
                />
              </div>
              <div>
                <label className="label">Localización del dolor</label>
                <input
                  className="input"
                  placeholder="Vulvar, suprapúbico, coxis, periné..."
                  value={data.dolor_localizacion ?? ""}
                  onChange={(e) => setField("dolor_localizacion", e.target.value)}
                />
              </div>

              {/* EVA Calificación */}
              <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2 p-3 rounded-lg bg-muted/40 border border-border/60">
                <div>
                  <label className="label flex items-center justify-between">
                    <span>Calificación dolor EAD / EVA (Inicio)</span>
                    <span className="font-extrabold text-primary">{data.dolor_ead_inicio ?? 0} / 10</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    className="w-full accent-primary"
                    value={data.dolor_ead_inicio ?? 0}
                    onChange={(e) => setField("dolor_ead_inicio", Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="label flex items-center justify-between">
                    <span>Calificación dolor EAD / EVA (Final)</span>
                    <span className="font-extrabold text-primary">{data.dolor_ead_final ?? 0} / 10</span>
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    className="w-full accent-primary"
                    value={data.dolor_ead_final ?? 0}
                    onChange={(e) => setField("dolor_ead_final", Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="label">Características del dolor y ¿en qué momento se presenta?</label>
                <textarea
                  className="input min-h-16"
                  placeholder="Punzante, urente, sordo, al sentarse, al orinar, etc."
                  value={data.dolor_caracteristicas ?? ""}
                  onChange={(e) => setField("dolor_caracteristicas", e.target.value)}
                />
              </div>

              <div>
                <label className="label">Dispareunia</label>
                <select
                  className="input"
                  value={data.dispareunia ?? "No aplica"}
                  onChange={(e) => setField("dispareunia", e.target.value)}
                >
                  <option value="No aplica">No aplica</option>
                  <option value="Ausente">Ausente</option>
                  <option value="Superficial">Superficial</option>
                  <option value="Profunda">Profunda</option>
                  <option value="Mixta">Mixta (Superficial y Profunda)</option>
                </select>
              </div>

              <div>
                <label className="label">¿La Penetración Vaginal es posible?</label>
                <select
                  className="input"
                  value={data.penetracion_posible ?? "No aplica"}
                  onChange={(e) => setField("penetracion_posible", e.target.value)}
                >
                  <option value="No aplica">No aplica</option>
                  <option value="Si">Sí (Sin dolor)</option>
                  <option value="Si con dolor">Sí con dolor</option>
                  <option value="No">No (Imposible)</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="label">Ayudas Diagnósticas</label>
            <textarea
              className="input min-h-16"
              placeholder="Ecografía transperineal, urodinamia, resonancia pélvica, manometría, etc."
              value={data.ayudas_diagnosticas ?? ""}
              onChange={(e) => setField("ayudas_diagnosticas", e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Tab 6: Evaluación Física y Abdominotorácica */}
      {activeTab === "fisico" && (
        <div className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="label">Marcha</label>
              <input
                className="input"
                placeholder="Normal, claudicante, alterada..."
                value={data.marcha ?? ""}
                onChange={(e) => setField("marcha", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Postura</label>
              <select
                className="input"
                value={data.postura ?? "Normolineo"}
                onChange={(e) => setField("postura", e.target.value)}
              >
                <option value="Normolineo">Normolíneo</option>
                <option value="Anteversión e hiperlordosis">Anteversión e hiperlordosis</option>
                <option value="Retroversión y aplanamiento lumbar">Retroversión y aplanamiento lumbar</option>
                <option value="Otro">Otro</option>
              </select>
            </div>
            <div>
              <label className="label">Comprende y obedece órdenes</label>
              <select
                className="input"
                value={data.obedece_ordenes ?? "Si"}
                onChange={(e) => setField("obedece_ordenes", e.target.value)}
              >
                <option value="Si">Sí</option>
                <option value="No">No</option>
              </select>
            </div>
            <div>
              <label className="label">Identifica las partes de su cuerpo</label>
              <select
                className="input"
                value={data.identifica_cuerpo ?? "Si"}
                onChange={(e) => setField("identifica_cuerpo", e.target.value)}
              >
                <option value="Si">Sí</option>
                <option value="No">No</option>
              </select>
            </div>
          </div>

          {/* Medidas MMII */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-3">
              <span className="text-xs font-bold text-primary block mb-2">Medida Real MMII</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Derecho (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={data.mmii_real_der ?? ""}
                    onChange={(e) => setField("mmii_real_der", e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Izquierdo (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={data.mmii_real_izq ?? ""}
                    onChange={(e) => setField("mmii_real_izq", e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-3">
              <span className="text-xs font-bold text-primary block mb-2">Medida Aparente MMII</span>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Derecho (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={data.mmii_aparente_der ?? ""}
                    onChange={(e) => setField("mmii_aparente_der", e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Izquierdo (cm)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={data.mmii_aparente_izq ?? ""}
                    onChange={(e) => setField("mmii_aparente_izq", e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Exploración Abdominotorácica */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
              Exploración Abdominotorácica
            </h4>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="label">Dinámica respiratoria</label>
                <select
                  className="input"
                  value={data.dinamica_respiratoria ?? "Abdominal"}
                  onChange={(e) => setField("dinamica_respiratoria", e.target.value)}
                >
                  <option value="Abdominal">Abdominal</option>
                  <option value="Torácica">Torácica</option>
                  <option value="Mixta">Mixta</option>
                </select>
              </div>
              <div>
                <label className="label">Valoración abdominal</label>
                <select
                  className="input"
                  value={data.valoracion_abdominal ?? "Normotónico"}
                  onChange={(e) => setField("valoracion_abdominal", e.target.value)}
                >
                  <option value="Normotónico">Normotónico</option>
                  <option value="Hipotónico">Hipotónico</option>
                  <option value="Hipertónico">Hipertónico</option>
                  <option value="Diastasis de los rectos">Diástasis de los rectos</option>
                </select>
              </div>

              {/* Diafragma */}
              <div className="sm:col-span-2 grid grid-cols-2 gap-3 p-3 rounded-lg bg-muted/40">
                <div>
                  <label className="label">Valoración diafragmática Derecho</label>
                  <select
                    className="input"
                    value={data.diafragma_der ?? "G0"}
                    onChange={(e) => setField("diafragma_der", e.target.value)}
                  >
                    <option value="G0">G0</option>
                    <option value="GI">GI</option>
                    <option value="GII">GII</option>
                    <option value="GIII">GIII</option>
                  </select>
                </div>
                <div>
                  <label className="label">Valoración diafragmática Izquierdo</label>
                  <select
                    className="input"
                    value={data.diafragma_izq ?? "G0"}
                    onChange={(e) => setField("diafragma_izq", e.target.value)}
                  >
                    <option value="G0">G0</option>
                    <option value="GI">GI</option>
                    <option value="GII">GII</option>
                    <option value="GIII">GIII</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="label">Test abdominales: Sincronización toraco-abdomino-pélvica</label>
                <select
                  className="input"
                  value={data.sincronizacion_tap ?? "Positiva"}
                  onChange={(e) => setField("sincronizacion_tap", e.target.value)}
                >
                  <option value="Positiva">Positiva</option>
                  <option value="Negativa">Negativa</option>
                </select>
              </div>

              <div>
                <label className="label">Presencia de cicatriz / Observación</label>
                <input
                  className="input"
                  placeholder="Laparoscopia, cesárea, etc."
                  value={data.cicatrices ?? ""}
                  onChange={(e) => setField("cicatrices", e.target.value)}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">Puntos dolorosos / Palpación</label>
                <input
                  className="input"
                  placeholder="Localización y tono a la palpación..."
                  value={data.puntos_dolorosos ?? ""}
                  onChange={(e) => setField("puntos_dolorosos", e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 7: Observación y Palpación Perineal */}
      {activeTab === "perineal" && (
        <div className="space-y-4">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="label">Estado de la piel perineal</label>
              <input
                className="input"
                placeholder="Trófica, eritematosa, lesiones, atrofia..."
                value={data.piel_perineal ?? ""}
                onChange={(e) => setField("piel_perineal", e.target.value)}
              />
            </div>
            <div>
              <label className="label">Enfoque de inspección</label>
              <div className="flex gap-2">
                {["FEMENINO", "MASCULINO", "GENERAL"].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setField("enfoque_perineal", g)}
                    className={`btn-sm flex-1 text-xs font-bold rounded-lg ${
                      (data.enfoque_perineal || "FEMENINO") === g
                        ? "bg-primary text-white"
                        : "btn-outline"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Palpación perineal: Externa NFCP</label>
              <input
                className="input"
                placeholder="Núcleo Fibroso Central del Periné..."
                value={data.nfcp ?? ""}
                onChange={(e) => setField("nfcp", e.target.value)}
              />
            </div>

            <div>
              <label className="label">Sensibilidad</label>
              <select
                className="input"
                value={data.sensibilidad ?? "Conservada"}
                onChange={(e) => setField("sensibilidad", e.target.value)}
              >
                <option value="Conservada">Conservada</option>
                <option value="Hipoestesia">Hipoestesia</option>
                <option value="Hiperestesia">Hiperestesia</option>
                <option value="Anestesia">Anestesia</option>
              </select>
            </div>

            <div>
              <label className="label">Dermatomas afectados</label>
              <input
                className="input"
                placeholder="Ej. S2, S3, S4..."
                value={data.dermatomas ?? ""}
                onChange={(e) => setField("dermatomas", e.target.value)}
              />
            </div>

            <div>
              <label className="label">Dolor y puntos gatillo (Superficial y profunda)</label>
              <input
                className="input"
                placeholder="Musculatura superficial / profunda..."
                value={data.puntos_gatillo_perineal ?? ""}
                onChange={(e) => setField("puntos_gatillo_perineal", e.target.value)}
              />
            </div>

            <div>
              <label className="label">Contracción activa</label>
              <select
                className="input"
                value={data.contraccion_activa ?? "Presente"}
                onChange={(e) => setField("contraccion_activa", e.target.value)}
              >
                <option value="Presente">Presente</option>
                <option value="Ausente">Ausente</option>
                <option value="Inversión de la orden perineal">Inversión de la orden perineal</option>
              </select>
            </div>

            <div>
              <label className="label">Relajación post contracción</label>
              <select
                className="input"
                value={data.relajacion_post ?? "Completo"}
                onChange={(e) => setField("relajacion_post", e.target.value)}
              >
                <option value="Completo">Completo</option>
                <option value="Retardado">Retardado</option>
                <option value="Ausente">Ausente</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="label">Movimiento durante la contracción</label>
              <select
                className="input"
                value={data.movimiento_contraccion ?? "Puboviscerales + Iliococcigeo + Puborrectal"}
                onChange={(e) => setField("movimiento_contraccion", e.target.value)}
              >
                <option value="Puboviscerales + Iliococcigeo + Puborrectal">
                  Puboviscerales + Iliococcígeo + Puborrectal
                </option>
                <option value="Puboviscerales + Iliococcigeo">Puboviscerales + Iliococcígeo</option>
                <option value="Puboviscerales">Puboviscerales</option>
                <option value="Ausente">Ausente</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="label">Condición funcional de la musculatura del piso pélvico</label>
              <select
                className="input"
                value={data.condicion_funcional ?? "Normal"}
                onChange={(e) => setField("condicion_funcional", e.target.value)}
              >
                <option value="Normal">Normal</option>
                <option value="Hiperactivo">Hiperactivo</option>
                <option value="Hipoactivo">Hipoactivo</option>
                <option value="No Funcional">No Funcional</option>
              </select>
            </div>

            {/* Escala Oxford y PERFECT */}
            <div>
              <label className="label">Fuerza muscular Oxford modificada (0 - 5)</label>
              <select
                className="input"
                value={data.oxford ?? "3"}
                onChange={(e) => setField("oxford", e.target.value)}
              >
                <option value="0">0 - Sin contracción perceptible</option>
                <option value="1">1 - Contracción imperceptible / vestigios</option>
                <option value="2">2 - Débil sin elevación</option>
                <option value="3">3 - Moderada con elevación</option>
                <option value="4">4 - Buena con elevación y resistencia</option>
                <option value="5">5 - Fuerte con elevación contra resistencia máxima</option>
              </select>
            </div>

            <div>
              <label className="label">Esquema PERFECT (P-E-R-F-ECT)</label>
              <input
                className="input"
                placeholder="P: Fuerza / E: Segundos / R: Reps / F: Rápidas..."
                value={data.perfect ?? ""}
                onChange={(e) => setField("perfect", e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab 8: Calidad de Vida, Estratificación y Plan */}
      {activeTab === "plan" && (
        <div className="space-y-4">
          {/* Calidad de Vida */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Afectación de la Calidad de Vida (1 al 10)
            </h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label flex justify-between">
                  <span>Calidad de vida al Inicio</span>
                  <span className="font-extrabold text-primary">{data.calidad_vida_inicio ?? 5} / 10</span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  className="w-full accent-primary"
                  value={data.calidad_vida_inicio ?? 5}
                  onChange={(e) => setField("calidad_vida_inicio", Number(e.target.value))}
                />
              </div>
              <div>
                <label className="label flex justify-between">
                  <span>Calidad de vida al Final</span>
                  <span className="font-extrabold text-primary">{data.calidad_vida_final ?? 5} / 10</span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  className="w-full accent-primary"
                  value={data.calidad_vida_final ?? 5}
                  onChange={(e) => setField("calidad_vida_final", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Estratificación */}
          <div className="rounded-xl border border-border bg-card p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-primary mb-3">
              Estratificación
            </h4>
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
              {[
                { k: "Guía", sub: "Baja Complejidad" },
                { k: "Hábito", sub: "Educación y Autogestión" },
                { k: "Recupera", sub: "Adaptación Funcional" },
                { k: "Avanza", sub: "Alta Complejidad" },
              ].map((est) => {
                const isSelected = data.estratificacion === est.k;
                return (
                  <button
                    key={est.k}
                    type="button"
                    onClick={() => setField("estratificacion", est.k)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary bg-primary/10 shadow-xs"
                        : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <div className="font-bold text-sm text-foreground">{est.k}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{est.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Número de Sesiones Estimadas</label>
              <input
                type="number"
                className="input"
                placeholder="Ej. 10"
                value={data.sesiones ?? ""}
                onChange={(e) => setField("sesiones", e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Frecuencia recomendada</label>
              <input
                className="input"
                placeholder="Ej. 2 veces por semana..."
                value={data.frecuencia_plan ?? ""}
                onChange={(e) => setField("frecuencia_plan", e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label">Objetivo Funcional y Plan Terapéutico</label>
            <textarea
              className="input min-h-24"
              placeholder="Describa los objetivos a corto y mediano plazo (fuerza, continencia, alivio de dolor, integración funcional)..."
              value={data.objetivo_funcional ?? ""}
              onChange={(e) => setField("objetivo_funcional", e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Navigation and Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/80">
        <div className="flex gap-2">
          {currentTabIndex > 0 && (
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() => {
                const prev = TABS[currentTabIndex - 1];
                if (prev) setActiveTab(prev.id);
              }}
            >
              <ArrowLeft className="size-3.5" /> Anterior
            </button>
          )}
          {currentTabIndex < TABS.length - 1 && (
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                const next = TABS[currentTabIndex + 1];
                if (next) setActiveTab(next.id);
              }}
            >
              Siguiente <ArrowRight className="size-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>
            Cancelar
          </button>
          {!signing ? (
            <>
              <button
                type="button"
                className="btn-outline btn-sm font-bold"
                onClick={() => onSave(false)}
              >
                <Save className="size-3.5" /> Guardar borrador
              </button>
              <button
                type="button"
                className="btn-primary btn-sm font-bold shadow-sm"
                onClick={() => setSigning(true)}
              >
                <Lock className="size-3.5" /> Guardar y Firmar
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs">
              <span className="font-bold text-amber-700 dark:text-amber-300">Una vez firmada no se puede editar; podrás agregar correcciones.</span>
              <button
                type="button"
                className="btn-ghost btn-sm text-xs"
                onClick={() => setSigning(false)}
              >
                No
              </button>
              <button
                type="button"
                className="btn-primary btn-sm text-xs font-bold"
                onClick={() => { setSigning(false); onSave(true); }}
              >
                <Lock className="size-3" /> Sí, Firmar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
