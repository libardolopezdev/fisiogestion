import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageTitle, useNewAppt } from "@/components/AppShell";
import { DayList } from "./index";
import { useRows } from "@/lib/db";
import { MONTHS, WEEKDAYS, addDays, dayKey, fLongDay, fTime, startOfWeek, todayKey } from "@/lib/format";
import { fullName, type Appointment, type Patient } from "@/lib/types";

export const Route = createFileRoute("/agenda")({
  head: () => ({
    meta: [
      { title: "Agenda — FisioGestión" },
      { name: "description", content: "Vista diaria, semanal y mensual de citas." },
      { property: "og:title", content: "Agenda — FisioGestión" },
      { property: "og:description", content: "Vista diaria, semanal y mensual de citas." },
    ],
  }),
  component: Agenda,
});

type View = "dia" | "semana" | "mes";

function Agenda() {
  const [view, setView] = useState<View>("semana");
  const [day, setDay] = useState(todayKey());
  const openAppt = useNewAppt();
  const appts = useRows<Appointment>("appointments") ?? [];
  const pmap = new Map((useRows<Patient>("patients") ?? []).map((p) => [p.id, p]));
  const byDay = (k: string) => appts.filter((a) => dayKey(a.start_time) === k).sort((a, b) => a.start_time.localeCompare(b.start_time));

  const [y = 0, m = 1] = day.split("-").map(Number);
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const gridStart = startOfWeek(monthStart);
  const step = view === "dia" ? 1 : view === "semana" ? 7 : 0;
  const move = (dir: number) => {
    if (step) setDay(addDays(day, dir * step));
    else { const d = new Date(Date.UTC(y, m - 1 + dir, 1)); setDay(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`); }
  };
  const title = view === "dia" ? fLongDay(day) : view === "semana" ? `Semana del ${startOfWeek(day).split("-").reverse().join("/")}` : `${MONTHS[m - 1]} ${y}`;

  const Pill = ({ a }: { a: Appointment }) => (
    <button onClick={() => { setDay(dayKey(a.start_time)); setView("dia"); }} className={`mod-${a.modality} mod-soft block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold`}>
      {fTime(a.start_time)} {pmap.get(a.patient_id)?.first_name ?? ""}
    </button>
  );

  return (
    <>
      <PageTitle title="Agenda" sub={title} action={
        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-xl border border-border bg-card p-0.5">
            {(["dia", "semana", "mes"] as View[]).map((v) => (
              <button key={v} onClick={() => setView(v)} className={`btn-sm btn ${view === v ? "bg-primary text-primary-foreground" : ""}`}>{v === "dia" ? "Día" : v === "semana" ? "Semana" : "Mes"}</button>
            ))}
          </div>
          <button className="btn-outline btn-sm" onClick={() => move(-1)}>‹</button>
          <button className="btn-outline btn-sm" onClick={() => setDay(todayKey())}>Hoy</button>
          <button className="btn-outline btn-sm" onClick={() => move(1)}>›</button>
          <button className="btn-primary btn-sm" onClick={() => openAppt()}>+ Nueva Cita</button>
        </div>
      } />
      <div className="mb-4 flex gap-4 text-xs font-semibold">
        {["consultorio", "domicilio", "virtual"].map((x) => <span key={x} className={`mod-${x} flex items-center gap-1.5 capitalize`}><span className="mod-dot size-2.5 rounded-full" />{x}</span>)}
      </div>
      {view === "dia" && <DayList day={day} />}
      {view === "semana" && (
        <div className="grid gap-2 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(day), i)).map((k, i) => (
            <div key={k} className={`card min-w-0 p-2 min-h-32 ${k === todayKey() ? "ring-2 ring-primary/40" : ""}`}>
              <div className="mb-2 text-xs font-bold text-muted-foreground">{WEEKDAYS[i]} {k.slice(8)}/{k.slice(5, 7)}</div>
              <div className="flex min-w-0 flex-col gap-1">
                {byDay(k).map((a) => <div key={a.id} className="min-w-0" title={fullName(pmap.get(a.patient_id))}><Pill a={a} /><span className={`chip chip-${a.status} mt-0.5 block max-w-full truncate text-[10px]`}>{a.status}</span></div>)}
              </div>
            </div>
          ))}
        </div>
      )}
      {view === "mes" && (
        <div className="card p-2">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-muted-foreground">{WEEKDAYS.map((w) => <div key={w}>{w}</div>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)).map((k) => (
              <div key={k} className={`min-h-20 rounded-lg border border-border p-1 ${k.slice(5, 7) !== monthStart.slice(5, 7) ? "opacity-40" : ""} ${k === todayKey() ? "bg-primary-soft" : ""}`}>
                <div className="text-[11px] font-bold">{Number(k.slice(8))}</div>
                <div className="flex flex-col gap-0.5">{byDay(k).slice(0, 3).map((a) => <Pill key={a.id} a={a} />)}{byDay(k).length > 3 && <span className="text-[10px] text-muted-foreground">+{byDay(k).length - 3} más</span>}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
