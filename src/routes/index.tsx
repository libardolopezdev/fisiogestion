import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ShieldAlert, Download } from "lucide-react";
import { PageTitle, useNewAppt } from "@/components/AppShell";
import { AppointmentCard } from "@/components/AppointmentCard";
import { useRows } from "@/lib/db";
import { addDays, cop, dayKey, fLongDay, todayKey, fDateTime } from "@/lib/format";
import { isFgencBackupStale, getLastFgencBackup } from "@/lib/phase0Backup";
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
  const [backupStale, setBackupStale] = useState(false);
  const [lastBackupDate, setLastBackupDate] = useState<string | null>(null);

  useEffect(() => {
    const checkBackupStatus = () => {
      setBackupStale(isFgencBackupStale());
      setLastBackupDate(getLastFgencBackup());
    };
    checkBackupStatus();
    window.addEventListener("fg-fgenc-backup", checkBackupStatus);
    return () => window.removeEventListener("fg-fgenc-backup", checkBackupStatus);
  }, []);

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

      {backupStale && (
        <div className="mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-950 dark:text-amber-200 shadow-sm animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-500/20 p-2.5 text-amber-600 dark:text-amber-400 shrink-0">
              <ShieldAlert className="size-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-foreground">Guarda una copia de seguridad</div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {lastBackupDate
                  ? `La última copia de seguridad es del ${fDateTime(lastBackupDate)}. Conviene guardar una nueva.`
                  : "Todavía no has guardado ninguna copia de seguridad. Se descarga a tu computador y te sirve para recuperar la información si pierdes el acceso."}
              </div>
            </div>
          </div>
          <Link
            to="/respaldo"
            className="btn-primary btn-sm shrink-0 flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white border-none shadow-sm"
          >
            <Download className="size-4" />
            Guardar copia de seguridad
          </Link>
        </div>
      )}
      <div className="mb-5 grid grid-cols-3 gap-3">
        <div className="card"><div className="label">Citas</div><div className="text-2xl font-extrabold">{appts.length}</div></div>
        <div className="card"><div className="label">Asistieron</div><div className="text-2xl font-extrabold text-success">{appts.filter((a) => a.status === "Asistió").length}</div></div>
        <div className="card"><div className="label">Ingreso esperado</div><div className="text-xl font-extrabold">{cop(expected)}</div></div>
      </div>
      <DayList day={day} />
    </>
  );
}
