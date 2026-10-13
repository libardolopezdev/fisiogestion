import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Download, FileCheck, AlertTriangle } from "lucide-react";
import { BackupIndicator, PageTitle } from "@/components/AppShell";
import { getAccountEmail, getClientId, getLastBackup, signIn, signOut } from "@/lib/drive";
import { fDateTime } from "@/lib/format";
import {
  createPhase0Backup,
  testRestoreBackupInMemory,
  verifyLocalSignedRecordsIntegrity,
  Phase0Diagnostics,
  LiveParitySummary,
} from "@/lib/phase0Backup";

export const Route = createFileRoute("/respaldo")({
  head: () => ({
    meta: [
      { title: "Respaldo y Seguridad — FisioGestión" },
      { name: "description", content: "Copias cifradas de la base de datos en Google Drive y respaldo local de seguridad .fgenc." },
      { property: "og:title", content: "Respaldo y Seguridad — FisioGestión" },
      { property: "og:description", content: "Copias cifradas de la base de datos en Google Drive y respaldo local de seguridad .fgenc." },
    ],
  }),
  component: Respaldo,
});

function Respaldo() {
  const [email, setEmail] = useState("");
  const [cid, setCid] = useState("");
  const [last, setLast] = useState("");

  // Estado para Respaldo Fase 0
  const [exportPass, setExportPass] = useState("");
  const [exportPassConfirm, setExportPassConfirm] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [exportDiag, setExportDiag] = useState<Phase0Diagnostics | null>(null);

  // Estado para Prueba de Restauración
  const [testFile, setTestFile] = useState<File | null>(null);
  const [testPass, setTestPass] = useState("");
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    diagnostics: Phase0Diagnostics;
    verifiedTableCounts: Record<string, number>;
    totalVerifiedRecords: number;
    liveParity: LiveParitySummary;
  } | null>(null);

  // Estado para Verificación de Integridad Local (Solo Lectura)
  const [isVerifyingIntegrity, setIsVerifyingIntegrity] = useState(false);
  const [integrityMessage, setIntegrityMessage] = useState<string | null>(null);

  useEffect(() => {
    (window as any).verifyLocalSignedRecordsIntegrity = verifyLocalSignedRecordsIntegrity;
    setEmail(getAccountEmail());
    setCid(getClientId());
    setLast(getLastBackup());
    const up = () => setLast(getLastBackup());
    window.addEventListener("fg-backup", up);
    return () => window.removeEventListener("fg-backup", up);
  }, []);

  const handleVerifyIntegrity = async () => {
    setIsVerifyingIntegrity(true);
    try {
      const res = await verifyLocalSignedRecordsIntegrity();
      setIntegrityMessage(res.message);
      toast.success(`Verificación completada: ${res.message}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsVerifyingIntegrity(false);
    }
  };

  const handleExportPhase0 = async () => {
    if (!exportPass || exportPass.length < 8) {
      toast.error("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (exportPass !== exportPassConfirm) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }

    setIsExporting(true);
    try {
      const { blob, fileName, diagnostics } = await createPhase0Backup(exportPass, exportPassConfirm);
      setExportDiag(diagnostics);

      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(a.href);

      toast.success("Respaldo .fgenc generado y descargado exitosamente. Guárdalo fuera del proyecto.");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsExporting(false);
    }
  };

  const handleRunRestoreTest = async () => {
    if (!testFile) {
      toast.error("Selecciona un archivo .fgenc para probar.");
      return;
    }
    if (!testPass) {
      toast.error("Ingresa la contraseña del respaldo.");
      return;
    }

    setIsTesting(true);
    try {
      const content = await testFile.text();
      const res = await testRestoreBackupInMemory(content, testPass);
      setTestResult(res);
      toast.success("Prueba de restauración en memoria completada exitosamente.");
    } catch (err) {
      toast.error((err as Error).message);
      setTestResult(null);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <>
      <PageTitle
        title="Respaldo y Seguridad de Datos"
        sub="Generación de copia cifrada fuera de línea (.fgenc) y sincronización con Google Drive."
      />

      {/* SECCIÓN 1: FASE 0 - RESPALDO CIFRADO LOCAL */}
      <div className="mb-6 rounded-2xl border border-primary/20 bg-primary/5 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="size-6 text-primary shrink-0 mt-0.5" />
          <div className="flex-1">
            <h2 className="text-base font-bold text-foreground">
              Fase 0: Respaldo Cifrado Fuera de Línea (.fgenc)
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Descifra los datos locales en la memoria de este navegador y los re-cifra usando <b>PBKDF2 (600.000 iteraciones)</b> y <b>AES-GCM (256 bits)</b>. Nada sale en claro al disco. El archivo generado se descarga en tu navegador para que puedas moverlo fuera del proyecto.
            </p>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border bg-card p-4">
                <h3 className="font-semibold text-sm flex items-center gap-2 mb-2">
                  <Download className="size-4 text-primary" /> Generar y Descargar .fgenc
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Contraseña de respaldo (mínimo 8 caracteres):
                    </label>
                    <input
                      type="password"
                      className="input w-full text-sm"
                      placeholder="Contraseña robusta"
                      value={exportPass}
                      onChange={(e) => setExportPass(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Confirmar contraseña:
                    </label>
                    <input
                      type="password"
                      className="input w-full text-sm"
                      placeholder="Confirmar contraseña"
                      value={exportPassConfirm}
                      onChange={(e) => setExportPassConfirm(e.target.value)}
                    />
                  </div>
                  <button
                    className="btn-primary w-full text-sm flex items-center justify-center gap-2"
                    disabled={isExporting || !exportPass}
                    onClick={handleExportPhase0}
                  >
                    {isExporting ? "Cifrando con 600.000 iters..." : "Generar y Descargar Respaldo .fgenc"}
                  </button>
                </div>
              </div>

              {/* Prueba de restauración aislada */}
              <div className="rounded-xl border border-border bg-card p-4">
                <h3 className="font-semibold text-sm flex items-center gap-2 mb-2">
                  <FileCheck className="size-4 text-emerald-600" /> Probar Restauración en Memoria (Sandbox)
                </h3>
                <p className="text-xs text-muted-foreground mb-3">
                  Valida que el archivo se descifra e interpreta correctamente. <b>Nunca escribe en la base de datos fisiogestion</b>.
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Seleccionar archivo .fgenc:
                    </label>
                    <input
                      type="file"
                      accept=".fgenc,.json"
                      className="text-xs file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-muted file:text-xs"
                      onChange={(e) => setTestFile(e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Contraseña del archivo:
                    </label>
                    <input
                      type="password"
                      className="input w-full text-sm"
                      placeholder="Contraseña usada al generar"
                      value={testPass}
                      onChange={(e) => setTestPass(e.target.value)}
                    />
                  </div>
                  <button
                    className="btn-outline w-full text-sm flex items-center justify-center gap-2"
                    disabled={isTesting || !testFile || !testPass}
                    onClick={handleRunRestoreTest}
                  >
                    {isTesting ? "Descifrando y validando..." : "Ejecutar Prueba de Restauración"}
                  </button>
                </div>
              </div>
            </div>

            {/* Verificación de Integridad de Registros Firmados Locales (Solo Lectura) */}
            <div className="mt-4 rounded-xl border border-border bg-card p-4">
              <h3 className="font-semibold text-sm flex items-center gap-2 mb-1">
                <ShieldCheck className="size-4 text-emerald-600" /> Verificación de Registros Firmados Locales (Solo Lectura)
              </h3>
              <p className="text-xs text-muted-foreground mb-3">
                Recalcula en memoria el <code>integrity_hash</code> de cada registro firmado en la base local <code>fisiogestion</code> con la función clínica existente y lo compara con el guardado. No expone ningún dato ni contenido de pacientes.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  className="btn-outline text-sm flex items-center gap-2"
                  disabled={isVerifyingIntegrity}
                  onClick={handleVerifyIntegrity}
                >
                  {isVerifyingIntegrity ? "Recalculando hashes..." : "Verificar Registros Firmados"}
                </button>
                {integrityMessage && (
                  <span className="text-sm font-semibold text-emerald-600 bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/20">
                    {integrityMessage}
                  </span>
                )}
              </div>
            </div>

            {/* Diagnóstico (solo conteos y bytes, sin datos de pacientes) */}
            {(exportDiag || testResult) && (
              <div className="mt-4 rounded-xl border border-border bg-card p-4 text-xs">
                <h4 className="font-bold text-foreground mb-2 flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-600" />
                  Diagnóstico Criptográfico y Estructural (Sin Datos de Pacientes)
                </h4>
                {(() => {
                  const d = exportDiag || testResult?.diagnostics;
                  if (!d) return null;
                  return (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-muted-foreground">
                      <div className="p-2 rounded-lg bg-muted/50">
                        <span className="block text-[11px]">Total Registros:</span>
                        <b className="text-foreground text-sm">{d.totalRecords}</b>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/50">
                        <span className="block text-[11px]">Validación de UUID:</span>
                        <b className={`text-sm ${d.allIdsAreUuid ? "text-emerald-600" : "text-destructive"}`}>
                          {d.allIdsAreUuid ? "100% UUID v4 válidos" : `${d.invalidIdCount} IDs inválidos`}
                        </b>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/50">
                        <span className="block text-[11px]">Doc. Más Pesado:</span>
                        <b className="text-foreground text-sm">{d.maxDocBytes.toLocaleString()} bytes ({d.maxDocTable})</b>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/50">
                        <span className="block text-[11px]">% del Límite de 1 MiB:</span>
                        <b className="text-foreground text-sm">{d.maxDocPctOf1MiB}</b>
                      </div>
                    </div>
                  );
                })()}

                {testResult && (
                  <div className="mt-3 pt-3 border-t border-border space-y-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <div className="flex items-center gap-2">
                      <FileCheck className="size-4 shrink-0" />
                      <span>
                        Prueba en memoria completada: {testResult.totalVerifiedRecords} registros verificados en {Object.keys(testResult.verifiedTableCounts).length} tablas.
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground pl-6">
                      Paridad con base viva (solo lectura): <b>{testResult.liveParity.matchedHashes}/{testResult.liveParity.totalLiveCompared}</b> hashes coinciden exactamente ({testResult.liveParity.parity100Pct ? "100% de coincidencia" : "Discrepancia detectada"}). La base "fisiogestion" permaneció intacta.
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SECCIÓN 2: GOOGLE DRIVE (Módulo preexistente en transición) */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <h3 className="mb-2 font-bold">Cuenta de Google Drive</h3>
          {!cid && (
            <p className="mb-2 text-sm text-destructive">
              Falta el ID de cliente de Google. <Link to="/configuracion" className="underline">Configúrelo aquí</Link>.
            </p>
          )}
          {email ? (
            <div className="flex items-center gap-2">
              <span className="text-sm">Conectada: <b>{email}</b></span>
              <button className="btn-ghost btn-sm" onClick={() => { signOut(); setEmail(""); }}>Cerrar sesión</button>
            </div>
          ) : (
            <button
              className="btn-outline"
              disabled={!cid}
              onClick={async () => {
                try {
                  setEmail(await signIn());
                  toast.success("Sesión iniciada");
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }}
            >
              <img src="https://www.google.com/favicon.ico" alt="" width={16} height={16} /> Iniciar sesión con Google
            </button>
          )}
        </div>
        <div className="card">
          <h3 className="mb-2 font-bold">Estado de Respaldo en Drive</h3>
          <p className="mb-3 text-sm">
            Respaldo en Drive: {last ? `Actualizado ${fDateTime(last)}` : "Aún no hay respaldos"}
          </p>
          <BackupIndicator />
          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <AlertTriangle className="size-3.5 text-amber-500 shrink-0" />
            <span>Este módulo se mantendrá hasta que se complete la migración y verificación a Firestore.</span>
          </div>
        </div>
      </div>
    </>
  );
}
