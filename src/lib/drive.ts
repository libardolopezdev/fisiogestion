/**
 * Módulo Google Drive legado (Fase 0):
 * RETIRADO en favor del almacenamiento cliente cifrado E2EE en Firestore
 * y el sistema de respaldo fuera de línea .fgenc (PBKDF2 >= 600.000 iters).
 * Mantiene stubs seguros sin dependencias rotas para compatibilidad hacia atrás.
 */

export const getClientId = (): string => {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("fg_google_client_id") || "";
};

export const setClientId = (id: string): void => {
  if (typeof window === "undefined") return;
  localStorage.setItem("fg_google_client_id", id);
};

export const getAccountEmail = (): string => {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("fg_google_email") || "";
};

export const getLastBackup = (): string => {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("fg_ultimo_respaldo_fgenc") || "";
};

export const isSignedIn = (): boolean => false;

export async function signIn(): Promise<string> {
  return "";
}

export function signOut(): void {}

export async function backupNow(): Promise<string> {
  return "";
}

export async function restoreBackup(): Promise<void> {}
