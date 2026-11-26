import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertBreakGlassReason,
  assertContentValid,
  assertEditable,
  assertSignable,
  canSign,
  decideAccess,
  redactForLog,
  type TemplateDefinition,
  validateContent,
} from "./record.ts";

const PLANTILLA: TemplateDefinition = {
  fields: [
    { key: "motivo", label: "Motivo", type: "text", required: true },
    { key: "peso", label: "Peso", type: "number", required: false },
    { key: "alergias", label: "Alergias", type: "text", required: true },
  ],
};

describe("contenido", () => {
  it("exige los campos obligatorios", () => {
    expect(validateContent(PLANTILLA, { motivo: "control" }).missing).toEqual(["alergias"]);
    expect(validateContent(PLANTILLA, { motivo: "control", alergias: "ninguna" }).missing).toEqual(
      [],
    );
  });

  it("considera vacío un campo obligatorio en blanco", () => {
    expect(validateContent(PLANTILLA, { motivo: "control", alergias: "  " }).missing).toEqual([
      "alergias",
    ]);
  });

  it("rechaza campos que la plantilla no define", () => {
    const resultado = validateContent(PLANTILLA, {
      motivo: "control",
      alergias: "ninguna",
      inventado: 1,
    });
    expect(resultado.unknown).toEqual(["inventado"]);
    expect(() =>
      assertContentValid(PLANTILLA, { motivo: "control", alergias: "ninguna", inventado: 1 }),
    ).toThrow(/no define/);
  });
});

describe("firma", () => {
  it("solo un borrador se edita", () => {
    expect(() => assertEditable("draft")).not.toThrow();
    expect(() => assertEditable("signed")).toThrow(/enmienda/);
    expect(() => assertEditable("amended")).toThrow(DomainError);
  });

  it("firmar exige autor identificado", () => {
    expect(canSign("draft")).toBe(true);
    expect(canSign("signed")).toBe(false);
    expect(() => assertSignable("draft", undefined)).toThrow(/profesional identificado/);
    expect(() => assertSignable("signed", "u1")).toThrow(/ya está firmada/);
  });
});

describe("acceso", () => {
  it("con turno activo se permite sin motivo", () => {
    expect(decideAccess({ hasActiveAppointment: true, sameBranch: false })).toEqual({
      allowed: true,
      breakGlass: false,
    });
  });

  it("en la misma sucursal se permite", () => {
    expect(decideAccess({ hasActiveAppointment: false, sameBranch: true }).allowed).toBe(true);
  });

  it("fuera de todo, exige motivo concreto y marca el acceso", () => {
    expect(decideAccess({ hasActiveAppointment: false, sameBranch: false }).allowed).toBe(false);
    expect(
      decideAccess({
        hasActiveAppointment: false,
        sameBranch: false,
        reason: "la paciente llegó a urgencias por una reacción",
      }),
    ).toEqual({ allowed: true, breakGlass: true });
  });

  it("un motivo genérico no habilita el acceso de emergencia", () => {
    expect(() => assertBreakGlassReason("urgencia")).toThrow(/concreto/);
    expect(() => assertBreakGlassReason(undefined)).toThrow(DomainError);
  });
});

describe("redacción", () => {
  it("no expone contenido clínico en el registro", () => {
    const redactado = redactForLog({
      recordId: "r1",
      content: { diagnostico: "x" },
      status: "signed",
    });
    expect(redactado.content).toBe("[redactado]");
    expect(redactado.recordId).toBe("r1");
  });
});
