import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "fake-indexeddb/auto";
import { getRouter } from "../router";
import { LoginScreen } from "../components/LoginScreen";
import { signInAsGuest, isGuestAccessAllowed } from "../lib/auth";

describe("Smoke Test de Arranque de la Aplicación", () => {
  it("carga e inicializa el router y todos los módulos de rutas sin errores de importación", async () => {
    // 1. Verificar inicialización de router y árbol de rutas
    const router = getRouter();
    expect(router).toBeDefined();

    // 2. Importación dinámica de todas las páginas principales para verificar resolución de módulos
    const [
      rootModule,
      indexModule,
      respaldoModule,
      configuracionModule,
      agendaModule,
      pacientesModule,
      historiasModule,
      pagosModule,
      dbModule,
      authModule,
      cryptoSessionModule,
    ] = await Promise.all([
      import("../routes/__root"),
      import("../routes/index"),
      import("../routes/respaldo"),
      import("../routes/configuracion"),
      import("../routes/agenda"),
      import("../routes/pacientes.index"),
      import("../routes/historias"),
      import("../routes/pagos"),
      import("../lib/db"),
      import("../lib/auth"),
      import("../lib/cryptoSession"),
    ]);

    expect(rootModule.Route).toBeDefined();
    expect(indexModule.Route).toBeDefined();
    expect(respaldoModule.Route).toBeDefined();
    expect(configuracionModule.Route).toBeDefined();
    expect(agendaModule.Route).toBeDefined();
    expect(pacientesModule.Route).toBeDefined();
    expect(historiasModule.Route).toBeDefined();
    expect(pagosModule.Route).toBeDefined();

    // 3. Verificar que db exporta las funciones esperadas
    expect(dbModule.getRow).toBeDefined();
    expect(dbModule.saveRow).toBeDefined();
    expect(dbModule.listRows).toBeDefined();
    expect(dbModule.removeRow).toBeDefined();
    expect(dbModule.useRows).toBeDefined();
    expect(dbModule.useRow).toBeDefined();

    // 4. Verificar que auth y cryptoSession exportan funciones de autenticación E2EE
    expect(authModule.useAuth).toBeDefined();
    expect(cryptoSessionModule.initCryptoSession).toBeDefined();
    expect(cryptoSessionModule.unlockSession).toBeDefined();
  });

  it("renderiza la pantalla de Login y Criptografía sin errores en el cliente", () => {
    render(<LoginScreen />);
    expect(screen.getByRole("heading", { name: /FisioGestión/i })).toBeInTheDocument();
    expect(screen.getByText(/Iniciar sesión con Google/i)).toBeInTheDocument();
    expect(screen.getByText(/Cero Conocimiento/i)).toBeInTheDocument();
  });

  it("con import.meta.env.DEV en falso, el botón de acceso de prueba no se renderiza y signInAsGuest rechaza el acceso", () => {
    const originalDev = import.meta.env.DEV;
    const originalEmulator = import.meta.env["VITE_USE_FIREBASE_EMULATOR"];
    try {
      (import.meta.env as any).DEV = false;
      (import.meta.env as any)["VITE_USE_FIREBASE_EMULATOR"] = "true";

      // 1. isGuestAccessAllowed debe retornar false
      expect(isGuestAccessAllowed()).toBe(false);

      // 2. signInAsGuest debe rechazar el acceso lanzando un error
      expect(() => signInAsGuest()).toThrow(/deshabilitado/i);

      // 3. En la pantalla de login, el botón no se renderiza
      render(<LoginScreen />);
      expect(screen.queryByText(/Acceso local de prueba/i)).not.toBeInTheDocument();
    } finally {
      (import.meta.env as any).DEV = originalDev;
      (import.meta.env as any)["VITE_USE_FIREBASE_EMULATOR"] = originalEmulator;
    }
  });

  it("con import.meta.env.DEV en verdadero pero sin emulador, tampoco se renderiza ni se permite", () => {
    const originalDev = import.meta.env.DEV;
    const originalEmulator = import.meta.env["VITE_USE_FIREBASE_EMULATOR"];
    try {
      (import.meta.env as any).DEV = true;
      (import.meta.env as any)["VITE_USE_FIREBASE_EMULATOR"] = "false";

      expect(isGuestAccessAllowed()).toBe(false);
      expect(() => signInAsGuest()).toThrow(/deshabilitado/i);
    } finally {
      (import.meta.env as any).DEV = originalDev;
      (import.meta.env as any)["VITE_USE_FIREBASE_EMULATOR"] = originalEmulator;
    }
  });
});
