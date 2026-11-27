import { describe, expect, it } from "vitest";
import { assertPatientContactUpdate } from "./patient.ts";

/**
 * La edición de contacto solo valida lo que llega: corregir un teléfono no debe exigir reenviar el
 * nombre completo. Y borrar un dato es una intención válida, por eso `null` se acepta.
 */
describe("assertPatientContactUpdate", () => {
  it("acepta un cambio de teléfono suelto", () => {
    expect(() => assertPatientContactUpdate({ phone: "1145556666" })).not.toThrow();
  });

  it("acepta un teléfono con guiones y espacios", () => {
    expect(() => assertPatientContactUpdate({ phone: "+54 11 4555-6666" })).not.toThrow();
  });

  it("rechaza un correo con forma inválida", () => {
    expect(() => assertPatientContactUpdate({ email: "sin-arroba" })).toThrow(/correo inválido/);
  });

  it("rechaza un teléfono demasiado corto", () => {
    expect(() => assertPatientContactUpdate({ phone: "123" })).toThrow(/teléfono inválido/);
  });

  it("permite borrar el correo con null", () => {
    expect(() => assertPatientContactUpdate({ email: null })).not.toThrow();
  });

  it("exige nombre y apellido cuando se cambia el nombre", () => {
    expect(() => assertPatientContactUpdate({ fullName: "Ana" })).toThrow(/nombre y apellido/);
  });

  it("rechaza una edición vacía", () => {
    expect(() => assertPatientContactUpdate({})).toThrow(/nada para actualizar/);
  });
});
