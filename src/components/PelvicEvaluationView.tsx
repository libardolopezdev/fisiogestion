import { useState, useEffect } from "react";
import {
  Lock,
  PenLine,
  ChevronDown,
  ChevronUp,
  User,
  Droplet,
  Activity,
  AlertTriangle,
  Eye,
  Award,
  CheckCircle,
} from "lucide-react";
import { toast } from "sonner";
import { saveRow, useRows } from "@/lib/db";
import { fDate, fDateTime } from "@/lib/format";
import type { Correction, Evaluation } from "@/lib/types";
import { verifyEvaluationIntegrity } from "@/lib/draftSecurity";

function SignedBadge({ signed }: { signed: string | null }) {
  return signed ? (
    <span className="chip bg-success/10 text-success border-success/30 font-bold">
      <Lock className="mr-1 size-3" /> Firmado {fDateTime(signed)}
    </span>
  ) : (
    <span className="chip chip-Pendiente font-bold">Borrador</span>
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
      <div className="label">Correcciones clínicas (anexos firmados)</div>
      {list.map((c) => (
        <div key={c.id} className="mb-2 rounded-xl bg-muted p-2.5 text-xs">
          <div className="text-[11px] font-semibold text-muted-foreground">
            {fDateTime(c.date)} · {c.author}
          </div>
          <p className="mt-0.5 whitespace-pre-wrap">{c.text}</p>
        </div>
      ))}
      <div className="flex gap-2 mt-2">
        <input
          className="input text-xs"
          placeholder="Agregar corrección oficial…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          className="btn-outline btn-sm font-semibold shrink-0"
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
          <PenLine className="size-3.5" /> Agregar
        </button>
      </div>
    </div>
  );
}

export function PelvicEvaluationView({
  ev,
  onEdit,
}: {
  ev: Evaluation;
  onEdit?: (() => void) | undefined;
}) {
  const d = (ev.clinical_data as any) || {};
  const [expanded, setExpanded] = useState(true);
  const [integrity, setIntegrity] = useState<{ verified: boolean; isLegacy: boolean } | null>(null);

  // Verificación de integridad SHA-256 al abrir la evaluación
  useEffect(() => {
    let mounted = true;
    verifyEvaluationIntegrity(ev).then((res) => {
      if (mounted) setIntegrity(res);
    });
    return () => {
      mounted = false;
    };
  }, [ev]);

  // Escapes checklist detection
  const escapes = [
    d.escape_reir && "Al reír",
    d.escape_toser && "Al toser",
    d.escape_estornudar && "Al estornudar",
    d.escape_movimiento && "Al movimiento",
    d.escape_ejercicio && "Al ejercicio",
    d.escape_caminar && "Al caminar",
    d.escape_urgencia && "A la urgencia",
  ].filter(Boolean);

  // Incontinencia fecal detection
  const fecal = [
    d.incontinencia_solidos && "Sólidos",
    d.incontinencia_gases && "Gases",
    d.incontinencia_diarrea && "Diarrea",
  ].filter(Boolean);

  return (
    <div className="card space-y-4 border border-border/80">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-extrabold text-base text-foreground">Evaluación de Piso Pélvico</h3>
          <span className="text-xs text-muted-foreground">{fDate(ev.date)}</span>
          <SignedBadge signed={ev.signed_at} />
          {integrity && !integrity.isLegacy && integrity.verified && (
            <span className="chip bg-success/15 text-success border-success/30 font-semibold text-[11px]">
              <CheckCircle className="mr-1 size-3" /> Integridad verificada (sin cambios detectados)
            </span>
          )}
          {integrity && integrity.isLegacy && integrity.verified && ev.signed_at && (
            <span
              className="chip bg-muted text-muted-foreground border-border font-medium text-[11px]"
              title="Evaluación firmada con formato previo de integridad canónica; contenido auténtico y protegido"
            >
              <CheckCircle className="mr-1 size-3 text-muted-foreground" /> Verificación heredada
            </span>
          )}
          {integrity && !integrity.verified && (
            <span className="chip bg-destructive/15 text-destructive border-destructive/30 font-bold text-[11px]">
              <AlertTriangle className="mr-1 size-3" /> Integridad no coincide
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!ev.is_locked && onEdit && (
            <button className="btn-outline btn-sm font-semibold" onClick={onEdit}>
              Editar borrador
            </button>
          )}
          <button
            type="button"
            className="btn-ghost btn-sm p-1.5"
            onClick={() => setExpanded(!expanded)}
            title={expanded ? "Colapsar" : "Expandir"}
          >
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-4 text-xs">
          {/* Diagnóstico y General */}
          <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <User className="size-3.5" /> Identificación y Remisión
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.dx_principal && (
                <div>
                  <span className="label">DX Principal:</span>
                  <b>{d.dx_principal}</b>
                </div>
              )}
              {d.dx_secundario && (
                <div>
                  <span className="label">DX Secundario:</span>
                  <b>{d.dx_secundario}</b>
                </div>
              )}
              {d.edad && (
                <div>
                  <span className="label">Edad:</span>
                  {d.edad} años
                </div>
              )}
              {d.ocupacion && (
                <div>
                  <span className="label">Ocupación:</span>
                  {d.ocupacion}
                </div>
              )}
              {d.estado_civil && (
                <div>
                  <span className="label">Estado civil:</span>
                  {d.estado_civil}
                </div>
              )}
              {d.especialidad_remitente && (
                <div>
                  <span className="label">Remitido por:</span>
                  <b>
                    {d.especialidad_remitente}{" "}
                    {d.especialidad_remitente_otro ? `(${d.especialidad_remitente_otro})` : ""}
                  </b>
                </div>
              )}
            </div>
            {d.motivo && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Motivo de consulta:</span>
                <p className="whitespace-pre-wrap">{d.motivo}</p>
              </div>
            )}
          </div>

          {/* Alerta si falla la integridad SHA-256 */}
          {integrity && !integrity.verified && (
            <div className="rounded-xl border border-destructive/60 bg-destructive/10 p-3 text-xs text-destructive font-bold flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                Aviso de integridad: El contenido de esta evaluación no coincide con el hash
                original firmado con SHA-256. Podría haber sido modificado externamente.
              </span>
            </div>
          )}

          {/* Antecedentes & Antropometría */}
          <div className="rounded-xl bg-muted/40 p-3.5 border border-border/60 space-y-3">
            <h4 className="font-bold text-primary text-xs uppercase tracking-wider">
              Antecedentes Clínicos y Antropometría
            </h4>

            {/* Antecedentes Generales */}
            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <div>
                <span className="label">Personales:</span>
                {d.ant_personales_ninguno ? (
                  <span className="text-muted-foreground italic">Ninguno conocido</span>
                ) : (
                  d.ant_personales || "—"
                )}
              </div>
              <div>
                <span className="label">Quirúrgicos:</span>
                {d.ant_quirurgicos_ninguno ? (
                  <span className="text-muted-foreground italic">Ninguno conocido</span>
                ) : (
                  d.ant_quirurgicos || "—"
                )}
              </div>
              <div>
                <span className="label">Alérgicos:</span>
                {d.ant_alergicos_ninguno ? (
                  <span className="text-muted-foreground italic">Ninguno conocido</span>
                ) : (
                  d.ant_alergicos || "—"
                )}
              </div>
              <div>
                <span className="label">Farmacológicos:</span>
                {d.ant_farmacologicos_ninguno ? (
                  <span className="text-muted-foreground italic">Ninguno conocido</span>
                ) : (
                  d.ant_farmacologicos || "—"
                )}
              </div>
            </div>

            {/* Antropometría */}
            {(d.peso || d.talla) && (
              <div className="pt-2.5 border-t border-border/50 flex flex-wrap gap-4 items-center text-xs">
                {d.peso && (
                  <div>
                    <span className="label">Peso:</span>
                    <b>{d.peso} kg</b>
                  </div>
                )}
                {d.talla && (
                  <div>
                    <span className="label">Talla:</span>
                    <b>{d.talla} m</b>
                  </div>
                )}
                {d.peso && d.talla && (
                  <div>
                    <span className="label">IMC:</span>
                    <b className="text-primary">
                      {(
                        parseFloat(String(d.peso).replace(",", ".")) /
                        parseFloat(String(d.talla).replace(",", ".")) ** 2
                      ).toFixed(1)}{" "}
                      kg/m²
                    </b>
                  </div>
                )}
              </div>
            )}

            {/* Antecedentes Obstétricos */}
            {d.obs_aplica ? (
              <div className="pt-2.5 border-t border-border/50">
                <div className="text-xs font-bold text-primary mb-2 flex items-center justify-between">
                  <span>Antecedentes Obstétricos</span>
                  <span className="chip text-[10px] bg-primary-soft text-primary border-primary/30 font-semibold">
                    Aplica
                  </span>
                </div>
                <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <span className="label">Gestaciones (G):</span>
                    <b className="text-primary">
                      {Number(d.obs_partos || 0) +
                        Number(d.obs_cesareas || 0) +
                        Number(d.obs_abortos || 0) +
                        (d.obs_embarazo_actual ? 1 : 0)}
                    </b>
                    {d.obs_embarazo_actual && (
                      <span className="ml-1 text-[11px] text-primary font-bold">
                        (Embarazo actual)
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="label">Partos (P):</span>
                    <b>{d.obs_partos ?? 0}</b>
                  </div>
                  <div>
                    <span className="label">Cesáreas (C):</span>
                    <b>{d.obs_cesareas ?? 0}</b>
                  </div>
                  <div>
                    <span className="label">Abortos (A):</span>
                    <b>{d.obs_abortos ?? 0}</b>
                  </div>
                  <div>
                    <span className="label">Fórceps:</span>
                    {d.obs_forceps === "si"
                      ? `Sí (${d.obs_forceps_detalle || "sin detalle"})`
                      : "No"}
                  </div>
                  <div>
                    <span className="label">Episiotomía:</span>
                    {d.obs_episiotomia === "si"
                      ? `Sí (${d.obs_episiotomia_detalle || "sin detalle"})`
                      : "No"}
                  </div>
                  <div>
                    <span className="label">Menarca:</span>
                    {d.obs_menarca ? `${d.obs_menarca} años` : "—"}
                  </div>
                  <div>
                    <span className="label">Duración ciclo:</span>
                    {d.obs_ciclo_dias ? `${d.obs_ciclo_dias} días` : "—"}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="label">FUM:</span>
                    {d.obs_fum_no_aplica
                      ? "No aplica / menopausia"
                      : d.obs_fum
                        ? fDate(d.obs_fum)
                        : "—"}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="label">Método anticonceptivo:</span>
                    {Array.isArray(d.obs_anticonceptivos) && d.obs_anticonceptivos.length > 0 ? (
                      <span className="capitalize">
                        {d.obs_anticonceptivos.join(", ")}
                        {d.obs_anticonceptivos.includes("otro") && d.obs_anticonceptivo_otro
                          ? ` (${d.obs_anticonceptivo_otro})`
                          : ""}
                      </span>
                    ) : (
                      "Ninguno registrado"
                    )}
                  </div>
                  {d.obs_observaciones && (
                    <div className="sm:col-span-2 lg:col-span-4">
                      <span className="label">Observaciones obstétricas:</span>
                      <p className="whitespace-pre-wrap">{d.obs_observaciones}</p>
                    </div>
                  )}
                </div>
                {d.ant_obstetricos && (
                  <div className="mt-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      Texto anterior (formato antiguo):
                    </span>
                    <p className="whitespace-pre-wrap text-muted-foreground mt-0.5">
                      {d.ant_obstetricos}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              d.ant_obstetricos && (
                <div className="pt-2.5 border-t border-border/50">
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      Texto anterior (formato antiguo) · Obstétricos:
                    </span>
                    <p className="whitespace-pre-wrap text-muted-foreground mt-0.5">
                      {d.ant_obstetricos}
                    </p>
                  </div>
                </div>
              )
            )}

            {/* Antecedentes Infantiles */}
            {d.inf_aplica ? (
              <div className="pt-2.5 border-t border-border/50">
                <div className="text-xs font-bold text-primary mb-2 flex items-center justify-between">
                  <span>Antecedentes Infantiles</span>
                  <span className="chip text-[10px] bg-primary-soft text-primary border-primary/30 font-semibold">
                    Aplica
                  </span>
                </div>
                <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <span className="label">Tipo de parto:</span>
                    <b className="capitalize">{d.inf_tipo_parto || "—"}</b>
                  </div>
                  <div>
                    <span className="label">A término:</span>
                    <b>
                      {d.inf_a_termino === "si"
                        ? "Sí"
                        : d.inf_a_termino === "no_pretermino"
                          ? "Pretérmino"
                          : d.inf_a_termino === "no_postermino"
                            ? "Postérmino"
                            : d.inf_a_termino || "—"}
                    </b>
                    {d.inf_semanas ? ` (${d.inf_semanas} semanas)` : ""}
                  </div>
                  <div>
                    <span className="label">Peso / Talla nacer:</span>
                    <b>
                      {d.inf_peso_nacer ? `${d.inf_peso_nacer} kg` : "—"} /{" "}
                      {d.inf_talla_nacer ? `${d.inf_talla_nacer} cm` : "—"}
                    </b>
                  </div>
                  <div>
                    <span className="label">Control de esfínteres:</span>
                    <b>{d.inf_control_esfinteres || "—"}</b>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="label">Complicaciones:</span>
                    <span>{d.inf_complicaciones || "N/A"}</span>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3">
                    <span className="label">Condiciones infantiles:</span>
                    <div className="flex flex-wrap gap-1.5 mt-0.5">
                      {d.inf_enuresis && (
                        <span className="chip bg-muted text-[11px]">Enuresis infantil</span>
                      )}
                      {d.inf_infecciones && (
                        <span className="chip bg-muted text-[11px]">Infecciones recurrentes</span>
                      )}
                      {d.inf_cirugias && (
                        <span className="chip bg-muted text-[11px]">Cirugías congénitas</span>
                      )}
                      {!d.inf_enuresis && !d.inf_infecciones && !d.inf_cirugias && (
                        <span className="text-muted-foreground italic">Ninguna reportada</span>
                      )}
                    </div>
                  </div>
                  {d.inf_observaciones && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <span className="label">Observaciones infantiles:</span>
                      <p className="whitespace-pre-wrap">{d.inf_observaciones}</p>
                    </div>
                  )}
                </div>
                {d.ant_infantiles && (
                  <div className="mt-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      Texto anterior (formato antiguo):
                    </span>
                    <p className="whitespace-pre-wrap text-muted-foreground mt-0.5">
                      {d.ant_infantiles}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              d.ant_infantiles && (
                <div className="pt-2.5 border-t border-border/50">
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      Texto anterior (formato antiguo) · Infantiles:
                    </span>
                    <p className="whitespace-pre-wrap text-muted-foreground mt-0.5">
                      {d.ant_infantiles}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Urología */}
          <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <Droplet className="size-3.5" /> Función Urológica
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.uro_infecciones && (
                <div>
                  <span className="label">Infecciones:</span>
                  {d.uro_infecciones}
                </div>
              )}
              {d.uro_deseo && (
                <div>
                  <span className="label">Deseo miccional:</span>
                  {d.uro_deseo}
                </div>
              )}
              {d.uro_frecuencia_diurna && (
                <div>
                  <span className="label">Frecuencia diurna:</span>
                  {d.uro_frecuencia_diurna}
                </div>
              )}
              {d.uro_nicturia && (
                <div>
                  <span className="label">Nicturia:</span>
                  {d.uro_nicturia}
                </div>
              )}
              {d.uro_sensacion_vesical && (
                <div>
                  <span className="label">Sensación vesical:</span>
                  {d.uro_sensacion_vesical}
                </div>
              )}
              {d.uro_urgencia && (
                <div>
                  <span className="label">Urgencia:</span>
                  {d.uro_urgencia}
                </div>
              )}
              {d.uro_chorro && (
                <div>
                  <span className="label">Chorro:</span>
                  {d.uro_chorro}
                </div>
              )}
              {d.uro_valsalva && (
                <div>
                  <span className="label">Valsalva (pujo):</span>
                  {d.uro_valsalva}
                </div>
              )}
              {d.uro_tenesmo && (
                <div>
                  <span className="label">Tenesmo vesical:</span>
                  {d.uro_tenesmo}
                </div>
              )}
              {d.uro_proteccion && (
                <div>
                  <span className="label">Protección:</span>
                  {d.uro_proteccion}
                </div>
              )}
            </div>

            {escapes.length > 0 && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Escapes urinarios al esfuerzo:</span>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {escapes.map((e, idx) => (
                    <span
                      key={idx}
                      className="chip bg-warning/15 text-foreground border-warning/30 text-[10px]"
                    >
                      {e}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(d.uro_ereccion || d.uro_control_esfinteres) && (
              <div className="mt-2 pt-2 border-t border-border/50 grid gap-2 sm:grid-cols-3">
                {d.uro_ereccion && (
                  <div>
                    <span className="label">Erección:</span>
                    {d.uro_ereccion}
                  </div>
                )}
                {d.uro_ereccion_satisfactoria && (
                  <div>
                    <span className="label">Satisfactoria:</span>
                    {d.uro_ereccion_satisfactoria}
                  </div>
                )}
                {d.uro_control_esfinteres && (
                  <div>
                    <span className="label">Control esfínteres:</span>
                    {d.uro_control_esfinteres}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Coloproctología */}
          <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <Activity className="size-3.5" /> Función Coloproctológica
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.colo_deseo && (
                <div>
                  <span className="label">Deseo defecatorio:</span>
                  {d.colo_deseo}
                </div>
              )}
              {d.colo_frecuencia && (
                <div>
                  <span className="label">Frecuencia fecal:</span>
                  {d.colo_frecuencia}
                </div>
              )}
              {d.colo_bristol && (
                <div>
                  <span className="label">Bristol:</span>
                  <b>{d.colo_bristol}</b>
                </div>
              )}
              {d.colo_evacuacion_incompleta && (
                <div>
                  <span className="label">Evacuación incompleta:</span>
                  {d.colo_evacuacion_incompleta}
                </div>
              )}
              {d.colo_valsalva && (
                <div>
                  <span className="label">Valsalva:</span>
                  {d.colo_valsalva}
                </div>
              )}
              {d.colo_estrenimiento && (
                <div>
                  <span className="label">Estreñimiento:</span>
                  {d.colo_estrenimiento}
                </div>
              )}
            </div>
            {fecal.length > 0 && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Incontinencia fecal:</span>
                <span className="chip bg-destructive/15 text-destructive border-destructive/30 text-[10px]">
                  {fecal.join(", ")}
                </span>
                {d.colo_circunstancia_escape && (
                  <span className="ml-2 text-muted-foreground">
                    ({d.colo_circunstancia_escape})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Dolor Pélvico y Riesgos */}
          <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <AlertTriangle className="size-3.5" /> Dolor Pélvico y Factores de Riesgo
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.dolor_tiempo && (
                <div>
                  <span className="label">Tiempo dolor:</span>
                  {d.dolor_tiempo}
                </div>
              )}
              {d.dolor_localizacion && (
                <div>
                  <span className="label">Localización:</span>
                  {d.dolor_localizacion}
                </div>
              )}
              <div>
                <span className="label">EVA Dolor:</span>
                <b>
                  Inicio: {d.dolor_ead_inicio ?? 0}/10 · Final: {d.dolor_ead_final ?? 0}/10
                </b>
              </div>
              {d.dispareunia && (
                <div>
                  <span className="label">Dispareunia:</span>
                  {d.dispareunia}
                </div>
              )}
              {d.penetracion_posible && (
                <div>
                  <span className="label">Penetración vaginal:</span>
                  {d.penetracion_posible}
                </div>
              )}
            </div>
            {d.dolor_caracteristicas && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Características dolor:</span>
                <p>{d.dolor_caracteristicas}</p>
              </div>
            )}
            {d.ayudas_diagnosticas && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Ayudas Diagnósticas:</span>
                <p>{d.ayudas_diagnosticas}</p>
              </div>
            )}
          </div>

          {/* Examen Físico y Piso Pélvico */}
          <div className="rounded-xl bg-muted/40 p-3 border border-border/60">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <Eye className="size-3.5" /> Examen Físico y Musculatura del Piso Pélvico
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.postura && (
                <div>
                  <span className="label">Postura:</span>
                  {d.postura}
                </div>
              )}
              {d.marcha && (
                <div>
                  <span className="label">Marcha:</span>
                  {d.marcha}
                </div>
              )}
              {d.dinamica_respiratoria && (
                <div>
                  <span className="label">Dinámica respiratoria:</span>
                  {d.dinamica_respiratoria}
                </div>
              )}
              {d.valoracion_abdominal && (
                <div>
                  <span className="label">Valoración abdominal:</span>
                  {d.valoracion_abdominal}
                </div>
              )}
              <div>
                <span className="label">Diafragma:</span>
                Der: {d.diafragma_der ?? "G0"} · Izq: {d.diafragma_izq ?? "G0"}
              </div>
              {d.condicion_funcional && (
                <div>
                  <span className="label">Condición funcional:</span>
                  <b>{d.condicion_funcional}</b>
                </div>
              )}
              {d.oxford !== undefined && (
                <div>
                  <span className="label">Escala Oxford (0-5):</span>
                  <span className="chip bg-primary-soft text-primary font-bold">
                    {d.oxford} / 5
                  </span>
                </div>
              )}
              {d.contraccion_activa && (
                <div>
                  <span className="label">Contracción activa:</span>
                  {d.contraccion_activa}
                </div>
              )}
              {d.relajacion_post && (
                <div>
                  <span className="label">Relajación:</span>
                  {d.relajacion_post}
                </div>
              )}
              {d.sensibilidad && (
                <div>
                  <span className="label">Sensibilidad:</span>
                  {d.sensibilidad}
                </div>
              )}
            </div>
            {d.perfect && (
              <div className="mt-2 pt-2 border-t border-border/50">
                <span className="label">Esquema PERFECT:</span>
                <p>{d.perfect}</p>
              </div>
            )}
          </div>

          {/* Estratificación y Plan */}
          <div className="rounded-xl bg-primary/10 border border-primary/20 p-3">
            <h4 className="font-bold text-primary mb-2 flex items-center gap-1.5">
              <Award className="size-3.5" /> Estratificación y Objetivo Funcional
            </h4>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.estratificacion && (
                <div>
                  <span className="label">Estratificación:</span>
                  <span className="chip bg-primary text-white font-bold">{d.estratificacion}</span>
                </div>
              )}
              {d.sesiones && (
                <div>
                  <span className="label">Sesiones:</span>
                  <b>{d.sesiones} sesiones</b>
                </div>
              )}
              <div>
                <span className="label">Calidad de vida:</span>
                Inicio: {d.calidad_vida_inicio ?? 5}/10 · Final: {d.calidad_vida_final ?? 5}/10
              </div>
            </div>
            {d.objetivo_funcional && (
              <div className="mt-2 pt-2 border-t border-primary/20">
                <span className="label">Objetivo funcional y plan:</span>
                <p className="whitespace-pre-wrap font-medium">{d.objetivo_funcional}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {ev.patient_signature && (
        <div className="mt-4 border-t border-border pt-3">
          <div className="label mb-2">Firma Digital</div>
          <div className="bg-white rounded-xl inline-block p-2 border border-border/50">
            <img
              src={ev.patient_signature}
              alt="Firma del paciente"
              className="max-h-20 object-contain"
            />
          </div>
        </div>
      )}

      <Corrections targetId={ev.id} locked={ev.is_locked} />
    </div>
  );
}
