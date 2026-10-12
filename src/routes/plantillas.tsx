import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageTitle } from "@/components/AppShell";
import { DEFAULT_TEMPLATES, getTemplates, saveTemplates, type TplKey } from "@/lib/whatsapp";

export const Route = createFileRoute("/plantillas")({
  head: () => ({
    meta: [
      { title: "Plantillas WhatsApp — FisioGestión" },
      { name: "description", content: "Mensajes predefinidos para confirmar, recordar y enviar recibos." },
      { property: "og:title", content: "Plantillas WhatsApp — FisioGestión" },
      { property: "og:description", content: "Mensajes predefinidos para confirmar, recordar y enviar recibos." },
    ],
  }),
  component: Plantillas,
});

function Plantillas() {
  const [t, setT] = useState(DEFAULT_TEMPLATES);
  useEffect(() => setT(getTemplates()), []);
  return (
    <>
      <PageTitle title="Plantillas WhatsApp" sub="Variables entre llaves, ej. {nombre}, {fecha}, {hora}. Se envían por wa.me sin costo." action={
        <div className="flex gap-2">
          <button className="btn-outline" onClick={() => { setT(DEFAULT_TEMPLATES); saveTemplates(DEFAULT_TEMPLATES); toast.success("Plantillas restablecidas"); }}>Restablecer</button>
          <button className="btn-primary" onClick={() => { saveTemplates(t); toast.success("Plantillas guardadas"); }}>Guardar</button>
        </div>
      } />
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(t) as TplKey[]).map((k) => (
          <div key={k} className="card">
            <h3 className="mb-2 font-bold">{t[k].name}</h3>
            {k === "alta" && <p className="mb-2 text-xs text-muted-foreground">Se usa automáticamente cuando la sesión actual es la última del plan.</p>}
            <textarea className="input min-h-40" value={t[k].body} onChange={(e) => setT({ ...t, [k]: { ...t[k], body: e.target.value } })} />
          </div>
        ))}
      </div>
    </>
  );
}
