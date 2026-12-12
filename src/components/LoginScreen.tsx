import { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  CheckCircle2,
  Copy,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Eye,
  EyeOff,
  Sparkles,
  Mail,
  LogIn,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth, describeAuthError } from "@/lib/auth";
import {
  initCryptoSession,
  prepareFirstTimeSetup,
  activateFirstTimeSetup,
  unlockSession,
  recoverSession,
  CryptoSessionState,
} from "@/lib/cryptoSession";
import { normalizeRecoveryCode, MIN_PASSWORD_LENGTH } from "@/lib/e2eeCrypto";
import type { UserCryptoMeta } from "@/lib/e2eeCrypto";

export function LoginScreen() {
  const {
    user,
    isAuthenticated,
    cryptoState,
    firebaseConfigError,
    isGuestAllowed,
    loginWithGoogle,
    loginWithEmail,
    loginAsGuest,
    logout,
    loading,
  } = useAuth();

  // Estados para el ingreso con correo y contraseña
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [isEmailLogin, setIsEmailLogin] = useState(false);

  // Estados para configuración inicial (Primer Ingreso)
  const [setupStep, setSetupStep] = useState<"password" | "confirm_code">("password");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [generatedCode, setGeneratedCode] = useState("");
  const [confirmationCodeInput, setConfirmationCodeInput] = useState("");
  const [preparedMeta, setPreparedMeta] = useState<UserCryptoMeta | null>(null);
  const [preparedDek, setPreparedDek] = useState<CryptoKey | null>(null);
  const [isSettingUp, setIsSettingUp] = useState(false);

  // Estados para Desbloqueo habitual
  const [unlockPassword, setUnlockPassword] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);

  // Estados para Recuperación de Emergencia
  const [isRecovering, setIsRecovering] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState("");
  const [recoveredNewPassword, setRecoveredNewPassword] = useState("");

  const copyUidToClipboard = () => {
    if (user?.uid) {
      navigator.clipboard.writeText(user.uid);
      toast.success("UID copiado al portapapeles. Pégalo en isOwner() de firestore.rules.");
    }
  };

  const copyRecoveryCode = () => {
    if (generatedCode) {
      navigator.clipboard.writeText(generatedCode);
      toast.success("Código de recuperación copiado. Guárdalo fuera de este equipo.");
    }
  };

  // 1. Login con Google
  const handleGoogleLogin = async () => {
    if (firebaseConfigError) {
      toast.error(firebaseConfigError);
      return;
    }
    try {
      const u = await loginWithGoogle();
      toast.success(`Sesión iniciada con Google (${u.email})`);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo iniciar sesión con Google");
    }
  };

  // 2. Login con correo y contraseña
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (firebaseConfigError) {
      toast.error(firebaseConfigError);
      return;
    }
    setIsEmailLogin(true);
    try {
      const u = await loginWithEmail(loginEmail, loginPassword);
      setLoginPassword("");
      toast.success(`Sesión iniciada como ${u.email}`);
    } catch (err: any) {
      toast.error(describeAuthError(err?.code));
    } finally {
      setIsEmailLogin(false);
    }
  };

  // 3. Preparar primer ingreso (generar DEK y código de recuperación)
  const handlePrepareSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      toast.error(`La contraseña maestra debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }

    setIsSettingUp(true);
    try {
      const result = await prepareFirstTimeSetup(newPassword);
      setGeneratedCode(result.recoveryCode);
      setPreparedMeta(result.meta);
      setPreparedDek(result.operationalDek);
      setSetupStep("confirm_code");
      toast.info("Código de recuperación generado. Debes guardarlo y confirmarlo para activar.");
    } catch (err: any) {
      toast.error(err?.message || "Error al generar claves criptográficas.");
    } finally {
      setIsSettingUp(false);
    }
  };

  // 4. Confirmar código de recuperación y activar bóveda
  const handleConfirmAndActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preparedMeta || !preparedDek) {
      toast.error("Error de estado criptográfico. Reinicia la configuración.");
      return;
    }

    try {
      const cleanInput = normalizeRecoveryCode(confirmationCodeInput);
      const cleanExpected = normalizeRecoveryCode(generatedCode);

      if (cleanInput !== cleanExpected) {
        toast.error("El código ingresado no coincide con el código de recuperación generado.");
        return;
      }

      setIsSettingUp(true);
      await activateFirstTimeSetup(preparedMeta, preparedDek);
      toast.success("¡Bóveda criptográfica E2EE activada exitosamente!");
    } catch (err: any) {
      toast.error(err?.message || "Código inválido o error al activar.");
    } finally {
      setIsSettingUp(false);
    }
  };

  // 5. Desbloqueo habitual con contraseña maestra
  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword) {
      toast.error("Ingresa tu contraseña maestra.");
      return;
    }

    setIsUnlocking(true);
    try {
      await unlockSession(unlockPassword);
      toast.success("Bóveda clínica desbloqueada.");
      setUnlockPassword("");
    } catch (err: any) {
      toast.error(err?.message || "Contraseña maestra incorrecta.");
    } finally {
      setIsUnlocking(false);
    }
  };

  // 6. Recuperación con Código de Emergencia
  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryCodeInput.trim()) {
      toast.error("Ingresa el código de recuperación.");
      return;
    }
    if (recoveredNewPassword.length < MIN_PASSWORD_LENGTH) {
      toast.error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }

    setIsUnlocking(true);
    try {
      await recoverSession(recoveryCodeInput, recoveredNewPassword);
      toast.success("Contraseña reestablecida y bóveda desbloqueada.");
      setIsRecovering(false);
      setRecoveryCodeInput("");
      setRecoveredNewPassword("");
    } catch (err: any) {
      toast.error(err?.message || "Código de recuperación inválido.");
    } finally {
      setIsUnlocking(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-background via-muted/40 to-primary-soft/30 overflow-hidden">
      {/* Luces de fondo decorativas */}
      <div className="absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-96 h-96 rounded-full bg-accent/20 blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-lg">
        {/* Banner de UID tras autenticarse con Google */}
        {import.meta.env.DEV && isAuthenticated && user?.uid && (
          <div className="mb-4 rounded-xl border border-primary/30 bg-primary/10 p-3.5 text-xs shadow-sm flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="font-bold text-foreground block">Tu UID de Firebase Auth:</span>
              <code className="text-primary font-mono text-[11px] truncate block select-all">
                {user.uid}
              </code>
            </div>
            <button
              onClick={copyUidToClipboard}
              className="btn-outline btn-sm text-[11px] h-7 px-2.5 flex items-center gap-1 shrink-0 bg-background hover:bg-muted"
            >
              <Copy className="size-3" /> Copiar UID
            </button>
          </div>
        )}

        {/* Tarjeta Principal */}
        <div className="card p-7 sm:p-9 border border-border/80 shadow-2xl backdrop-blur-sm bg-card/95">
          {/* Header de la Clínica */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center p-3 mb-3 rounded-2xl bg-primary/10 border border-primary/20 shadow-sm">
              <img
                src="/icon-192.png"
                alt="FisioGestión"
                className="w-12 h-12 rounded-xl object-contain shadow-sm"
              />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
              FisioGestión
            </h1>
            <p className="text-xs font-semibold text-primary mt-0.5">
              Ft. Camila Suárez · Bóveda Cifrada E2EE
            </p>
          </div>

          {/* CASO 1: NO AUTENTICADO EN GOOGLE */}
          {!isAuthenticated ? (
            <div className="space-y-4">
              {firebaseConfigError ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive">
                  <div className="flex items-center gap-2 font-bold mb-1.5">
                    <ShieldAlert className="size-4 shrink-0" />
                    <span>Error de Configuración de Firebase</span>
                  </div>
                  <p className="text-foreground font-medium leading-relaxed">
                    {firebaseConfigError}
                  </p>
                  <p className="text-muted-foreground mt-2 text-[11px] leading-normal">
                    Se solicitó modo <code>real</code> pero las variables de entorno de producción están vacías. No se utilizará la configuración de desarrollo por motivos de seguridad clínica.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center mb-2">
                  Ingresa con tu correo autorizado o con tu cuenta de Google.
                </p>
              )}

              <button
                onClick={handleGoogleLogin}
                disabled={loading || Boolean(firebaseConfigError)}
                className="w-full flex items-center justify-center gap-3 py-3.5 px-4 rounded-xl border border-border bg-card hover:bg-muted/70 active:scale-[0.99] transition-all font-semibold text-sm text-foreground shadow-sm hover:shadow group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <div className="flex items-center gap-2">
                    <div className="size-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    <span>Conectando con Google...</span>
                  </div>
                ) : (
                  <>
                    <svg className="size-5 shrink-0 transition-transform group-hover:scale-105" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Iniciar sesión con Google (Firebase Auth)</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 pt-1">
                <div className="h-px flex-1 bg-border" />
                <span className="text-[11px] text-muted-foreground">o con tu correo</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handleEmailLogin} className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-foreground block mb-1">
                    Correo autorizado:
                  </label>
                  <div className="relative">
                    <Mail className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      className="input w-full text-sm pl-9"
                      placeholder="nombre@correo.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-foreground block mb-1">
                    Contraseña de la cuenta:
                  </label>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? "text" : "password"}
                      className="input w-full text-sm pr-10"
                      placeholder="Contraseña"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showLoginPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isEmailLogin || loading || Boolean(firebaseConfigError)}
                  className="btn-primary w-full text-sm py-2.5 flex items-center justify-center gap-2"
                >
                  {isEmailLogin ? (
                    <>
                      <RefreshCw className="size-4 animate-spin" />
                      <span>Verificando credenciales...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="size-4" />
                      <span>Ingresar</span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Esta pantalla no crea cuentas. El acceso lo habilita la profesional
                  responsable y queda registrado en las reglas de seguridad del servidor.
                </p>
              </form>

              {isGuestAllowed && !firebaseConfigError && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={loginAsGuest}
                    className="w-full text-xs text-muted-foreground hover:text-foreground py-1.5 transition-colors text-center inline-flex items-center justify-center gap-1.5 group"
                  >
                    <span>Acceso local de prueba (Emulador / UID Dev)</span>
                    <ArrowRight className="size-3 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              )}
            </div>
          ) : cryptoState.error ? (
            /* CASO DE ERROR AL VERIFICAR CLAVES CRIPTOGRÁFICAS */
            <div className="space-y-4">
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs">
                <div className="flex items-center gap-2 font-bold text-destructive">
                  <ShieldAlert className="size-4 shrink-0" />
                  <span>Error de Verificación Criptográfica</span>
                </div>
                <p className="text-foreground/90 font-medium mt-1.5 leading-relaxed">
                  {cryptoState.error}
                </p>
                <p className="text-muted-foreground mt-2">
                  Por seguridad estricta, no se permite el primer ingreso ni crear o sobrescribir claves mientras persista este error.
                </p>
              </div>
              <button
                type="button"
                onClick={() => user?.uid && initCryptoSession(user.uid)}
                className="btn-outline w-full text-xs py-2"
              >
                Reintentar verificación
              </button>
            </div>
          ) : cryptoState.isFirstTimeSetup ? (
            /* CASO 2: PRIMER INGRESO (CONFIGURACIÓN INICIAL E2EE) */
            <div className="space-y-4">
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-foreground">
                  <Sparkles className="size-4 text-primary" />
                  Primer Ingreso: Bóveda Cifrada E2EE
                </div>
                <p className="text-muted-foreground mt-1">
                  Tus historias clínicas se cifran en tu navegador con una clave de 256 bits derivada con PBKDF2 (600.000 iteraciones). Ni Google ni los servidores pueden leer tus datos.
                </p>
              </div>

              {setupStep === "password" ? (
                <form onSubmit={handlePrepareSetup} className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1">
                      Crea tu Contraseña Maestra (mínimo 12 caracteres):
                    </label>
                    <input
                      type="password"
                      className="input w-full text-sm"
                      placeholder="Contraseña robusta (ej. MiFisioSegura2026!)"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-foreground block mb-1">
                      Confirma tu Contraseña Maestra:
                    </label>
                    <input
                      type="password"
                      className="input w-full text-sm"
                      placeholder="Repite la contraseña"
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSettingUp || newPassword.length < MIN_PASSWORD_LENGTH}
                    className="btn-primary w-full text-sm py-2.5 flex items-center justify-center gap-2 mt-2"
                  >
                    {isSettingUp ? (
                      <>
                        <RefreshCw className="size-4 animate-spin" />
                        <span>Derivando claves con 600.000 iteraciones...</span>
                      </>
                    ) : (
                      <>
                        <KeyRound className="size-4" />
                        <span>Generar Claves y Código de Recuperación</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                /* PASO 2: MOSTRAR CÓDIGO DE RECUPERACIÓN UNA SOLA VEZ Y EXIGIR CONFIRMARLO */
                <form onSubmit={handleConfirmAndActivate} className="space-y-4">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-950 dark:text-amber-200">
                    <div className="flex items-center gap-1.5 font-bold mb-1">
                      <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      Código de Recuperación de Emergencia (160 bits)
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Se mostrará <b>una sola vez</b>. Si olvidas tu contraseña, este código es la <b>única forma</b> de recuperar tus expedientes. Cópialo o anótalo en papel.
                    </p>

                    <div className="mt-3 p-2.5 rounded-lg bg-card border border-border font-mono text-xs text-center font-bold text-foreground tracking-wider select-all break-all">
                      {generatedCode}
                    </div>

                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={copyRecoveryCode}
                        className="btn-outline btn-sm text-xs h-7 flex items-center gap-1 bg-card"
                      >
                        <Copy className="size-3" /> Copiar Código
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">
                      Confirmación obligatoria: escribe o pega el código para continuar:
                    </label>
                    <input
                      type="text"
                      className="input w-full text-xs font-mono text-center uppercase tracking-wider"
                      placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                      value={confirmationCodeInput}
                      onChange={(e) => setConfirmationCodeInput(e.target.value)}
                      required
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSettingUp || !confirmationCodeInput.trim()}
                    className="btn-primary w-full text-sm py-2.5 flex items-center justify-center gap-2"
                  >
                    {isSettingUp ? (
                      <>
                        <RefreshCw className="size-4 animate-spin" />
                        <span>Activando Bóveda en Firestore...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="size-4" />
                        <span>Confirmar y Activar Bóveda Cifrada</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          ) : isRecovering ? (
            /* CASO 3: RECUPERACIÓN CON CÓDIGO DE EMERGENCIA */
            <form onSubmit={handleRecovery} className="space-y-3">
              <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                <span className="font-bold text-foreground block mb-0.5">Recuperación de Emergencia</span>
                Ingresa tu código de 32 caracteres (8 bloques de 4) para asignar una nueva contraseña sin perder tus historias clínicas.
              </div>

              <div>
                <label className="text-xs font-medium text-foreground block mb-1">
                  Código de Recuperación:
                </label>
                <input
                  type="text"
                  className="input w-full text-xs font-mono text-center uppercase tracking-wider"
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-foreground block mb-1">
                  Nueva Contraseña Maestra (mínimo 12 caracteres):
                </label>
                <input
                  type="password"
                  className="input w-full text-sm"
                  placeholder="Nueva contraseña robusta"
                  value={recoveredNewPassword}
                  onChange={(e) => setRecoveredNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsRecovering(false)}
                  className="btn-outline flex-1 text-xs"
                >
                  Volver al Login
                </button>
                <button
                  type="submit"
                  disabled={isUnlocking}
                  className="btn-primary flex-1 text-xs"
                >
                  {isUnlocking ? "Desbloqueando..." : "Reestablecer"}
                </button>
              </div>
            </form>
          ) : (
            /* CASO 4: DESBLOQUEO HABITUAL (USUARIO EXISTENTE) */
            <form onSubmit={handleUnlock} className="space-y-4">
              <div className="text-center">
                <div className="inline-flex p-2.5 rounded-full bg-primary/10 text-primary mb-1">
                  <Lock className="size-5" />
                </div>
                <h2 className="text-base font-bold text-foreground">Bóveda Clínica Bloqueada</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Ingresa tu contraseña maestra para descifrar expedientes y agenda.
                </p>
              </div>

              <div className="relative">
                <input
                  type={showUnlockPassword ? "text" : "password"}
                  className="input w-full text-sm pr-10"
                  placeholder="Contraseña Maestra"
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowUnlockPassword(!showUnlockPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showUnlockPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={isUnlocking || !unlockPassword}
                className="btn-primary w-full text-sm py-2.5 flex items-center justify-center gap-2"
              >
                {isUnlocking ? (
                  <>
                    <RefreshCw className="size-4 animate-spin" />
                    <span>Desbloqueando con PBKDF2...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4" />
                    <span>Desbloquear Expedientes</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-[11px] pt-1">
                <button
                  type="button"
                  onClick={() => setIsRecovering(true)}
                  className="text-primary hover:underline"
                >
                  ¿Olvidaste tu contraseña? Usa tu código
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="text-muted-foreground hover:text-destructive"
                >
                  Cambiar de cuenta
                </button>
              </div>
            </form>
          )}

          {/* Footer de Seguridad */}
          <div className="mt-6 pt-5 border-t border-border/70 space-y-2">
            <div className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <b>Cero Conocimiento (Zero-Knowledge):</b> La clave DEK solo vive en memoria con <code>extractable: false</code>. Se destruye tras 20 min de inactividad.
              </span>
            </div>
          </div>
        </div>

        {/* Info pie */}
        <div className="text-center mt-3">
          <p className="text-[11px] text-muted-foreground">
            FisioGestión &copy; {new Date().getFullYear()} · Conectado a Firestore (Spark $0)
          </p>
        </div>
      </div>
    </div>
  );
}
