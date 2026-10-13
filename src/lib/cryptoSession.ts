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

let _operationalDek: CryptoKey | null = null;
let _cryptoMeta: UserCryptoMeta | null = null;
let _activeUid: string | null = null;
let _isLocked = true;
let _isFirstTimeSetup = false;
let _pendingRecoveryCode: string | null = null;

export interface CryptoSessionState {
  isLocked: boolean;
  isFirstTimeSetup: boolean;
  hasDek: boolean;
  activeUid: string | null;
  meta: UserCryptoMeta | null;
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
 * Consulta la colección user_crypto_keys para determinar si es el primer ingreso del usuario.
 */
export async function initCryptoSession(uid: string): Promise<CryptoSessionState> {
  _activeUid = uid;
  _operationalDek = null;
  _isLocked = true;

  try {
    const docRef = doc(getFirestoreInstance(), "user_crypto_keys", uid);
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      _cryptoMeta = snap.data() as UserCryptoMeta;
      _isFirstTimeSetup = false;
    } else {
      _cryptoMeta = null;
      _isFirstTimeSetup = true;
    }
  } catch (err) {
    console.warn("No se pudieron cargar metadatos de usuario desde Firestore:", err);
    // Si no se puede leer Firestore (ej. sin conexión), verificar si hay metadatos cacheados
    _isFirstTimeSetup = !_cryptoMeta;
  }

  notifyStateChanged();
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
  const result = await setupUserCryptoCore(password, 600000);
  _pendingRecoveryCode = result.recoveryCode;
  return result;
}

/**
 * Paso 2 del primer ingreso: una vez el usuario confirma por escrito que guardó
 * su código de recuperación, se persiste `user_crypto_keys/{uid}` en Firestore
 * y se activa la DEK operativa en memoria.
 */
export async function activateFirstTimeSetup(
  meta: UserCryptoMeta,
  operationalDek: CryptoKey
): Promise<void> {
  if (!_activeUid) {
    throw new Error("No hay un usuario autenticado para asociar las claves.");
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

  notifyStateChanged();
}
