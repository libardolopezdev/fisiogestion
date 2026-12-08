import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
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

export function evaluateFirebaseConfig(target: string, config: typeof realConfig) {
  const isReal = target.toLowerCase() === "real";
  const isConfigured = Boolean(
    config.apiKey &&
    config.projectId &&
    config.apiKey.trim().length > 0 &&
    config.projectId.trim().length > 0
  );
  const isConfigError = isReal && !isConfigured;
  const configErrorMessage = isConfigError
    ? "Configuración de Firebase incompleta: Se solicitó el entorno 'real' (VITE_FIREBASE_TARGET=real), pero las variables reales (VITE_FIREBASE_REAL_*) no están configuradas en el entorno. Por seguridad estricta, la aplicación no utilizará el entorno de desarrollo ('dev')."
    : null;
  const targetOutput: "dev" | "real" = isReal ? "real" : "dev";

  return {
    isReal,
    isConfigured,
    isConfigError,
    configErrorMessage,
    activeTarget: targetOutput,
  };
}

// Destino seleccionado por variable de entorno: 'real' o 'dev' (predeterminado)
export const requestedTarget = (env["VITE_FIREBASE_TARGET"] || "dev").toLowerCase();

const evaluation = evaluateFirebaseConfig(requestedTarget, realConfig);
export const isRealConfigured = evaluation.isConfigured;
export const isFirebaseConfigError = evaluation.isConfigError;
export const firebaseConfigErrorMessage: string | null = evaluation.configErrorMessage;
export const activeFirebaseTarget: "dev" | "real" = evaluation.activeTarget;

export const firebaseConfig = activeFirebaseTarget === "real"
  ? (isRealConfigured
      ? realConfig
      : {
          apiKey: "missing-real-api-key",
          authDomain: "missing-real-auth-domain",
          projectId: "missing-real-project-id",
          storageBucket: "missing-real-storage-bucket",
          messagingSenderId: "0000000000",
          appId: "1:0000000000:web:00000000000000000000",
        })
  : devConfig;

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
  if (isFirebaseConfigError) {
    throw new Error(firebaseConfigErrorMessage!);
  }
  return _customFirestore || firestore;
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export async function loginWithGoogleFirebase(): Promise<User> {
  if (isFirebaseConfigError) {
    throw new Error(firebaseConfigErrorMessage!);
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

// Ingreso con correo y contraseña. El registro no se expone en la aplicación:
// las cuentas se crean desde la consola de Firebase y la autorización real
// la sigue dando la lista de UID en firestore.rules.
export async function loginWithEmailFirebase(email: string, password: string): Promise<User> {
  if (isFirebaseConfigError) {
    throw new Error(firebaseConfigErrorMessage!);
  }
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function logoutFirebase(): Promise<void> {
  await firebaseSignOut(auth);
}

export { onAuthStateChanged, type User };
