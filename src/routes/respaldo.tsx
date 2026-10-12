import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BackupIndicator, PageTitle } from "@/components/AppShell";
import { exportAll } from "@/lib/db";
import { getAccountEmail, getClientId, getLastBackup, signIn, signOut } from "@/lib/drive";
import { fDateTime } from "@/lib/format";

export const Route = createFileRoute("/respaldo")({
  head: () => ({
    meta: [
      { title: "Respaldo Drive — FisioGestión" },
      { name: "description", content: "Copias cifradas de la base de datos en Google Drive." },
      { property: "og:title", content: "Respaldo Drive — FisioGestión" },
      { property: "og:description", content: "Copias cifradas de la base de datos en Google Drive." },
    ],
  }),
  component: Respaldo,
});

function Respaldo() {
  const [email, setEmail] = useState("");
  const [cid, setCid] = useState("");
  const [last, setLast] = useState("");
  useEffect(() => {
    setEmail(getAccountEmail()); setCid(getClientId()); setLast(getLastBackup());
    const up = () => setLast(getLastBackup());
    window.addEventListener("fg-backup", up);
    return () => window.removeEventListener("fg-backup", up);
  }, []);
  const download = async () => {
    const blob = new Blob([JSON.stringify(await exportAll())], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `fisiogestion-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  return (
    <>
      <PageTitle title="Respaldo en Google Drive" sub="Los datos viajan cifrados con AES: Google nunca ve la información clínica." />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="mb-2 font-bold">Cuenta de Google</h3>
          {!cid && <p className="mb-2 text-sm text-destructive">Falta el ID de cliente de Google. <Link to="/configuracion" className="underline">Configúrelo aquí</Link>.</p>}
          {email ? (
            <div className="flex items-center gap-2"><span className="text-sm">Conectada: <b>{email}</b></span><button className="btn-ghost btn-sm" onClick={() => { signOut(); setEmail(""); }}>Cerrar sesión</button></div>
          ) : (
            <button className="btn-outline" disabled={!cid} onClick={async () => { try { setEmail(await signIn()); toast.success("Sesión iniciada"); } catch (e) { toast.error((e as Error).message); } }}>
              <img src="https://www.google.com/favicon.ico" alt="" width={16} height={16} /> Iniciar sesión con Google
            </button>
          )}
        </div>
        <div className="card">
          <h3 className="mb-2 font-bold">Estado</h3>
          <p className="mb-3 text-sm">Respaldo en Drive: {last ? `Actualizado ${fDateTime(last)}` : "Aún no hay respaldos"}</p>
          <BackupIndicator />
          <button className="btn-ghost btn-sm mt-3" onClick={download}>Descargar copia cifrada a este dispositivo</button>
        </div>
      </div>
    </>
  );
}
