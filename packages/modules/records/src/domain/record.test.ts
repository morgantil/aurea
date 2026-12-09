import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertBreakGlassReason,
  assertContentValid,
  assertEditable,
  assertFileField,
  assertSignable,
  canSign,
  computeCalculatedFields,
  decideAccess,
  evaluateFormula,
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

describe("campo calculado (REG-02, HU-115)", () => {
  const PLANTILLA_IMC: TemplateDefinition = {
    fields: [
      { key: "peso", label: "Peso (kg)", type: "number", required: true },
      { key: "altura", label: "Altura (m)", type: "number", required: true },
      {
        key: "imc",
        label: "IMC",
        type: "calculated",
        required: false,
        formula: "peso/(altura*altura)",
      },
    ],
  };

  it("evalúa una fórmula simple con los valores de otros campos", () => {
    expect(evaluateFormula("peso/(altura*altura)", { peso: 72, altura: 1.8 })).toBeCloseTo(
      72 / (1.8 * 1.8),
      6,
    );
    expect(evaluateFormula("(a+b)*c", { a: 2, b: 3, c: 4 })).toBe(20);
  });

  it("devuelve undefined si falta un campo que la fórmula necesita", () => {
    expect(evaluateFormula("peso/(altura*altura)", { peso: 72 })).toBeUndefined();
  });

  it("devuelve undefined ante una fórmula inválida, no lanza", () => {
    expect(evaluateFormula("peso/(altura", { peso: 72, altura: 1.8 })).toBeUndefined();
    expect(evaluateFormula("", {})).toBeUndefined();
  });

  it("una división por cero no rompe, queda sin valor", () => {
    expect(evaluateFormula("peso/altura", { peso: 72, altura: 0 })).toBeUndefined();
  });

  it("computeCalculatedFields completa el campo calculado a partir de los demás", () => {
    const resultado = computeCalculatedFields(PLANTILLA_IMC, { peso: 72, altura: 1.8 });
    expect(resultado.imc).toBeCloseTo(72 / (1.8 * 1.8), 6);
  });

  it("sin los datos que la fórmula necesita, el campo calculado queda ausente, no en cero", () => {
    const resultado = computeCalculatedFields(PLANTILLA_IMC, { peso: 72 });
    expect(resultado).not.toHaveProperty("imc");
  });

  it("lo que mande el cliente para un campo calculado se ignora y se recalcula", () => {
    const resultado = computeCalculatedFields(PLANTILLA_IMC, {
      peso: 72,
      altura: 1.8,
      imc: "lo que sea",
    });
    expect(resultado.imc).toBeCloseTo(72 / (1.8 * 1.8), 6);
  });
});

describe("campo de archivo e imagen (REG-02, HU-119)", () => {
  const PLANTILLA_ARCHIVO: TemplateDefinition = {
    fields: [
      { key: "motivo", label: "Motivo", type: "text", required: true },
      { key: "estudio", label: "Estudio adjunto", type: "file", required: false },
      { key: "foto", label: "Foto clínica", type: "image", required: false },
    ],
  };

  it("acepta subir a una clave de tipo archivo o imagen", () => {
    expect(() => assertFileField(PLANTILLA_ARCHIVO, "estudio")).not.toThrow();
    expect(() => assertFileField(PLANTILLA_ARCHIVO, "foto")).not.toThrow();
  });

  it("rechaza subir a una clave que no es de tipo archivo ni imagen", () => {
    expect(() => assertFileField(PLANTILLA_ARCHIVO, "motivo")).toThrow(DomainError);
    expect(() => assertFileField(PLANTILLA_ARCHIVO, "motivo")).toThrow(/archivo ni imagen/);
  });

  it("rechaza subir a una clave que no existe en la plantilla", () => {
    expect(() => assertFileField(PLANTILLA_ARCHIVO, "inventado")).toThrow(DomainError);
  });

  it("un campo de archivo satisface el requerido con el identificador del documento como texto", () => {
    expect(
      validateContent(
        { fields: [{ key: "estudio", label: "Estudio", type: "file", required: true }] },
        { estudio: "0199...documentId" },
      ).missing,
    ).toEqual([]);
  });
});

describe("campo de firma (REG-02, HU-115)", () => {
  const PLANTILLA_FIRMA: TemplateDefinition = {
    fields: [
      {
        key: "consentimiento",
        label: "Firma de consentimiento",
        type: "signature",
        required: true,
      },
    ],
  };

  it("un campo de firma obligatorio y vacío cuenta como faltante, igual que cualquier texto", () => {
    expect(validateContent(PLANTILLA_FIRMA, {}).missing).toEqual(["consentimiento"]);
    expect(validateContent(PLANTILLA_FIRMA, { consentimiento: "" }).missing).toEqual([
      "consentimiento",
    ]);
  });

  it("un trazo guardado como texto satisface el campo de firma", () => {
    const trazo = "M0,0 L10,10 L20,0";
    expect(validateContent(PLANTILLA_FIRMA, { consentimiento: trazo }).missing).toEqual([]);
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
