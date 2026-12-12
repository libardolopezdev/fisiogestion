import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, FileText, MessageCircle, Settings, CloudUpload, LogOut } from "lucide-react";
import { toast } from "sonner";
import { PageTitle } from "@/components/AppShell";
import { useAuth, getUserDisplayName, getUserInitials } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const Route = createFileRoute("/mas")({
  head: () => ({
    meta: [
      { title: "Más opciones — FisioGestión" },
      { name: "description", content: "Agenda, historias, plantillas, configuración y respaldo." },
      { property: "og:title", content: "Más opciones — FisioGestión" },
      { property: "og:description", content: "Agenda, historias, plantillas, configuración y respaldo." },
    ],
  }),
  component: Mas,
});

const ITEMS = [
  { to: "/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/historias", label: "Historias Clínicas", icon: FileText },
  { to: "/plantillas", label: "Plantillas WhatsApp", icon: MessageCircle },
  { to: "/configuracion", label: "Configuración", icon: Settings },
  { to: "/respaldo", label: "Copias de seguridad", icon: CloudUpload },
] as const;

function Mas() {
  const { user, logout } = useAuth();

  return (
    <>
      <PageTitle title="Más opciones" />

      {/* User profile card */}
      <div className="card mb-4 flex items-center justify-between p-4">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="size-11 shrink-0">
            {user?.picture && <AvatarImage src={user.picture} alt={getUserDisplayName(user?.name)} />}
            <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm">
              {getUserInitials(user?.name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate text-foreground">{getUserDisplayName(user?.name)}</h3>
            <p className="text-xs truncate text-muted-foreground">{user?.email || "Sin correo"}</p>
          </div>
        </div>
        <button
          onClick={() => {
            logout();
            toast.info("Sesión finalizada");
          }}
          className="btn-outline btn-sm text-destructive hover:bg-destructive/10 border-destructive/30"
        >
          <LogOut className="size-3.5" /> Salir
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {ITEMS.map((i) => (
          <Link key={i.to} to={i.to} className="card flex flex-col items-center gap-2 py-6 text-sm font-bold hover:border-primary/50 transition-all">
            <i.icon className="size-6 text-primary" /> {i.label}
          </Link>
        ))}
      </div>
    </>
  );
}
