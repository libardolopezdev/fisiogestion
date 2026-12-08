import { describe, it, expect } from "vitest";
import { describeAuthError } from "@/lib/auth";

describe("describeAuthError", () => {
  it("traduce credenciales incorrectas sin revelar si el correo existe", () => {
    const porCredencial = describeAuthError("auth/invalid-credential");
    expect(porCredencial).toBe(describeAuthError("auth/user-not-found"));
    expect(porCredencial).toBe(describeAuthError("auth/wrong-password"));
    expect(porCredencial).toContain("correo o la contraseña");
  });

  it("avisa cuando el correo está mal escrito", () => {
    expect(describeAuthError("auth/invalid-email")).toContain("formato");
  });

  it("avisa cuando la cuenta fue deshabilitada", () => {
    expect(describeAuthError("auth/user-disabled")).toContain("deshabilitada");
  });

  it("avisa cuando hay demasiados intentos seguidos", () => {
    expect(describeAuthError("auth/too-many-requests")).toContain("intentos");
  });

  it("distingue un problema de red de un error de credenciales", () => {
    expect(describeAuthError("auth/network-request-failed")).toContain("conexión");
  });

  it("da un mensaje genérico ante un código desconocido o ausente", () => {
    expect(describeAuthError("auth/algo-que-no-conocemos")).toContain("No se pudo iniciar sesión");
    expect(describeAuthError()).toContain("No se pudo iniciar sesión");
  });

  it("nunca devuelve el código crudo de Firebase", () => {
    const codigos = [
      "auth/invalid-credential",
      "auth/invalid-email",
      "auth/user-disabled",
      "auth/too-many-requests",
      "auth/network-request-failed",
      "auth/desconocido",
    ];
    for (const codigo of codigos) {
      expect(describeAuthError(codigo)).not.toContain("auth/");
    }
  });
});
