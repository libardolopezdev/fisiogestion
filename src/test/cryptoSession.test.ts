import { describe, it, expect, vi, beforeEach } from "vitest";
import { getDoc } from "firebase/firestore";
import {
  initCryptoSession,
  prepareFirstTimeSetup,
  activateFirstTimeSetup,
  clearCryptoSession,
} from "../lib/cryptoSession";

vi.mock("firebase/firestore", async () => {
  const actual = await vi.importActual<typeof import("firebase/firestore")>("firebase/firestore");
  return {
    ...actual,
    getDoc: vi.fn(),
    setDoc: vi.fn(),
  };
});

describe("cryptoSession: Seguridad estricta en primer ingreso y manejo de errores", () => {
  const mockGetDoc = vi.mocked(getDoc);

  beforeEach(() => {
    clearCryptoSession();
    vi.clearAllMocks();
  });

  it("ofrece primer ingreso ÚNICAMENTE si la lectura de user_crypto_keys/{uid} tuvo éxito y el documento NO existe", async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    } as any);

    const state = await initCryptoSession("uid-nuevo-sin-claves");

    expect(state.isFirstTimeSetup).toBe(true);
    expect(state.error).toBeNull();
    expect(state.activeUid).toBe("uid-nuevo-sin-claves");

    // Permite preparar primer ingreso
    const prep = await prepareFirstTimeSetup("MiClaveRobusta2026!");
    expect(prep.recoveryCode).toBeDefined();
    expect(prep.operationalDek).toBeDefined();
    expect(prep.meta).toBeDefined();
  });

  it("NO ofrece primer ingreso si el usuario ya tiene claves en Firestore (snap.exists() === true)", async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        salt_pass: "s1",
        iterations: 600000,
        salt_recovery: "s2",
        wrapped_dek_pass: "w1",
        wrapped_dek_recovery: "w2",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    } as any);

    const state = await initCryptoSession("uid-existente");

    expect(state.isFirstTimeSetup).toBe(false);
    expect(state.error).toBeNull();
    expect(state.meta).toBeDefined();

    // Intentar preparar primer ingreso debe ser denegado terminantemente
    await expect(prepareFirstTimeSetup("MiClaveRobusta2026!")).rejects.toThrow(
      "El primer ingreso no está permitido para este usuario."
    );

    // Intentar activar primer ingreso debe ser denegado
    await expect(
      activateFirstTimeSetup(state.meta!, {} as CryptoKey)
    ).rejects.toThrow(
      "No se permite registrar claves: la verificación no confirmó un primer ingreso limpio."
    );
  });

  it("ante cualquier error de red, permisos o cuotas: no ofrece primer ingreso, muestra mensaje y prohíbe crear o sobrescribir claves", async () => {
    const errorSimulado = new Error("PERMISSION_DENIED: Falta autorización en Security Rules");
    mockGetDoc.mockRejectedValueOnce(errorSimulado);

    const state = await initCryptoSession("uid-con-error-de-red");

    // 1. isFirstTimeSetup DEBE ser estrictamente falso
    expect(state.isFirstTimeSetup).toBe(false);

    // 2. error DEBE contener el mensaje descriptivo y la advertencia de seguridad
    expect(state.error).toContain("Error al verificar claves criptográficas del usuario");
    expect(state.error).toContain("PERMISSION_DENIED");
    expect(state.error).toContain("Por seguridad no se permite crear ni sobrescribir claves");

    // 3. Prohíbe preparar claves
    await expect(prepareFirstTimeSetup("ClaveSegura2026!")).rejects.toThrow(
      /Operación no permitida: Error al verificar claves criptográficas del usuario/
    );

    // 4. Prohíbe activar o sobrescribir claves
    await expect(
      activateFirstTimeSetup({} as any, {} as any)
    ).rejects.toThrow(
      /No se permite registrar claves debido a un error previo/
    );
  });
});

describe("cryptoSession: una sesión ya desbloqueada no se reinicia sola", () => {
  const mockGetDoc = vi.mocked(getDoc);

  beforeEach(() => {
    clearCryptoSession();
    vi.clearAllMocks();
  });

  async function abrirBovedaNueva(uid: string) {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    } as any);
    await initCryptoSession(uid);
    const prep = await prepareFirstTimeSetup("MiClaveRobusta2026!");
    await activateFirstTimeSetup(prep.meta, prep.operationalDek);
  }

  it("mantiene la bóveda abierta si Firebase Auth avisa tarde con el mismo usuario", async () => {
    await abrirBovedaNueva("uid-de-la-profesional");

    const antes = await initCryptoSession("uid-de-la-profesional");
    expect(antes.hasDek).toBe(true);
    expect(antes.isLocked).toBe(false);

    // El aviso tardío no debe volver a consultar Firestore ni rearmar la sesión
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
  });

  it("sí reinicia la sesión si el usuario autenticado es otro", async () => {
    await abrirBovedaNueva("uid-de-la-profesional");

    mockGetDoc.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    } as any);
    const estado = await initCryptoSession("uid-de-otra-persona");

    expect(estado.activeUid).toBe("uid-de-otra-persona");
    expect(estado.hasDek).toBe(false);
    expect(estado.isLocked).toBe(true);
  });
});
