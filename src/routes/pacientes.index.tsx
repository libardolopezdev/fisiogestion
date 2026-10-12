import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageTitle } from "@/components/AppShell";
import { PatientForm } from "@/components/PatientForm";
import { useRows } from "@/lib/db";
import { fullName, type Patient } from "@/lib/types";

export const Route = createFileRoute("/pacientes/")({
  validateSearch: (s: Record<string, unknown>): { q?: string | undefined } => ({ q: typeof s["q"] === "string" ? (s["q"] as string) : undefined }),
  head: () => ({
    meta: [
      { title: "Pacientes — FisioGestión" },
      { name: "description", content: "Listado y registro de pacientes." },
      { property: "og:title", content: "Pacientes — FisioGestión" },
      { property: "og:description", content: "Listado y registro de pacientes." },
    ],
  }),
  component: Pacientes,
});

function Pacientes() {
  const { q: initial } = Route.useSearch();
  const [q, setQ] = useState(initial ?? "");
  const [open, setOpen] = useState(false);
  const list = (useRows<Patient>("patients") ?? [])
    .filter((p) => `${fullName(p)} ${p.document_number} ${p.phone}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)));
  return (
    <>
      <PageTitle title="Pacientes" sub={`${list.length} registrados`} action={<button className="btn-primary" onClick={() => setOpen(true)}>+ Nuevo paciente</button>} />
      <input className="input mb-4" placeholder="Buscar por nombre, documento o teléfono…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => (
          <Link key={p.id} to="/pacientes/$id" params={{ id: p.id }} className="card hover:ring-2 hover:ring-primary/30 transition">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-full bg-primary-soft font-bold text-accent-foreground">{p.first_name[0]}{p.last_name[0]}</div>
              <div className="min-w-0">
                <div className="font-bold truncate">{fullName(p)}</div>
                <div className="text-xs text-muted-foreground">{p.document_type} {p.document_number} · {p.phone}</div>
              </div>
              {!p.is_active && <span className="chip ml-auto bg-muted">Inactivo</span>}
            </div>
          </Link>
        ))}
        {!list.length && <div className="card text-sm text-muted-foreground">Sin resultados.</div>}
      </div>
      <PatientForm open={open} onClose={() => setOpen(false)} />
    </>
  );
}
