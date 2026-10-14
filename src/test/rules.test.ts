import { describe, expect, it } from "vitest";
import { cop, fDate, fTime, startOfWeek } from "@/lib/format";
import { postSessionTemplate, waLink, render, DEFAULT_TEMPLATES } from "@/lib/whatsapp";
import { assertEditable } from "@/lib/db";
import { planSummary } from "@/lib/plans";
import { encryptWith, decryptWith } from "@/lib/crypto";

describe("reglas FisioGestión", () => {
  it("formatea COP como $120.000", () => expect(cop(120000)).toBe("$120.000"));
  it("usa hora de Bogotá en 24h y dd/mm/yyyy", () => {
    expect(fTime("2026-10-08T20:30:00Z")).toBe("15:30");
    expect(fDate("2026-10-09T03:00:00Z")).toBe("08/10/2026");
  });
  it("la semana inicia el lunes", () => expect(startOfWeek("2026-10-11")).toBe("2026-10-05"));
  it("arma el enlace wa.me con prefijo 57", () =>
    expect(waLink("300 123 4567", "Hola")).toBe("https://wa.me/573001234567?text=Hola"));
  it("dispara plantilla de alta en la última sesión", () => {
    expect(postSessionTemplate(10, 10)).toBe("alta");
    expect(postSessionTemplate(4, 10)).toBe("resumen");
  });
  it("las plantillas incluyen el número 3023219066", () => {
    for (const t of Object.values(DEFAULT_TEMPLATES)) expect(t.body).toContain("3023219066");
  });
  it("resumen de sesión reemplaza variables", () =>
    expect(render("sesión {sesion_actual} de {total_sesiones}", { sesion_actual: 4, total_sesiones: 10 })).toBe("sesión 4 de 10"));
  it("bloquea registros firmados", () => {
    expect(() => assertEditable({ is_locked: true })).toThrow();
    expect(() => assertEditable({ is_locked: false })).not.toThrow();
  });
  it("calcula sesiones y saldo pendientes", () =>
    expect(planSummary({ total_sessions: 10, completed_sessions: 4, total_fee: 1200000, paid_amount: 500000 })).toMatchObject({ remaining: 6, pending: 700000 }));
  it("cifra con AES y descifra con la misma clave", () => {
    const c = encryptWith({ a: 1 }, "k");
    expect(c).not.toContain("\"a\"");
    expect(decryptWith(c, "k")).toEqual({ a: 1 });
    expect(() => decryptWith(c, "otra")).toThrow();
  });

  it("con VITE_FIREBASE_TARGET=real y variables reales vacías, reporta error y no usa dev", async () => {
    const { evaluateFirebaseConfig } = await import("@/lib/firebase");
    const emptyRealConfig = {
      apiKey: "",
      authDomain: "",
      projectId: "",
      storageBucket: "",
      messagingSenderId: "",
      appId: "",
    };

    const res = evaluateFirebaseConfig("real", emptyRealConfig);
    expect(res.isReal).toBe(true);
    expect(res.isConfigured).toBe(false);
    expect(res.isConfigError).toBe(true);
    expect(res.activeTarget).toBe("real"); // NUNCA dev
    expect(res.configErrorMessage).toContain("Configuración de Firebase incompleta");
  });

  it("con VITE_FIREBASE_TARGET=real y variables reales provistas, activa real sin error", async () => {
    const { evaluateFirebaseConfig } = await import("@/lib/firebase");
    const validRealConfig = {
      apiKey: "AIzaValidRealKey",
      authDomain: "real-prod.firebaseapp.com",
      projectId: "real-prod-project",
      storageBucket: "real-prod.appspot.com",
      messagingSenderId: "123456789",
      appId: "1:123456789:web:abcdef",
    };

    const res = evaluateFirebaseConfig("real", validRealConfig);
    expect(res.isReal).toBe(true);
    expect(res.isConfigured).toBe(true);
    expect(res.isConfigError).toBe(false);
    expect(res.activeTarget).toBe("real");
    expect(res.configErrorMessage).toBeNull();
  });

  it("con VITE_FIREBASE_TARGET=dev, activa dev sin error", async () => {
    const { evaluateFirebaseConfig } = await import("@/lib/firebase");
    const res = evaluateFirebaseConfig("dev", {
      apiKey: "",
      authDomain: "",
      projectId: "",
      storageBucket: "",
      messagingSenderId: "",
      appId: "",
    });
    expect(res.isReal).toBe(false);
    expect(res.isConfigError).toBe(false);
    expect(res.activeTarget).toBe("dev");
  });
});
