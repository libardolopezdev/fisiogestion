import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageTitle, useNewAppt } from "@/components/AppShell";
import { AppointmentCard } from "@/components/AppointmentCard";
import { useRows } from "@/lib/db";
import { addDays, cop, dayKey, fLongDay, todayKey } from "@/lib/format";
import type { Appointment, Patient } from "@/lib/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Hoy — FisioGestión" },
      { name: "description", content: "Línea de tiempo de las citas de fisioterapia del día." },
      { property: "og:title", content: "Hoy — FisioGestión" },
      { property: "og:description", content: "Línea de tiempo de las citas de fisioterapia del día." },
    ],
  }),
  component: Hoy,
});

export function DayList({ day }: { day: string }) {
  const appts = (useRows<Appointment>("appointments") ?? []).filter((a) => dayKey(a.start_time) === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const patients = useRows<Patient>("patients") ?? [];
  const pmap = new Map(patients.map((p) => [p.id, p]));
  if (!appts.length) return <div className="card text-center text-sm text-muted-foreground py-10">No hay citas para este día.</div>;
  return <div className="flex flex-col gap-3">{appts.map((a) => <AppointmentCard key={a.id} a={a} patient={pmap.get(a.patient_id)} />)}</div>;
}

function Hoy() {
  const [day, setDay] = useState(todayKey());
  const openAppt = useNewAppt();
  const appts = (useRows<Appointment>("appointments") ?? []).filter((a) => dayKey(a.start_time) === day);
  const expected = appts.filter((a) => a.status !== "Canceló").reduce((s, a) => s + (a.price || 0), 0);
  return (
    <>
      <PageTitle
        title={day === todayKey() ? "Hoy" : "Agenda del día"}
        sub={fLongDay(day)}
        action={
          <div className="flex gap-2">
            <button className="btn-outline btn-sm" onClick={() => setDay(addDays(day, -1))}>‹</button>
            <button className="btn-outline btn-sm" onClick={() => setDay(todayKey())}>Hoy</button>
            <button className="btn-outline btn-sm" onClick={() => setDay(addDays(day, 1))}>›</button>
            <button className="btn-primary btn-sm" onClick={() => openAppt()}>+ Nueva Cita</button>
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-3 gap-3">
        <div className="card"><div className="label">Citas</div><div className="text-2xl font-extrabold">{appts.length}</div></div>
        <div className="card"><div className="label">Asistieron</div><div className="text-2xl font-extrabold text-success">{appts.filter((a) => a.status === "Asistió").length}</div></div>
        <div className="card"><div className="label">Ingreso esperado</div><div className="text-xl font-extrabold">{cop(expected)}</div></div>
      </div>
      <DayList day={day} />
    </>
  );
}
