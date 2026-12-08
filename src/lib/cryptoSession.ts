/**
 * Gestor de Sesión Criptográfica E2EE en Memoria.
 * Mantiene la DEK operativa (CryptoKey con extractable: false) exclusivamente en memoria volátil.
 * Gestiona el ciclo de vida: alta inicial, desbloqueo con contraseña, recuperación de emergencia,
 * bloqueo por inactividad y destrucción total de claves al cerrar sesión.
 */

import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { getFirestoreInstance } from "./firebase";
import {
  setupUserCrypto as setupUserCryptoCore,
  unlockWithPassword as unlockWithPasswordCore,
  recoverAndResetPassword as recoverAndResetPasswordCore,
  UserCryptoMeta,
} from "./e2eeCrypto";
import { destroyDraftSessionKey, purgeAllDrafts } from "./draftSecurity";
import { startRealtimeSync, stopRealtimeSync } from "./firestoreSync";
import { TableName, SCHEMA } from "./db";

let _operationalDek: CryptoKey | null = null;
let _cryptoMeta: UserCryptoMeta | null = null;
let _activeUid: string | null = null;
let _isLocked = true;
let _isFirstTimeSetup = false;
let _initError: string | null = null;
let _pendingRecoveryCode: string | null = null;

export interface CryptoSessionState {
  isLocked: boolean;
  isFirstTimeSetup: boolean;
  hasDek: boolean;
  activeUid: string | null;
  meta: UserCryptoMeta | null;
  error: string | null;
}

function notifyStateChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("fg-crypto-state-changed"));
  }
}

export function getCryptoSessionState(): CryptoSessionState {
  return {
    isLocked: _isLocked,
    isFirstTimeSetup: _isFirstTimeSetup,
    hasDek: _operationalDek !== null,
    activeUid: _activeUid,
    meta: _cryptoMeta,
    error: _initError,
  };
}

export function getOperationalDek(): CryptoKey {
  if (!_operationalDek || _isLocked) {
    throw new Error("Bóveda criptográfica bloqueada: ingrese su contraseña maestra para continuar.");
  }
  return _operationalDek;
}

/**
 * Inicializa la sesión criptográfica para el UID autenticado en Firebase.
 * Regla de seguridad estricta: ÚNICAMENTE se ofrece el primer ingreso si la lectura de
 * `user_crypto_keys/{uid}` tuvo ÉXITO y el documento NO existe.
 * Ante cualquier otro error (red, permisos, cuotas), se almacena el error y se PROHÍBE
 * crear o sobrescribir claves.
 */
export async function initCryptoSession(uid: string): Promise<CryptoSessionState> {
  // Firebase Auth restaura la sesión de forma asíncrona y puede avisar varios segundos
  // después de que la página cargó. Si para entonces la profesional ya desbloqueó la
  // bóveda, reiniciarla aquí le cerraría la sesión que acaba de abrir. Con el mismo
  // usuario y la DEK viva en memoria no hay nada que reiniciar.
  if (_activeUid === uid && _operationalDek !== null && !_isLocked) {
    return getCryptoSessionState();
  }

  stopRealtimeSync();

  _activeUid = uid;
  _operationalDek = null;
  _isLocked = true;
  _initError = null;

  try {
    const docRef = doc(getFirestoreInstance(), "user_crypto_keys", uid);
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      _cryptoMeta = snap.data() as UserCryptoMeta;
      _isFirstTimeSetup = false;
      _initError = null;
    } else {
      // Éxito confirmado de lectura y el documento NO existe: único caso para primer ingreso
      _cryptoMeta = null;
      _isFirstTimeSetup = true;
      _initError = null;
    }
  } catch (err) {
    const msg = (err as Error)?.message || String(err);
    console.error("Error al consultar user_crypto_keys desde Firestore:", err);
    _cryptoMeta = null;
    _isFirstTimeSetup = false; // Estrictamente falso
    _initError = `Error al verificar claves criptográficas del usuario: ${msg}. Por seguridad no se permite crear ni sobrescribir claves.`;
  }

  notifyStateChanged();
  startRealtimeSync(Object.keys(SCHEMA) as TableName[]);
  return getCryptoSessionState();
}

/**
 * Paso 1 del primer ingreso: genera la DEK, deriva las KEKs con PBKDF2 (>= 600.000 iters),
 * y produce el código de recuperación de 160 bits (Crockford Base32 en 8 bloques de 4).
 * El código se entrega una sola vez al usuario.
 */
export async function prepareFirstTimeSetup(password: string): Promise<{
  recoveryCode: string;
  meta: UserCryptoMeta;
  operationalDek: CryptoKey;
}> {
  if (_initError) {
    throw new Error(`Operación no permitida: ${_initError}`);
  }
  if (!_isFirstTimeSetup) {
    throw new Error("El primer ingreso no está permitido para este usuario.");
  }

  const result = await setupUserCryptoCore(password, 600000);
  _pendingRecoveryCode = result.recoveryCode;
  return result;
}

/**
 * Paso 2 del primer ingreso: una vez el usuario confirma por escrito que guardó
 * su código de recuperación, se persiste `user_crypto_keys/{uid}` en Firestore
 * y se activa la DEK operativa en memoria.
 * Prohíbe terminantemente crear o sobrescribir claves si hubo error de inicialización o si el usuario no califica.
 */
export async function activateFirstTimeSetup(
  meta: UserCryptoMeta,
  operationalDek: CryptoKey
): Promise<void> {
  if (!_activeUid) {
    throw new Error("No hay un usuario autenticado para asociar las claves.");
  }
  if (_initError) {
    throw new Error(`No se permite registrar claves debido a un error previo: ${_initError}`);
  }
  if (!_isFirstTimeSetup) {
    throw new Error("No se permite registrar claves: la verificación no confirmó un primer ingreso limpio.");
  }
  if (_cryptoMeta) {
    throw new Error("El usuario ya tiene claves criptográficas registradas. No se permite sobrescribirlas.");
  }

  const docRef = doc(getFirestoreInstance(), "user_crypto_keys", _activeUid);
  await setDoc(docRef, {
    ...meta,
    updated_at: serverTimestamp(),
  });

  _cryptoMeta = meta;
  _operationalDek = operationalDek;
  _isLocked = false;
  _isFirstTimeSetup = false;
  _pendingRecoveryCode = null;
  _initError = null;

  notifyStateChanged();
}

/**
 * Desbloqueo habitual: desenvuelve la DEK desde `wrapped_dek_pass` con { extractable: false }.
 */
export async function unlockSession(password: string): Promise<CryptoKey> {
  if (!_cryptoMeta) {
    throw new Error("No se encontraron metadatos criptográficos para este usuario.");
  }

  const dek = await unlockWithPasswordCore(_cryptoMeta, password);
  _operationalDek = dek;
  _isLocked = false;

  notifyStateChanged();
  return dek;
}

/**
 * Recuperación de emergencia con Código de Recuperación:
 * Desenvuelve momentáneamente la DEK con el código y asigna una nueva contraseña maestra.
 */
export async function recoverSession(
  recoveryCode: string,
  newPassword: string
): Promise<CryptoKey> {
  if (!_cryptoMeta || !_activeUid) {
    throw new Error("No hay metadatos o usuario activo para recuperar.");
  }

  const { updatedMeta, operationalDek } = await recoverAndResetPasswordCore(
    _cryptoMeta,
    recoveryCode,
    newPassword
  );

  const docRef = doc(getFirestoreInstance(), "user_crypto_keys", _activeUid);
  await setDoc(docRef, {
    ...updatedMeta,
    updated_at: serverTimestamp(),
  });

  _cryptoMeta = updatedMeta;
  _operationalDek = operationalDek;
  _isLocked = false;

  notifyStateChanged();
  return operationalDek;
}

/**
 * Bloqueo de sesión (inactividad o cierre):
 * Destruye la DEK de la memoria, purga borradores y marca la bóveda como bloqueada.
 */
export function lockCryptoSession(): void {
  stopRealtimeSync();
  _operationalDek = null;
  _isLocked = true;
  _pendingRecoveryCode = null;

  destroyDraftSessionKey();
  purgeAllDrafts();

  notifyStateChanged();
}

/**
 * Limpieza absoluta al cerrar sesión en Firebase.
 */
export function clearCryptoSession(): void {
  lockCryptoSession();
  _activeUid = null;
  _cryptoMeta = null;
  _isFirstTimeSetup = false;
  _initError = null;

  notifyStateChanged();
}
