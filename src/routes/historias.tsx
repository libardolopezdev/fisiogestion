import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageTitle } from "@/components/AppShell";
import { ClinicalTimeline, type ClinicalTimelineItem, EvaluationForm, EncounterForm } from "@/components/Clinical";
import { useRows } from "@/lib/db";
import { fullName, type Encounter, type Evaluation, type Patient } from "@/lib/types";

export const Route = createFileRoute("/historias")({
  head: () => ({
    meta: [
      { title: "Historias Clínicas — FisioGestión" },
      { name: "description", content: "Evaluaciones y evoluciones firmadas y borradores de todos los pacientes." },
      { property: "og:title", content: "Historias Clínicas — FisioGestión" },
      { property: "og:description", content: "Evaluaciones y evoluciones firmadas y borradores de todos los pacientes." },
    ],
  }),
  component: Historias,
});

function Historias() {
  const [filter, setFilter] = useState<"todo" | "evaluaciones" | "evoluciones" | "borradores">("todo");
  const [editEval, setEditEval] = useState<Evaluation | null>(null);
  const [editEnc, setEditEnc] = useState<Encounter | null>(null);

  const pmap = new Map((useRows<Patient>("patients") ?? []).map((p) => [p.id, p]));
  const evals = useRows<Evaluation>("evaluations") ?? [];
  const encs = useRows<Encounter>("encounters") ?? [];

  const timelineItems: ClinicalTimelineItem[] = [
    ...(filter !== "evoluciones"
      ? evals.map((e) => ({
          id: e.id,
          kind: "eval" as const,
          date: e.date,
          is_locked: e.is_locked,
          label: e.type === "Piso_Pelvico" ? "Evaluación Piso Pélvico" : "Evaluación Fisioterapia General",
          patientName: fullName(pmap.get(e.patient_id)),
          patientId: e.patient_id,
          ev: e,
        }))
      : []),
    ...(filter !== "evaluaciones"
      ? encs.map((e) => ({
          id: e.id,
          kind: "enc" as const,
          date: e.date,
          is_locked: e.is_locked,
          label: "Evolución",
          patientName: fullName(pmap.get(e.patient_id)),
          patientId: e.patient_id,
          en: e,
        }))
      : []),
  ]
    .filter((i) => filter !== "borradores" || !i.is_locked)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageTitle
        title="Historias Clínicas"
        sub="Lista cronológica por fecha. Haz clic en cualquier historia para verla completa o editar borradores guardados."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["todo", "evaluaciones", "evoluciones", "borradores"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`btn-sm ${filter === f ? "btn-primary" : "btn-outline"} capitalize`}
          >
            {f}
          </button>
        ))}
      </div>

      <ClinicalTimeline
        items={timelineItems}
        onEditEval={(ev) => setEditEval(ev)}
        onEditEnc={(enc) => setEditEnc(enc)}
      />

      {editEval && (
        <EvaluationForm
          open={!!editEval}
          onClose={() => setEditEval(null)}
          patientId={editEval.patient_id}
          initial={editEval}
        />
      )}
      {editEnc && (
        <EncounterForm
          open={!!editEnc}
          onClose={() => setEditEnc(null)}
          patientId={editEnc.patient_id}
          initial={editEnc}
        />
      )}
    </>
  );
}
