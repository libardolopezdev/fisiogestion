/**
 * Módulo de Criptografía E2EE para FisioGestión
 * Utiliza exclusivamente la Web Crypto API nativa (Zero-Knowledge, sin dependencias externas).
 */

import { computeIntegrityHash as computeClinicalIntegrityHashExisting } from "./draftSecurity";

export const MIN_ITERATIONS = 600000;
export const MAX_ITERATIONS = 5000000;
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 256;

// Alfabeto Base32 Crockford (32 símbolos sin ambigüedades: sin I, L, O, U)
const CROCKFORD_BASE32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export interface UserCryptoMeta {
  salt_pass: string; // base64 (32 bytes)
  iterations: number; // >= 600000
  salt_recovery: string; // base64 (32 bytes)
  wrapped_dek_pass: string; // base64
  wrapped_dek_recovery: string; // base64
  created_at: string;
  updated_at: string;
}

export interface EncryptedPayload {
  cipher_text: string; // base64
  iv: string; // base64 (12 bytes)
  v: 1;
}

// Re-exportar la función clínica existente para firmas de historia clínica
export const computeClinicalIntegrityHash = computeClinicalIntegrityHashExisting;

/**
 * Serialización canónica determinista: ordena recursivamente todas las claves de objetos,
 * formatea arrays de manera canónica y maneja tipos primitivos de forma consistente.
 * Reutilizable tanto para cifrado como para hashes de integridad SHA-256.
 */
export function canonicalJsonStringify(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map((item) => canonicalJsonStringify(item)).join(",") + "]";
  }
  const keys = Object.keys(obj as Record<string, unknown>).sort();
  const entries = keys.map(
    (k) => `${JSON.stringify(k)}:${canonicalJsonStringify((obj as Record<string, unknown>)[k])}`
  );
  return "{" + entries.join(",") + "}";
}

/**
 * Calcula el hash SHA-256 canónico en formato hexadecimal (64 caracteres)
 */
export async function computeIntegrityHash(payload: unknown): Promise<string> {
  const canonical = canonicalJsonStringify(payload);
  const msgUint8 = new TextEncoder().encode(canonical);
  const hashBuffer = await cryptoSubtle().digest("SHA-256", msgUint8);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    const b = bytes[i];
    if (typeof b === "number") {
      binary += String.fromCharCode(b);
    }
  }
  return btoa(binary);
}

export function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function cryptoSubtle(): SubtleCrypto {
  if (typeof window !== "undefined" && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle;
  }
  if (typeof globalThis !== "undefined" && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error("Web Crypto API no disponible en este entorno.");
}

function getRandomValues(array: Uint8Array): Uint8Array {
  if (typeof window !== "undefined" && window.crypto) {
    return window.crypto.getRandomValues(array);
  }
  if (typeof globalThis !== "undefined" && globalThis.crypto) {
    return globalThis.crypto.getRandomValues(array);
  }
  throw new Error("Web Crypto API no disponible.");
}

/**
 * Valida la robustez de la contraseña. Exige un largo mínimo estricto (mínimo 12 caracteres).
 */
export function validatePassword(password: string): void {
  if (!password || typeof password !== "string") {
    throw new Error("La contraseña es requerida.");
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres de longitud.`);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`La contraseña no puede exceder ${MAX_PASSWORD_LENGTH} caracteres de longitud.`);
  }
}

/**
 * Valida los metadatos criptográficos leídos del servidor.
 * Impide ataques de degradación (downgrade) o sobrecarga por iteraciones excesivas.
 */
export function validateCryptoMeta(meta: UserCryptoMeta): void {
  if (!meta || typeof meta !== "object") {
    throw new Error("Metadatos criptográficos inválidos.");
  }
  if (!meta.iterations || typeof meta.iterations !== "number" || meta.iterations < MIN_ITERATIONS) {
    throw new Error(`Parámetros criptográficos inseguros: iteraciones inferiores a ${MIN_ITERATIONS}.`);
  }
  if (meta.iterations > MAX_ITERATIONS) {
    throw new Error(`Parámetros criptográficos inseguros: iteraciones (${meta.iterations}) superan el tope máximo de ${MAX_ITERATIONS}.`);
  }
  if (!meta.salt_pass || !meta.salt_recovery || !meta.wrapped_dek_pass || !meta.wrapped_dek_recovery) {
    throw new Error("Metadatos criptográficos incompletos: faltan parámetros de envoltura.");
  }
}

/**
 * Genera un código de recuperación criptográfico de 160 bits (20 bytes de entropía).
 * Codificado en Base32 Crockford (32 caracteres) y formateado en 8 bloques legibles:
 * XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
 */
export function generateRecoveryCode(): string {
  const bytes = getRandomValues(new Uint8Array(20)); // 160 bits
  let binaryString = "";
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (typeof byte === "number") {
      binaryString += byte.toString(2).padStart(8, "0");
    }
  }

  let base32 = "";
  // 160 bits / 5 bits por caracter Base32 = 32 caracteres exactos
  for (let i = 0; i < binaryString.length; i += 5) {
    const chunk = binaryString.substring(i, i + 5);
    const index = parseInt(chunk, 2);
    base32 += CROCKFORD_BASE32_ALPHABET[index];
  }

  // Formatear en 8 grupos de 4 caracteres
  const groups: string[] = [];
  for (let i = 0; i < base32.length; i += 4) {
    groups.push(base32.substring(i, i + 4));
  }
  return groups.join("-");
}

/**
 * Normaliza el código de recuperación ingresado por el usuario:
 * Elimina guiones y espacios, convierte a mayúsculas, y mapea caracteres confusos (O->0, I/L->1).
 */
export function normalizeRecoveryCode(rawCode: string): string {
  if (!rawCode || typeof rawCode !== "string") {
    throw new Error("Código de recuperación inválido.");
  }
  const clean = rawCode
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");

  if (clean.length !== 32) {
    throw new Error("El código de recuperación debe tener 32 caracteres (8 bloques de 4).");
  }
  for (let i = 0; i < clean.length; i++) {
    const char = clean.charAt(i);
    if (!CROCKFORD_BASE32_ALPHABET.includes(char)) {
      throw new Error(`Caracter inválido '${char}' en el código de recuperación.`);
    }
  }
  return clean;
}

/**
 * Deriva una clave de envoltura (KEK) usando PBKDF2-SHA256 con algoritmo AES-KW.
 * Aplica normalización Unicode NFKC para garantizar que strings NFD y NFC deriven exactamente la misma KEK.
 */
async function deriveKek(secret: string, salt: ArrayBuffer, iterations: number): Promise<CryptoKey> {
  const subtle = cryptoSubtle();
  const normalizedSecret = secret.normalize("NFKC");
  const keyMaterial = await subtle.importKey(
    "raw",
    new TextEncoder().encode(normalizedSecret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-KW", length: 256 },
    false,
    ["wrapKey", "unwrapKey"]
  );
}

/**
 * Alta inicial: genera una DEK aleatoria (AES-GCM 256), deriva dos KEKs independientes
 * (contraseña y código de recuperación) con PBKDF2 (>= 600.000 iters y sales propias de 32 bytes),
 * y envuelve la DEK con AES-KW.
 * Para descartar la clave exportable tempDek, desenvuelve de inmediato la clave envuelta
 * con extractable: false sin exportar jamás los bytes crudos a la memoria JavaScript.
 */
export async function setupUserCrypto(
  password: string,
  iterations: number = MIN_ITERATIONS
): Promise<{
  meta: UserCryptoMeta;
  recoveryCode: string;
  operationalDek: CryptoKey;
}> {
  validatePassword(password);
  if (iterations < MIN_ITERATIONS) {
    throw new Error(`Las iteraciones mínimas requeridas son ${MIN_ITERATIONS}.`);
  }
  if (iterations > MAX_ITERATIONS) {
    throw new Error(`Las iteraciones (${iterations}) superan el tope máximo de ${MAX_ITERATIONS}.`);
  }
  const subtle = cryptoSubtle();

  // 1. Generar la DEK momentáneamente como extractable: true en memoria para poder envolverla
  let tempDek: CryptoKey | null = await subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true, // extractable momentáneo para wrapKey
    ["encrypt", "decrypt"]
  );

  // 2. Generar sales independientes de 32 bytes
  const saltPass = getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer;
  const saltRecovery = getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer;

  // 3. Generar código de recuperación (160 bits de entropía)
  const recoveryCode = generateRecoveryCode();
  const normalizedRecovery = normalizeRecoveryCode(recoveryCode);

  // 4. Derivar ambas KEKs mediante PBKDF2 (AES-KW)
  const kekPass = await deriveKek(password, saltPass, iterations);
  const kekRecovery = await deriveKek(normalizedRecovery, saltRecovery, iterations);

  // 5. Envolver la DEK con AES-KW
  const wrappedDekPass = await subtle.wrapKey("raw", tempDek, kekPass, "AES-KW");
  const wrappedDekRecovery = await subtle.wrapKey("raw", tempDek, kekRecovery, "AES-KW");

  // Descartar la referencia a la clave exportable
  tempDek = null;

  // 6. Obtener la DEK operativa desempaquetando con extractable: false
  // SIN exportar bytes crudos a la memoria JavaScript
  const operationalDek = await subtle.unwrapKey(
    "raw",
    wrappedDekPass,
    kekPass,
    "AES-KW",
    { name: "AES-GCM", length: 256 },
    false, // extractable: false estricto
    ["encrypt", "decrypt"]
  );

  const now = new Date().toISOString();
  const meta: UserCryptoMeta = {
    salt_pass: bufferToBase64(saltPass),
    iterations,
    salt_recovery: bufferToBase64(saltRecovery),
    wrapped_dek_pass: bufferToBase64(wrappedDekPass),
    wrapped_dek_recovery: bufferToBase64(wrappedDekRecovery),
    created_at: now,
    updated_at: now,
  };

  return { meta, recoveryCode, operationalDek };
}

/**
 * Login habitual: desenvuelve la DEK desde wrapped_dek_pass con la contraseña del usuario.
 * La DEK se desenvuelve estrictamente con { extractable: false }.
 */
export async function unlockWithPassword(
  meta: UserCryptoMeta,
  password: string
): Promise<CryptoKey> {
  validateCryptoMeta(meta);
  const subtle = cryptoSubtle();

  const saltPass = base64ToBuffer(meta.salt_pass);
  const kekPass = await deriveKek(password, saltPass, meta.iterations);
  const wrappedBuffer = base64ToBuffer(meta.wrapped_dek_pass);

  try {
    return await subtle.unwrapKey(
      "raw",
      wrappedBuffer,
      kekPass,
      "AES-KW",
      { name: "AES-GCM", length: 256 },
      false, // extractable: false estricto
      ["encrypt", "decrypt"]
    );
  } catch {
    throw new Error("Contraseña incorrecta o metadatos corruptos.");
  }
}

/**
 * Cambio de contraseña:
 * Desenvuelve la DEK momentáneamente con extractable: true en memoria, deriva la nueva KEK
 * con nueva sal e iteraciones, genera el nuevo wrapped_dek_pass y vuelve a desenvolver
 * con extractable: false sin exportar los bytes crudos a la memoria JavaScript.
 * NO recifra ningún documento de la base de datos (preserva la misma DEK).
 */
export async function changePassword(
  meta: UserCryptoMeta,
  currentPassword: string,
  newPassword: string
): Promise<{
  updatedMeta: UserCryptoMeta;
  operationalDek: CryptoKey;
}> {
  validateCryptoMeta(meta);
  validatePassword(newPassword);
  const subtle = cryptoSubtle();

  // Desempaquetar DEK con la contraseña actual como extractable: true momentáneamente
  const currentSalt = base64ToBuffer(meta.salt_pass);
  const currentKek = await deriveKek(currentPassword, currentSalt, meta.iterations);
  const wrappedBuffer = base64ToBuffer(meta.wrapped_dek_pass);

  let tempDek: CryptoKey | null;
  try {
    tempDek = await subtle.unwrapKey(
      "raw",
      wrappedBuffer,
      currentKek,
      "AES-KW",
      { name: "AES-GCM", length: 256 },
      true, // extractable momentáneo
      ["encrypt", "decrypt"]
    );
  } catch {
    throw new Error("La contraseña actual es incorrecta.");
  }

  // Generar nueva sal de 32 bytes para la nueva contraseña
  const newSaltPass = getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer;
  const newKekPass = await deriveKek(newPassword, newSaltPass, meta.iterations);

  // Envolver la misma DEK con la nueva KEK
  const newWrappedDekPass = await subtle.wrapKey("raw", tempDek, newKekPass, "AES-KW");

  // Descartar la clave exportable de inmediato
  tempDek = null;

  // Desenvolver directamente con extractable: false sin pasar por exportKey
  const operationalDek = await subtle.unwrapKey(
    "raw",
    newWrappedDekPass,
    newKekPass,
    "AES-KW",
    { name: "AES-GCM", length: 256 },
    false, // extractable: false
    ["encrypt", "decrypt"]
  );

  const updatedMeta: UserCryptoMeta = {
    ...meta,
    salt_pass: bufferToBase64(newSaltPass),
    wrapped_dek_pass: bufferToBase64(newWrappedDekPass),
    updated_at: new Date().toISOString(),
  };

  return { updatedMeta, operationalDek };
}

/**
 * Recuperación con Código de Emergencia:
 * Si el usuario olvidó su contraseña, desenvuelve la DEK con el código de recuperación
 * (extractable: true momentáneamente) y permite establecer una nueva contraseña
 * generando el nuevo wrapped_dek_pass y desenvolviendo con extractable: false sin
 * exportar los bytes crudos a la memoria JavaScript.
 */
export async function recoverAndResetPassword(
  meta: UserCryptoMeta,
  recoveryCode: string,
  newPassword: string
): Promise<{
  updatedMeta: UserCryptoMeta;
  operationalDek: CryptoKey;
}> {
  validateCryptoMeta(meta);
  validatePassword(newPassword);
  const subtle = cryptoSubtle();

  const normalizedCode = normalizeRecoveryCode(recoveryCode);
  const saltRecovery = base64ToBuffer(meta.salt_recovery);
  const kekRecovery = await deriveKek(normalizedCode, saltRecovery, meta.iterations);
  const wrappedRecoveryBuffer = base64ToBuffer(meta.wrapped_dek_recovery);

  let tempDek: CryptoKey | null;
  try {
    tempDek = await subtle.unwrapKey(
      "raw",
      wrappedRecoveryBuffer,
      kekRecovery,
      "AES-KW",
      { name: "AES-GCM", length: 256 },
      true, // extractable momentáneo para re-envolver
      ["encrypt", "decrypt"]
    );
  } catch {
    throw new Error("Código de recuperación incorrecto o inválido.");
  }

  // Generar nueva sal para la nueva contraseña
  const newSaltPass = getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer;
  const newKekPass = await deriveKek(newPassword, newSaltPass, meta.iterations);
  const newWrappedDekPass = await subtle.wrapKey("raw", tempDek, newKekPass, "AES-KW");

  // Descartar la clave exportable de inmediato
  tempDek = null;

  // Desenvolver con extractable: false sin exportar bytes crudos
  const operationalDek = await subtle.unwrapKey(
    "raw",
    newWrappedDekPass,
    newKekPass,
    "AES-KW",
    { name: "AES-GCM", length: 256 },
    false, // extractable: false
    ["encrypt", "decrypt"]
  );

  const updatedMeta: UserCryptoMeta = {
    ...meta,
    salt_pass: bufferToBase64(newSaltPass),
    wrapped_dek_pass: bufferToBase64(newWrappedDekPass),
    updated_at: new Date().toISOString(),
  };

  return { updatedMeta, operationalDek };
}

/**
 * Cifra un documento clínico usando la DEK (AES-GCM de 256 bits).
 * Genera un IV aleatorio único de 12 bytes por operación.
 * AAD obligatorio: `${collection}/${id}` para prevenir ataques de trasplante.
 */
export async function encryptDocument<T extends Record<string, unknown>>(
  dek: CryptoKey,
  collection: string,
  id: string,
  data: T
): Promise<EncryptedPayload> {
  if (!collection || !id) {
    throw new Error("Colección e ID son obligatorios como Additional Authenticated Data (AAD).");
  }
  if (!CLEAR_FIELDS_BY_COLLECTION[collection]) {
    throw new Error(`Colección no permitida o desconocida en tabla E2EE: '${collection}'.`);
  }
  const subtle = cryptoSubtle();
  const iv = getRandomValues(new Uint8Array(12)); // 96 bits IV aleatorio
  const aad = new TextEncoder().encode(`${collection}/${id}`);
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(data));

  const cipherBuffer = await subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
      additionalData: aad as BufferSource,
    },
    dek,
    plaintextBytes
  );

  return {
    cipher_text: bufferToBase64(cipherBuffer),
    iv: bufferToBase64(iv),
    v: 1,
  };
}

export const CLEAR_FIELDS_BY_COLLECTION: Record<string, string[]> = {
  patients: ["id", "is_active", "created_at"],
  patient_plans: ["id", "patient_id", "status", "created_at"],
  appointments: ["id", "patient_id", "plan_id", "start_time", "status", "modality", "created_at"],
  evaluations: ["id", "patient_id", "type", "date", "is_locked", "signed_at", "signed_by", "integrity_hash", "created_at"],
  encounters: ["id", "patient_id", "appointment_id", "date", "is_locked", "signed_at", "integrity_hash", "created_at"],
  encounter_corrections: ["id", "encounter_id", "author", "created_at"],
  payments: ["id", "patient_id", "plan_id", "appointment_id", "date", "created_at"],
  user_crypto_keys: ["salt_pass", "iterations", "salt_recovery", "created_at"],
  rescue_drafts: ["id", "collection", "original_id", "created_at"],
};

/**
 * Función única de armado para documentos que se persistirán en Firestore:
 * Extrae únicamente los campos en claro autorizados por CLEAR_FIELDS_BY_COLLECTION,
 * asegura los tipos por defecto (ej. is_active: true, is_locked: false), y adjunta
 * el payload cifrado (cipher_text e iv).
 */
export function buildFirestoreEncryptedDocument<T extends Record<string, unknown>>(
  collection: string,
  row: T,
  encrypted: EncryptedPayload
): Record<string, unknown> {
  const allowed = CLEAR_FIELDS_BY_COLLECTION[collection];
  if (!allowed) {
    throw new Error(`Colección no permitida o desconocida en tabla E2EE: '${collection}'.`);
  }

  const out: Record<string, unknown> = {};
  for (const k of allowed) {
    if (k in row && row[k] !== undefined) {
      out[k] = row[k];
    } else {
      out[k] = null;
    }
  }

  // Reglas de negocio predeterminadas requeridas por la seguridad de Firestore
  if (collection === "patients" && typeof out["is_active"] !== "boolean") {
    out["is_active"] = true;
  }
  if ((collection === "evaluations" || collection === "encounters") && typeof out["is_locked"] !== "boolean") {
    out["is_locked"] = false;
  }

  out["cipher_text"] = encrypted.cipher_text;
  out["iv"] = encrypted.iv;

  return out;
}

export const STRICT_ISO_8601_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Normaliza valores antes de comparar:
 * - null y undefined son equivalentes (ausentes).
 * - Timestamps de Firestore o instancias Date se convierten a string ISO común.
 * - Strings de fecha ISO se estandarizan con Date.toISOString() tras validar con STRICT_ISO_8601_REGEX.
 */
export function normalizeValueForComparison(val: unknown): unknown {
  if (val === null || val === undefined) {
    return null;
  }
  // Objeto Firestore Timestamp (tiene toDate() o seconds / nanoseconds)
  if (typeof val === "object" && val !== null) {
    if ("toDate" in val && typeof (val as any).toDate === "function") {
      return (val as any).toDate().toISOString();
    }
    if ("seconds" in val && typeof (val as any).seconds === "number") {
      return new Date((val as any).seconds * 1000).toISOString();
    }
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  // Fecha en string ISO estricta
  if (typeof val === "string" && STRICT_ISO_8601_REGEX.test(val)) {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  return val;
}

/**
 * Descifra un documento clínico usando la DEK (AES-GCM de 256 bits).
 * Valida obligatoriamente el AAD `${collection}/${id}`.
 * clearFieldsToVerify es OBLIGATORIO: la lista de campos en claro se determina internamente
 * según la colección (CLEAR_FIELDS_BY_COLLECTION). Se normalizan fechas, nulls y timestamps.
 * updated_at queda fuera de la verificación (lo asigna el servidor).
 * Si un campo en claro tiene valor pero falta en el descifrado, o los valores difieren,
 * el documento es rechazado inmediatamente.
 */
export async function decryptDocument<T extends Record<string, unknown>>(
  dek: CryptoKey,
  collection: string,
  id: string,
  payload: EncryptedPayload,
  clearFieldsToVerify: Record<string, unknown>
): Promise<T> {
  if (!clearFieldsToVerify || typeof clearFieldsToVerify !== "object") {
    throw new Error(
      "clearFieldsToVerify es obligatorio: debe proporcionarse el registro con los campos en claro."
    );
  }
  if (!payload || !payload.cipher_text || !payload.iv) {
    throw new Error("Payload cifrado inválido o incompleto.");
  }
  const expectedFields = CLEAR_FIELDS_BY_COLLECTION[collection];
  if (!expectedFields) {
    throw new Error(`Colección no permitida o desconocida en tabla E2EE: '${collection}'.`);
  }
  const subtle = cryptoSubtle();
  const iv = base64ToBuffer(payload.iv);
  const aad = new TextEncoder().encode(`${collection}/${id}`);
  const cipherBytes = base64ToBuffer(payload.cipher_text);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aad,
      },
      dek,
      cipherBytes
    );
  } catch {
    throw new Error(
      `Fallo de descifrado o verificación de integridad (posible alteración de datos o trasplante entre colecciones/IDs: ${collection}/${id}).`
    );
  }

  const decryptedText = new TextDecoder().decode(decryptedBuffer);
  const decrypted = JSON.parse(decryptedText) as T;

  for (const field of expectedFields) {
    // updated_at queda expresamente fuera de la verificación (lo asigna el servidor)
    // Para encounter_corrections, created_at también lo asigna el servidor mediante serverTimestamp()
    if (field === "updated_at" || (collection === "encounter_corrections" && field === "created_at")) {
      continue;
    }

    const rawClear = clearFieldsToVerify[field];
    const rawDecrypted = decrypted[field];

    const clearVal = normalizeValueForComparison(rawClear);
    const decryptedVal = normalizeValueForComparison(rawDecrypted);

    // 1. null y ausente/undefined son equivalentes
    if (clearVal === null && decryptedVal === null) {
      continue;
    }

    // 2. Un campo en claro presente en el registro pero que falta en el cifrado se rechaza
    if (clearVal !== null && decryptedVal === null) {
      throw new Error(
        `Rechazado por discrepancia de integridad: el campo en claro '${field}' ('${String(rawClear)}') está ausente en el documento cifrado autenticado.`
      );
    }

    // 3. Un campo cifrado presente que falta en el documento en claro se rechaza
    if (clearVal === null && decryptedVal !== null) {
      throw new Error(
        `Rechazado por discrepancia de integridad: el campo '${field}' está ausente en el documento en claro pero presente en el documento cifrado autenticado ('${String(rawDecrypted)}').`
      );
    }

    // 4. Comparación normalizada
    if (clearVal !== decryptedVal) {
      throw new Error(
        `Rechazado por discrepancia de integridad: el campo en claro '${field}' ('${String(rawClear)}') no coincide con el valor cifrado autenticado ('${String(rawDecrypted)}').`
      );
    }
  }

  return decrypted;
}
