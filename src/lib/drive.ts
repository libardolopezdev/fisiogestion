import { exportAll, importAll } from "./db";
import { getClientId, setClientId, getAuthToken, signInWithGoogle, signOut as authSignOut } from "./auth";

export { getClientId, setClientId };

const FILE_NAME = "fisiogestion-respaldo-cifrado.json";

export const isSignedIn = () => !!getAuthToken();
export const getAccountEmail = () => localStorage.getItem("fg_google_email") || "";
export const getLastBackup = () => localStorage.getItem("fg_ultimo_respaldo") || "";

export async function signIn(): Promise<string> {
  const user = await signInWithGoogle();
  return user.email;
}

export function signOut() {
  authSignOut();
}

async function ensureToken(): Promise<string> {
  const existing = getAuthToken();
  if (existing) return existing;
  await signIn();
  const token = getAuthToken();
  if (!token) throw new Error("No se pudo obtener el token de Google para la operación de Drive.");
  return token;
}

async function findFile(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,modifiedTime)`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`Drive respondió ${r.status}: ${await r.text()}`);
  const j = await r.json();
  return j.files?.[0]?.id ?? null;
}

export async function backupNow() {
  const token = await ensureToken();
  const dump = await exportAll(); // rows are already AES-encrypted
  const id = await findFile(token);
  const boundary = "fg" + Date.now();
  const meta = id ? {} : { name: FILE_NAME, mimeType: "application/json" };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(dump)}\r\n--${boundary}--`;
  const url = id
    ? `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=multipart`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;
  const r = await fetch(url, {
    method: id ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!r.ok) throw new Error(`Drive respondió ${r.status}: ${await r.text()}`);
  const now = new Date().toISOString();
  localStorage.setItem("fg_ultimo_respaldo", now);
  window.dispatchEvent(new Event("fg-backup"));
  return now;
}

export async function restoreBackup() {
  const token = await ensureToken();
  const id = await findFile(token);
  if (!id) throw new Error("No hay copias en su Google Drive.");
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) throw new Error(`Drive respondió ${r.status}: ${await r.text()}`);
  await importAll(await r.json());
}
