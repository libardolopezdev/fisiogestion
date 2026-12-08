import { useEffect, useState } from "react";
import { purgeAllDrafts, destroyDraftSessionKey } from "./draftSecurity";
import {
  auth,
  loginWithGoogleFirebase,
  loginWithEmailFirebase,
  logoutFirebase,
  onAuthStateChanged,
  isFirebaseConfigError,
  firebaseConfigErrorMessage,
  User,
} from "./firebase";
import { initCryptoSession, clearCryptoSession, getCryptoSessionState, CryptoSessionState } from "./cryptoSession";

export interface AuthUser {
  uid: string;
  email: string;
  name: string;
  picture?: string;
  sub?: string;
  isLocalGuest?: boolean;
  loggedAt?: string;
}

const AUTH_STORAGE_KEY = "fg_auth_user";

export function getUserDisplayName(name?: string): string {
  if (!name) return "Ft. Camila Suárez";
  return name.replace(/Dra\.\s*Camila/gi, "Ft. Camila");
}

export function getUserInitials(name?: string): string {
  const display = getUserDisplayName(name);
  const clean = display.replace(/^(Ft\.|Dra\.|Dr\.)\s*/i, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const p0 = parts[0];
  const p1 = parts[1];
  if (p0 && p1) return (p0.charAt(0) + p1.charAt(0)).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || "CS";
}

// Un solo lugar arma el AuthUser a partir del usuario de Firebase, sin importar
// si entró con Google o con correo.
function toAuthUser(fbUser: User): AuthUser {
  return {
    uid: fbUser.uid,
    email: fbUser.email || "",
    name: getUserDisplayName(fbUser.displayName || fbUser.email?.split("@")[0] || "Usuario"),
    picture: fbUser.photoURL || "",
    isLocalGuest: false,
    loggedAt: new Date().toISOString(),
  };
}

// Traduce los códigos de error de Firebase Auth a mensajes que entienda
// cualquier persona, no solo un desarrollador.
export function describeAuthError(code?: string): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "El correo o la contraseña no son correctos.";
    case "auth/invalid-email":
      return "Ese correo no tiene un formato válido.";
    case "auth/user-disabled":
      return "Esta cuenta fue deshabilitada. Comunícate con el administrador.";
    case "auth/too-many-requests":
      return "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo.";
    case "auth/network-request-failed":
      return "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.";
    default:
      return "No se pudo iniciar sesión. Inténtalo de nuevo.";
  }
}

export function isGuestAccessAllowed(): boolean {
  return Boolean(
    import.meta.env.DEV === true &&
    import.meta.env["VITE_USE_FIREBASE_EMULATOR"] === "true" &&
    !isFirebaseConfigError
  );
}

export function getAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const str = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!str) return null;
  try {
    const u = JSON.parse(str) as AuthUser;
    if (u?.isLocalGuest && !isGuestAccessAllowed()) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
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

export function setAuthUserLocal(user: AuthUser | null): void {
  if (typeof window === "undefined") return;
  if (user) {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }
  window.dispatchEvent(new Event("fg-auth-changed"));
}

export function signInAsGuest(): AuthUser {
  if (!isGuestAccessAllowed()) {
    throw new Error(
      "El acceso local de prueba (guest) está deshabilitado en producción o sin emulador activo."
    );
  }
  const user: AuthUser = {
    uid: "dev-fisiogestion-owner-uid",
    email: "camila.suarez@fisiogestion.local",
    name: "Ft. Camila Suárez",
    isLocalGuest: true,
    loggedAt: new Date().toISOString(),
  };
  setAuthUserLocal(user);
  initCryptoSession(user.uid).catch(console.error);
  return user;
}

export async function signOut(): Promise<void> {
  clearCryptoSession();
  destroyDraftSessionKey();
  purgeAllDrafts();

  try {
    await logoutFirebase();
  } catch {
    // Modo offline
  }

  setAuthUserLocal(null);
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(() => getAuthUser());
  const [cryptoState, setCryptoState] = useState<CryptoSessionState>(() => getCryptoSessionState());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const sync = () => {
      setUser(getAuthUser());
      setCryptoState(getCryptoSessionState());
    };
    window.addEventListener("fg-auth-changed", sync);
    window.addEventListener("fg-crypto-state-changed", sync);
    window.addEventListener("storage", sync);

    // Escuchar cambios de Firebase Auth
    const unsub = onAuthStateChanged(auth, async (fbUser: User | null) => {
      if (fbUser) {
        const u = toAuthUser(fbUser);
        setAuthUserLocal(u);
        setUser(u);
        await initCryptoSession(fbUser.uid);
      } else {
        const current = getAuthUser();
        if (!current?.isLocalGuest) {
          setAuthUserLocal(null);
          setUser(null);
        }
      }
      setCryptoState(getCryptoSessionState());
    });

    return () => {
      window.removeEventListener("fg-auth-changed", sync);
      window.removeEventListener("fg-crypto-state-changed", sync);
      window.removeEventListener("storage", sync);
      unsub();
    };
  }, []);

  const loginWithGoogle = async () => {
    if (isFirebaseConfigError) {
      throw new Error(firebaseConfigErrorMessage!);
    }
    setLoading(true);
    try {
      const fbUser = await loginWithGoogleFirebase();
      const u = toAuthUser(fbUser);
      setAuthUserLocal(u);
      setUser(u);
      await initCryptoSession(fbUser.uid);
      setCryptoState(getCryptoSessionState());
      return u;
    } finally {
      setLoading(false);
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    if (isFirebaseConfigError) {
      throw new Error(firebaseConfigErrorMessage!);
    }
    setLoading(true);
    try {
      const fbUser = await loginWithEmailFirebase(email, password);
      const u = toAuthUser(fbUser);
      setAuthUserLocal(u);
      setUser(u);
      await initCryptoSession(fbUser.uid);
      setCryptoState(getCryptoSessionState());
      return u;
    } finally {
      setLoading(false);
    }
  };

  const loginAsGuest = () => {
    if (!isGuestAccessAllowed()) {
      return null;
    }
    const u = signInAsGuest();
    setUser(u);
    return u;
  };

  const logout = async () => {
    await signOut();
    setUser(null);
  };

  return {
    user,
    isAuthenticated: !!user,
    cryptoState,
    loading,
    firebaseConfigError: firebaseConfigErrorMessage,
    isGuestAllowed: isGuestAccessAllowed(),
    loginWithGoogle,
    loginWithEmail,
    loginAsGuest,
    logout,
  };
}
