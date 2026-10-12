// Colombia (America/Bogota) is fixed UTC-5 with no daylight saving.
export const TZ = "America/Bogota";
const OFFSET_MS = -5 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");

export function cop(n: number): string {
  return "$" + new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(Math.round(n || 0));
}

function bog(d: Date | string) {
  return new Date(new Date(d).getTime() + OFFSET_MS);
}

export function fDate(d: Date | string) {
  const b = bog(d);
  return `${pad(b.getUTCDate())}/${pad(b.getUTCMonth() + 1)}/${b.getUTCFullYear()}`;
}
export function fTime(d: Date | string) {
  const b = bog(d);
  return `${pad(b.getUTCHours())}:${pad(b.getUTCMinutes())}`;
}
export function fDateTime(d: Date | string) {
  return `${fDate(d)} ${fTime(d)}`;
}
/** yyyy-mm-dd in Bogotá */
export function dayKey(d: Date | string) {
  const b = bog(d);
  return `${b.getUTCFullYear()}-${pad(b.getUTCMonth() + 1)}-${pad(b.getUTCDate())}`;
}
export function todayKey() {
  return dayKey(new Date());
}
export function keyToDate(key: string) {
  return new Date(`${key}T00:00:00-05:00`);
}
export function addDays(key: string, n: number) {
  return dayKey(new Date(keyToDate(key).getTime() + n * 86400000));
}
/** 0 = lunes … 6 = domingo */
export function weekdayIdx(key: string) {
  return (keyToDate(key).getUTCDay() + 6) % 7 === 0 ? weekdayFix(key) : weekdayFix(key);
}
function weekdayFix(key: string) {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
export function startOfWeek(key: string) {
  return addDays(key, -weekdayFix(key));
}
export function fromLocalInput(v: string) {
  return new Date(`${v}:00-05:00`).toISOString();
}
export function toLocalInput(iso: string) {
  return `${dayKey(iso)}T${fTime(iso)}`;
}
export const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export function fLongDay(key: string) {
  const [y = 0, m = 1, d = 1] = key.split("-").map(Number);
  const names = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  return `${names[weekdayFix(key)]} ${d} de ${MONTHS[m - 1]} de ${y}`;
}
export function uid() {
  return crypto.randomUUID();
}
