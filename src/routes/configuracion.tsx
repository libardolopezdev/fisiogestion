import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageTitle } from "@/components/AppShell";
import { getKey, setKey } from "@/lib/crypto";
import { getClientId, setClientId } from "@/lib/drive";
import { BUSINESS_PHONE } from "@/lib/whatsapp";
import { getServices, saveServices, resetServices } from "@/lib/services";
import { cop } from "@/lib/format";
import type { ServiceItem } from "@/lib/types";

export const Route = createFileRoute("/configuracion")({
  head: () => ({
    meta: [
      { title: "Configuración — FisioGestión" },
      { name: "description", content: "Ajustes de cifrado, Google y datos del consultorio." },
      { property: "og:title", content: "Configuración — FisioGestión" },
      { property: "og:description", content: "Ajustes de cifrado, Google y datos del consultorio." },
    ],
  }),
  component: Config,
});

function ServiceCatalogEditor() {
  const [services, setServices] = useState<ServiceItem[]>(() => getServices());
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [newName, setNewName] = useState("");

  const save = (updated: ServiceItem[]) => {
    saveServices(updated);
    setServices(updated);
  };

  const updateField = (id: string, field: string, value: string | number) => {
    const updated = services.map((s) => {
      if (s.id !== id) return s;
      if (field === "name" || field === "duration_min") return { ...s, [field]: field === "duration_min" ? Number(value) : value };
      return { ...s, rates: { ...s.rates, [field]: Number(value) } };
    });
    save(updated);
  };

  const addService = () => {
    const name = newName.trim();
    if (!name) { toast.error("Ingrese un nombre para el servicio"); return; }
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/(^_|_$)/g, "");
    if (services.find((s) => s.id === id)) { toast.error("Ya existe un servicio con ese nombre"); return; }
    const item: ServiceItem = { id, name, duration_min: 60, rates: { consultorio: 0, domicilio_medellin: 0, domicilio_otros: 0, virtual: 0 } };
    save([...services, item]);
    setNewName("");
    setEditing(item);
    toast.success("Servicio agregado");
  };

  const deleteService = (id: string) => {
    if (!confirm("¿Eliminar este servicio del catálogo?")) return;
    save(services.filter((s) => s.id !== id));
    if (editing?.id === id) setEditing(null);
  };

  return (
    <div className="card md:col-span-2">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 className="font-bold">Catálogo de Servicios y Tarifas</h3>
        <button className="btn-outline btn-sm" onClick={() => { if (confirm("¿Restaurar el catálogo predeterminado?")) { resetServices(); setServices(getServices()); setEditing(null); toast.success("Catálogo restaurado"); } }}>
          Restaurar predeterminados
        </button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">Las tarifas se autocompletarán en la Nueva Cita según el servicio y la modalidad elegida. Valores en COP.</p>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="pb-2 pr-3 font-semibold min-w-[160px]">Servicio</th>
              <th className="pb-2 pr-2 font-semibold w-16">Min.</th>
              <th className="pb-2 pr-2 font-semibold w-24 text-consultorio">Consultorio</th>
              <th className="pb-2 pr-2 font-semibold w-28 text-domicilio">Dom. Medellín</th>
              <th className="pb-2 pr-2 font-semibold w-28 text-domicilio">Dom. Otros</th>
              <th className="pb-2 pr-2 font-semibold w-24 text-virtual">Virtual</th>
              <th className="pb-2 w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {services.map((svc) => (
              <tr key={svc.id} className={`group ${editing?.id === svc.id ? "bg-accent/30" : ""}`}>
                <td className="py-1.5 pr-3">
                  {editing?.id === svc.id ? (
                    <input
                      className="input h-7 text-xs"
                      value={svc.name}
                      onChange={(e) => updateField(svc.id, "name", e.target.value)}
                      onBlur={() => toast.success("Guardado")}
                    />
                  ) : (
                    <button onClick={() => setEditing(svc)} className="text-left hover:text-primary font-medium w-full">
                      {svc.name}
                    </button>
                  )}
                </td>
                {(["duration_min", "consultorio", "domicilio_medellin", "domicilio_otros", "virtual"] as const).map((field) => (
                  <td key={field} className="py-1.5 pr-2">
                    <input
                      type="number"
                      className={`input h-7 text-xs w-full text-right ${editing?.id !== svc.id ? "bg-transparent border-transparent" : ""}`}
                      value={field === "duration_min" ? svc.duration_min : svc.rates[field as keyof typeof svc.rates]}
                      readOnly={editing?.id !== svc.id}
                      onChange={(e) => updateField(svc.id, field, e.target.value)}
                      onBlur={() => { if (editing?.id === svc.id) toast.success("Guardado"); }}
                    />
                  </td>
                ))}
                <td className="py-1.5 text-right">
                  <button
                    onClick={() => deleteService(svc.id)}
                    className="btn-ghost p-1 h-7 w-7 rounded-lg text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Eliminar servicio"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add new service */}
      <div className="mt-3 flex gap-2 items-center border-t border-border pt-3">
        <input className="input h-8 text-xs flex-1" placeholder="Nombre del nuevo servicio…" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addService()} />
        <button className="btn-primary btn-sm shrink-0" onClick={addService}>+ Agregar</button>
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground">Haz clic en el nombre de un servicio para editarlo. Los campos en blanco quedan a $0.</p>
    </div>
  );
}

function Config() {
  const [cid, setCid] = useState("");
  const [key, setK] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => { setCid(getClientId()); setK(getKey()); }, []);
  return (
    <>
      <PageTitle title="Configuración" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="mb-2 font-bold">Consultorio</h3>
          <p className="text-sm">Ft. Camila Suárez · Fisioterapeuta · Medellín</p>
          <p className="text-sm">WhatsApp de contacto: <b>{BUSINESS_PHONE}</b></p>
          <p className="mt-2 text-xs text-muted-foreground">Zona horaria America/Bogota · Formato 12h · dd/mm/aaaa · Moneda COP · Semana inicia lunes.</p>
        </div>
        <div className="card">
          <h3 className="mb-2 font-bold">Google (respaldo en Drive)</h3>
          <label className="label">ID de cliente OAuth de Google</label>
          <input className="input mb-2" placeholder="xxxx.apps.googleusercontent.com" value={cid} onChange={(e) => setCid(e.target.value)} />
          <button className="btn-primary btn-sm" onClick={() => { setClientId(cid); toast.success("ID guardado"); }}>Guardar</button>
          <p className="mt-2 text-xs text-muted-foreground">Créelo gratis en Google Cloud Console → Credenciales → ID de cliente OAuth (Aplicación web) y agregue la dirección de esta app como origen autorizado.</p>
        </div>
        <div className="card md:col-span-2">
          <h3 className="mb-2 font-bold">Clave de cifrado AES</h3>
          <p className="mb-2 text-sm text-muted-foreground">Toda la información clínica se cifra en este dispositivo con esta clave. Guárdela en un lugar seguro: la necesitará para restaurar sus copias en otro dispositivo.</p>
          <div className="flex gap-2">
            <input className="input font-mono text-xs" type={show ? "text" : "password"} value={key} onChange={(e) => setK(e.target.value)} />
            <button className="btn-outline" onClick={() => setShow(!show)}>{show ? "Ocultar" : "Mostrar"}</button>
            <button className="btn-danger" onClick={() => confirm("Cambiar la clave hará ilegibles los datos actuales de este dispositivo. Úselo solo para restaurar una copia de otro dispositivo. ¿Continuar?") && (setKey(key), toast.success("Clave actualizada"))}>Usar esta clave</button>
          </div>
        </div>
        <ServiceCatalogEditor />
      </div>
    </>
  );
}
