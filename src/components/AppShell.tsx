import { Link, useNavigate } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  CalendarDays, Users, FileText, Wallet, MessageCircle, Settings, CloudUpload, Plus, Search, Sun, Menu, Cloud, RotateCcw, LogOut, Lock, Copy, ShieldCheck,
} from "lucide-react";
import { Toaster, toast } from "sonner";
import { NewAppointmentDialog } from "./NewAppointmentDialog";
import { LoginScreen } from "./LoginScreen";
import { useAuth, getUserDisplayName, getUserInitials } from "@/lib/auth";
import { backupNow, getLastBackup, restoreBackup } from "@/lib/drive";
import { requestPersistentStorage } from "@/lib/phase0Backup";
import { lockCryptoSession } from "@/lib/cryptoSession";
import { fDateTime } from "@/lib/format";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const ApptCtx = createContext<(patientId?: string) => void>(() => {});
export const useNewAppt = () => useContext(ApptCtx);

const SIDEBAR = [
  { to: "/", label: "Hoy", icon: Sun },
  { to: "/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/pacientes", label: "Pacientes", icon: Users },
  { to: "/historias", label: "Historias Clínicas", icon: FileText },
  { to: "/pagos", label: "Pagos", icon: Wallet },
  { to: "/plantillas", label: "Plantillas WhatsApp", icon: MessageCircle },
  { to: "/configuracion", label: "Configuración", icon: Settings },
  { to: "/respaldo", label: "Respaldo Drive", icon: CloudUpload },
] as const;
const BOTTOM = [
  { to: "/", label: "Hoy", icon: Sun },
  { to: "/pacientes", label: "Pacientes", icon: Users },
  { to: "/pagos", label: "Pagos", icon: Wallet },
  { to: "/mas", label: "Más", icon: Menu },
] as const;

export function BackupIndicator({ compact }: { compact?: boolean }) {
  const [last, setLast] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const up = () => setLast(getLastBackup());
    up();
    window.addEventListener("fg-backup", up);
    return () => window.removeEventListener("fg-backup", up);
  }, []);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="hidden md:inline-flex items-center gap-1.5 text-muted-foreground">
        <Cloud className="size-4 text-primary" />
        Respaldo en Drive: {last ? `Actualizado ${fDateTime(last)}` : "Sin respaldo"}
      </span>
      <button className="btn-outline btn-sm" disabled={busy} onClick={() => run(backupNow, "Respaldo guardado en Drive")}>
        <CloudUpload className="size-4" /> {compact ? "" : "Respaldar Ahora"}
      </button>
      <button
        className="btn-ghost btn-sm hidden sm:inline-flex"
        disabled={busy}
        onClick={() => confirm("¿Restaurar la copia de Drive? Reemplaza los datos de este dispositivo.") && run(restoreBackup, "Copia restaurada")}
      >
        <RotateCcw className="size-4" /> Restaurar Copia
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, cryptoState, logout } = useAuth();
  const userName = getUserDisplayName(user?.name);
  const userInitials = getUserInitials(user?.name);
  const [open, setOpen] = useState(false);
  const [presetPatient, setPresetPatient] = useState<string | undefined>();
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const openAppt = (pid?: string) => { setPresetPatient(pid); setOpen(true); };

  // Solicitar almacenamiento persistente al abrir la app
  useEffect(() => {
    requestPersistentStorage();
  }, []);

  // Bloqueo de bóveda por inactividad (20 minutos)
  useEffect(() => {
    if (!isAuthenticated || cryptoState.isLocked) return;
    const INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000;
    let timer: NodeJS.Timeout;

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        lockCryptoSession();
        toast.warning("Bóveda clínica bloqueada por inactividad (20 min). Ingrese su contraseña para desbloquear.");
      }, INACTIVITY_TIMEOUT_MS);
    };

    const events = ["mousedown", "mousemove", "keydown", "scroll", "touchstart", "click"];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [isAuthenticated, cryptoState.isLocked]);

  if (!isAuthenticated || cryptoState.isLocked) {
    return (
      <>
        <LoginScreen />
        <Toaster richColors position="top-center" />
      </>
    );
  }

  return (
    <ApptCtx.Provider value={openAppt}>
      <div className="min-h-screen md:pl-64">
        <aside className="hidden md:flex fixed inset-y-0 left-0 w-64 flex-col gap-1 border-r border-border bg-sidebar p-4">
          <Link to="/" className="flex items-center gap-2 px-2 pb-4">
            <img src="/icon-192.png" alt="" width={36} height={36} className="rounded-xl" />
            <div>
              <div className="font-display text-lg font-extrabold leading-none">FisioGestión</div>
              <div className="text-xs text-muted-foreground">Ft. Camila Suárez</div>
            </div>
          </Link>
          <button className="btn-primary mb-3" onClick={() => openAppt()}><Plus className="size-4" /> Nueva Cita</button>
          <div className="flex-1 space-y-1 overflow-y-auto">
            {SIDEBAR.map((i) => (
              <Link key={i.to} to={i.to} className="nav-link" activeProps={{ className: "nav-link-active" }} activeOptions={{ exact: i.to === "/" }}>
                <i.icon className="size-4" /> {i.label}
              </Link>
            ))}
          </div>

          {/* User Profile, Lock & Logout at bottom of sidebar */}
          <div className="mt-auto pt-3 border-t border-border flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Avatar className="size-8 shrink-0">
                  {user?.picture && <AvatarImage src={user.picture} alt={userName} />}
                  <AvatarFallback className="bg-primary/10 text-primary font-bold text-xs">
                    {userInitials}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate text-foreground">{userName}</div>
                  <div className="text-[11px] truncate text-muted-foreground">{user?.email}</div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title="Bloquear bóveda clínica"
                  aria-label="Bloquear bóveda"
                  onClick={() => {
                    lockCryptoSession();
                    toast.info("Bóveda clínica bloqueada");
                  }}
                  className="btn-ghost p-1.5 h-8 w-8 rounded-lg text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                >
                  <Lock className="size-4" />
                </button>
                <button
                  type="button"
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  onClick={() => {
                    logout();
                    toast.info("Sesión cerrada");
                  }}
                  className="btn-ghost p-1.5 h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive"
                >
                  <LogOut className="size-4" />
                </button>
              </div>
            </div>
            {user?.uid && (
              <button
                type="button"
                title="Copiar UID de Firebase para firestore.rules"
                onClick={() => {
                  navigator.clipboard.writeText(user.uid);
                  toast.success(`UID copiado (${user.uid}). Pégalo en isOwner() de firestore.rules.`);
                }}
                className="flex items-center justify-between w-full px-2 py-1 rounded bg-muted/50 hover:bg-muted text-[10px] font-mono text-muted-foreground transition-colors border border-border/50 text-left"
              >
                <span className="flex items-center gap-1 truncate">
                  <ShieldCheck className="size-3 text-emerald-600 shrink-0" />
                  <span className="truncate">UID: {user.uid}</span>
                </span>
                <Copy className="size-3 shrink-0 ml-1 opacity-70" />
              </button>
            )}
          </div>
        </aside>

        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
          <Link to="/" className="md:hidden flex items-center gap-2">
            <img src="/icon-192.png" alt="" width={30} height={30} className="rounded-lg" />
            <span className="font-display font-extrabold">FisioGestión</span>
          </Link>
          <form
            className="relative hidden md:block flex-1 max-w-md"
            onSubmit={(e) => { e.preventDefault(); navigate({ to: "/pacientes", search: { q } }); }}
          >
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input className="input pl-9" placeholder="Buscar paciente por nombre, documento o teléfono…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
          <div className="ml-auto flex items-center gap-2">
            {user?.uid && (
              <button
                type="button"
                title="Copiar UID de Firebase para firestore.rules"
                onClick={() => {
                  navigator.clipboard.writeText(user.uid);
                  toast.success(`UID copiado (${user.uid}). Pégalo en isOwner() de firestore.rules.`);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-muted/60 hover:bg-muted text-muted-foreground border border-border transition-colors"
              >
                <ShieldCheck className="size-3 text-emerald-600" />
                <span>UID: {user.uid.slice(0, 8)}…</span>
                <Copy className="size-3" />
              </button>
            )}
            <button
              type="button"
              title="Bloquear bóveda clínica"
              aria-label="Bloquear bóveda"
              onClick={() => {
                lockCryptoSession();
                toast.info("Bóveda clínica bloqueada");
              }}
              className="btn-outline btn-sm gap-1.5 text-xs text-amber-700 border-amber-300 dark:border-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
            >
              <Lock className="size-3.5" />
              <span className="hidden md:inline">Bloquear Bóveda</span>
            </button>
            <BackupIndicator />
            <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-border">
              <Avatar className="size-7">
                {user?.picture && <AvatarImage src={user.picture} alt={userName} />}
                <AvatarFallback className="bg-primary/10 text-primary font-bold text-[10px]">
                  {userInitials}
                </AvatarFallback>
              </Avatar>
              <button
                type="button"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                onClick={() => {
                  logout();
                  toast.info("Sesión cerrada");
                }}
                className="btn-ghost p-1 h-7 w-7 rounded-md text-muted-foreground hover:text-destructive"
              >
                <LogOut className="size-3.5" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-4 pb-28 md:p-8">{children}</main>

        <button className="btn-primary md:hidden fixed bottom-20 right-4 z-30 h-14 w-14 rounded-full p-0" aria-label="Nueva Cita" onClick={() => openAppt()}>
          <Plus className="size-6" />
        </button>
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 border-t border-border bg-card">
          {BOTTOM.map((i) => (
            <Link key={i.to} to={i.to} className="flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold text-muted-foreground" activeProps={{ className: "text-primary" }} activeOptions={{ exact: i.to === "/" }}>
              <i.icon className="size-5" /> {i.label}
            </Link>
          ))}
        </nav>
      </div>
      <NewAppointmentDialog open={open} onClose={() => setOpen(false)} presetPatient={presetPatient} />
      <Toaster richColors position="top-center" />
    </ApptCtx.Provider>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold md:text-3xl">{title}</h1>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
  preventBackdropClose = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: "md" | "lg" | "xl" | "full";
  preventBackdropClose?: boolean;
}) {
  if (!open) return null;
  const maxWidth =
    size === "full"
      ? "max-w-6xl"
      : size === "xl"
        ? "max-w-5xl"
        : size === "lg"
          ? "max-w-3xl"
          : "max-w-2xl";

  const handleBackdropClick = () => {
    if (preventBackdropClose) {
      toast.info("Para cerrar el formulario usa el botón 'Cerrar' o 'Cancelar'. Tus datos no se perderán.");
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
      onClick={handleBackdropClick}
    >
      <div
        className={`card max-h-[94vh] w-full ${maxWidth} overflow-y-auto rounded-b-none sm:rounded-2xl p-5 sm:p-6 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-border/70 pb-3">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cerrar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
