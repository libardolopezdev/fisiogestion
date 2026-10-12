import { useState } from "react";
import { ShieldCheck, Lock, Cloud, KeyRound, Sparkles, AlertCircle, HelpCircle, CheckCircle2, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";

export function LoginScreen() {
  const { clientId, setClientId, loginWithGoogle, loginAsGuest, loading } = useAuth();
  const [customCid, setCustomCid] = useState(clientId);
  const [showConfig, setShowConfig] = useState(!clientId);
  const [showHelp, setShowHelp] = useState(false);

  const handleGoogleLogin = async () => {
    if (!clientId) {
      toast.error("Por favor ingresa primero tu ID de Cliente de Google OAuth.");
      setShowConfig(true);
      return;
    }
    try {
      const user = await loginWithGoogle();
      toast.success(`Bienvenida, ${user.name || user.email}`);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo iniciar sesión con Google");
    }
  };

  const handleSaveCid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customCid.trim()) {
      toast.error("El ID de cliente no puede estar vacío.");
      return;
    }
    setClientId(customCid.trim());
    toast.success("ID de Google guardado correctamente");
  };

  const handleGuestLogin = () => {
    const user = loginAsGuest();
    toast.info(`Acceso local concedido: ${user.name}`);
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-background via-muted/40 to-primary-soft/30 overflow-hidden">
      {/* Background decorative light blobs */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-96 h-96 rounded-full bg-accent/20 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md">
        {/* Main Login Card */}
        <div className="card p-7 sm:p-9 border border-border/80 shadow-2xl backdrop-blur-sm bg-card/95">
          {/* Clinic Brand Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center p-3 mb-4 rounded-2xl bg-primary/10 border border-primary/20 shadow-sm">
              <img
                src="/icon-192.png"
                alt="FisioGestión"
                className="w-14 h-14 rounded-xl object-contain shadow-sm"
              />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              FisioGestión
            </h1>
            <p className="text-sm font-semibold text-primary mt-0.5">
              Ft. Camila Suárez · Fisioterapeuta
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Plataforma de Historias Clínicas, Agenda y Pagos
            </p>
          </div>

          {/* Action: Google Sign In */}
          <div className="space-y-4">
            <button
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl border border-border bg-card hover:bg-muted/70 active:scale-[0.99] transition-all font-semibold text-sm text-foreground shadow-sm hover:shadow group cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="size-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  <span>Conectando con Google...</span>
                </div>
              ) : (
                <>
                  <svg className="size-5 shrink-0 transition-transform group-hover:scale-105" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Iniciar sesión con Gmail</span>
                </>
              )}
            </button>

            {/* Quick Guest / Offline access for demo/testing */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleGuestLogin}
                className="w-full text-xs text-muted-foreground hover:text-foreground py-1.5 transition-colors text-center inline-flex items-center justify-center gap-1.5 group"
              >
                <span>Acceder en modo local (sin Google)</span>
                <ArrowRight className="size-3 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
          </div>

          {/* Privacy & Security Features */}
          <div className="mt-7 pt-6 border-t border-border/70 space-y-2.5">
            <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-primary shrink-0 mt-0.5" />
              <span>
                <b>Cifrado AES de grado médico:</b> Tus expedientes clínicos están cifrados localmente en este navegador.
              </span>
            </div>
            <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
              <Cloud className="size-4 text-primary shrink-0 mt-0.5" />
              <span>
                <b>Google Drive:</b> Copias de seguridad automáticas directo a tu cuenta de Google sin servidores intermedios.
              </span>
            </div>
          </div>

          {/* Google OAuth Configuration Accordion / Section */}
          <div className="mt-6 pt-5 border-t border-border/70">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                <KeyRound className="size-3.5" />
                Configuración OAuth de Google
              </span>
              <button
                type="button"
                onClick={() => setShowConfig(!showConfig)}
                className="text-primary hover:underline font-medium"
              >
                {showConfig ? "Ocultar" : clientId ? "Ver ID" : "Configurar ID"}
              </button>
            </div>

            {showConfig && (
              <div className="mt-3 p-3.5 rounded-xl bg-muted/60 border border-border/70 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">ID de Cliente (Web App)</span>
                  <button
                    type="button"
                    onClick={() => setShowHelp(!showHelp)}
                    className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                  >
                    <HelpCircle className="size-3" /> ¿Cómo obtenerlo?
                  </button>
                </div>

                {showHelp && (
                  <div className="p-3 text-[11px] leading-relaxed rounded-lg bg-card border border-border/60 text-muted-foreground space-y-1.5">
                    <p className="font-semibold text-foreground">Pasos en Google Cloud Console (100% gratis):</p>
                    <ol className="list-decimal pl-4 space-y-1">
                      <li>Crea un proyecto en <a href="https://console.cloud.google.com" target="_blank" rel="noreferrer" className="text-primary underline">console.cloud.google.com</a>.</li>
                      <li>En <b>Credenciales</b>, pulsa <b>Crear credenciales → ID de cliente de OAuth</b>.</li>
                      <li>Selecciona tipo <b>Aplicación web</b>.</li>
                      <li>En <b>Orígenes de JavaScript autorizados</b>, añade:
                        <code className="block mt-0.5 px-1.5 py-0.5 rounded bg-muted font-mono text-[10px] text-foreground">http://localhost:8080</code>
                      </li>
                      <li>Copia el ID resultante y pégalo aquí abajo.</li>
                    </ol>
                  </div>
                )}

                <form onSubmit={handleSaveCid} className="space-y-2">
                  <input
                    type="text"
                    value={customCid}
                    onChange={(e) => setCustomCid(e.target.value)}
                    placeholder="xxxx.apps.googleusercontent.com"
                    className="input text-xs font-mono h-9"
                  />
                  <div className="flex items-center justify-between gap-2">
                    {clientId ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-success">
                        <CheckCircle2 className="size-3" /> Configurado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-warning">
                        <AlertCircle className="size-3" /> Requerido para login Google
                      </span>
                    )}
                    <button type="submit" className="btn-primary btn-sm h-8 text-xs">
                      Guardar ID
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Footer info */}
        <div className="text-center mt-4">
          <p className="text-[11px] text-muted-foreground">
            FisioGestión &copy; {new Date().getFullYear()} · Seguro, privado y sin costes de servidores
          </p>
        </div>
      </div>
    </div>
  );
}
