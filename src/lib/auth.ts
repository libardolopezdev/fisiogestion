import { useEffect, useState } from "react";
import { purgeAllDrafts, destroyDraftSessionKey } from "./draftSecurity";

export interface AuthUser {
  email: string;
  name: string;
  picture?: string;
  sub?: string;
  isLocalGuest?: boolean;
  loggedAt?: string;
}

const AUTH_STORAGE_KEY = "fg_auth_user";
const TOKEN_STORAGE_KEY = "fg_google_token";
const TOKEN_EXP_STORAGE_KEY = "fg_google_token_exp";

declare global {
  interface Window {
    google?: any;
  }
}

export function getClientId(): string {
  return (
    localStorage.getItem("fg_google_client_id") ||
    (typeof import.meta !== "undefined" && import.meta.env?.["VITE_GOOGLE_CLIENT_ID"]) ||
    ""
  );
}

export function setClientId(v: string) {
  localStorage.setItem("fg_google_client_id", v.trim());
  window.dispatchEvent(new Event("fg-auth-changed"));
}

export function getUserDisplayName(name?: string): string {
  if (!name) return "Ft. Camila Suárez";
  return name.replace(/Dra\.\s*Camila/gi, "Ft. Camila");
}

export function getUserInitials(name?: string): string {
  const display = getUserDisplayName(name);
  const clean = display.replace(/^(Ft\.|Dra\.|Dr\.)\s*/i, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || "CS";
}

export function getAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const str = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!str) return null;
  try {
    const u = JSON.parse(str) as AuthUser;
    if (u && typeof u.name === "string" && /Dra\.\s*Camila/i.test(u.name)) {
      u.name = u.name.replace(/Dra\.\s*Camila/gi, "Ft. Camila");
      try {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(u));
      } catch {}
    }
    return u;
  } catch {
    return null;
  }
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  const exp = Number(localStorage.getItem(TOKEN_EXP_STORAGE_KEY) || 0);
  if (exp && Date.now() > exp) {
    return null;
  }
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function loadGis(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const existing = document.getElementById("google-gis-script");
    if (existing) {
      existing.addEventListener("load", () => res());
      existing.addEventListener("error", () => rej(new Error("No se pudo cargar Google Identity Services")));
      return;
    }
    const s = document.createElement("script");
    s.id = "google-gis-script";
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = () => res();
    s.onerror = () =>
      rej(new Error("No se pudo cargar Google Identity Services. Verifique su conexión o bloqueadores de anuncios."));
    document.head.appendChild(s);
  });
}

export async function signInWithGoogle(): Promise<AuthUser> {
  const clientId = getClientId();
  if (!clientId) {
    throw new Error("No hay un ID de cliente de Google configurado. Ingréselo en el formulario inferior.");
  }
  await loadGis();

  return new Promise<AuthUser>((resolve, reject) => {
    let settled = false;
    try {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope:
          "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile openid",
        callback: async (resp: any) => {
          if (settled) return;
          if (resp.error) {
            settled = true;
            return reject(new Error(resp.error_description || resp.error || "Inicio de sesión cancelado"));
          }
          try {
            const token = resp.access_token;
            const expiresIn = Number(resp.expires_in || 3600);
            const expiresAt = Date.now() + (expiresIn - 60) * 1000;

            const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) {
              throw new Error("Google devolvió error al consultar el perfil de usuario");
            }
            const info = await res.json();

            const user: AuthUser = {
              email: info.email || "",
              name: info.name || info.given_name || info.email?.split("@")[0] || "Usuario",
              picture: info.picture || "",
              sub: info.sub || "",
              isLocalGuest: false,
              loggedAt: new Date().toISOString(),
            };

            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
            localStorage.setItem("fg_google_email", user.email);
            localStorage.setItem(TOKEN_STORAGE_KEY, token);
            localStorage.setItem(TOKEN_EXP_STORAGE_KEY, String(expiresAt));

            window.dispatchEvent(new Event("fg-auth-changed"));
            settled = true;
            resolve(user);
          } catch (e) {
            settled = true;
            reject(e as Error);
          }
        },
      });

      client.requestAccessToken({ prompt: "consent" });
    } catch (e) {
      settled = true;
      reject(new Error("No se pudo iniciar el flujo de Google OAuth: " + (e as Error).message));
    }
  });
}

export function signInAsGuest(): AuthUser {
  const user: AuthUser = {
    email: "camila.suarez@fisiogestion.local",
    name: "Ft. Camila Suárez",
    isLocalGuest: true,
    loggedAt: new Date().toISOString(),
  };
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("fg-auth-changed"));
  return user;
}

export function signOut(): void {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {
      // Ignorar fallo de revocación si ya expiró
    }
  }
  // Destruir clave de sesión y purgar borradores cifrados de evaluación
  destroyDraftSessionKey();
  purgeAllDrafts();

  localStorage.removeItem(AUTH_STORAGE_KEY);
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_EXP_STORAGE_KEY);
  localStorage.removeItem("fg_google_email");
  window.dispatchEvent(new Event("fg-auth-changed"));
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(() => getAuthUser());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const sync = () => setUser(getAuthUser());
    window.addEventListener("fg-auth-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("fg-auth-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const loginWithGoogle = async () => {
    setLoading(true);
    try {
      const u = await signInWithGoogle();
      setUser(u);
      return u;
    } finally {
      setLoading(false);
    }
  };

  const loginAsGuest = () => {
    const u = signInAsGuest();
    setUser(u);
    return u;
  };

  const logout = () => {
    signOut();
    setUser(null);
  };

  return {
    user,
    isAuthenticated: !!user,
    loading,
    loginWithGoogle,
    loginAsGuest,
    logout,
    clientId: getClientId(),
    setClientId,
  };
}
