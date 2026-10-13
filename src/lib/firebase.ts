import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  type Firestore,
} from "firebase/firestore";

const env = import.meta.env as Record<string, string | undefined>;

// 1. Configuración de Desarrollo (fisiogestion-dev-2592d o emulador local)
export const devConfig = {
  apiKey: env["VITE_FIREBASE_DEV_API_KEY"] || env["VITE_FIREBASE_API_KEY"] || "AIzaSyDevPlaceholderKeyForDev2592d",
  authDomain: env["VITE_FIREBASE_DEV_AUTH_DOMAIN"] || env["VITE_FIREBASE_AUTH_DOMAIN"] || "fisiogestion-dev-2592d.firebaseapp.com",
  projectId: env["VITE_FIREBASE_DEV_PROJECT_ID"] || env["VITE_FIREBASE_PROJECT_ID"] || "fisiogestion-dev-2592d",
  storageBucket: env["VITE_FIREBASE_DEV_STORAGE_BUCKET"] || env["VITE_FIREBASE_STORAGE_BUCKET"] || "fisiogestion-dev-2592d.firebasestorage.app",
  messagingSenderId: env["VITE_FIREBASE_DEV_MESSAGING_SENDER_ID"] || env["VITE_FIREBASE_MESSAGING_SENDER_ID"] || "1029384756",
  appId: env["VITE_FIREBASE_DEV_APP_ID"] || env["VITE_FIREBASE_APP_ID"] || "1:1029384756:web:a1b2c3d4e5f6g7h8i9j0",
};

// 2. Configuración del Proyecto Real (Producción) - Puede quedar vacía por completo
export const realConfig = {
  apiKey: env["VITE_FIREBASE_REAL_API_KEY"] || "",
  authDomain: env["VITE_FIREBASE_REAL_AUTH_DOMAIN"] || "",
  projectId: env["VITE_FIREBASE_REAL_PROJECT_ID"] || "",
  storageBucket: env["VITE_FIREBASE_REAL_STORAGE_BUCKET"] || "",
  messagingSenderId: env["VITE_FIREBASE_REAL_MESSAGING_SENDER_ID"] || "",
  appId: env["VITE_FIREBASE_REAL_APP_ID"] || "",
};

// Verificación de si la configuración real está provista
export const isRealConfigured = Boolean(
  realConfig.apiKey &&
  realConfig.projectId &&
  realConfig.apiKey.trim().length > 0 &&
  realConfig.projectId.trim().length > 0
);

// Destino seleccionado por variable de entorno: 'real' o 'dev' (predeterminado)
const requestedTarget = (env["VITE_FIREBASE_TARGET"] || "dev").toLowerCase();

// Si se solicita 'real' pero sus variables están vacías, hace fallback seguro a 'dev'
export const activeFirebaseTarget: "dev" | "real" =
  requestedTarget === "real" && isRealConfigured ? "real" : "dev";

export const firebaseConfig = activeFirebaseTarget === "real" ? realConfig : devConfig;

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const firestore: Firestore = getFirestore(app);

// Conectar con el emulador de Firestore si está configurado en el entorno
if (env["VITE_USE_FIREBASE_EMULATOR"] === "true") {
  try {
    connectFirestoreEmulator(firestore, "127.0.0.1", 8088);
  } catch {
    // Evitar error si ya fue conectado
  }
}

let _customFirestore: Firestore | null = null;
export function setFirestoreInstance(f: any): void {
  _customFirestore = f;
}
export function getFirestoreInstance(): Firestore {
  return _customFirestore || firestore;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function loginWithGoogleFirebase(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function logoutFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

export { onAuthStateChanged, type User };
