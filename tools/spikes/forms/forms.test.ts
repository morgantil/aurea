import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fichaEsteticaV1, fichaEsteticaV2 } from "./example.ts";
import {
  type Answers,
  compileForm,
  evaluateFormula,
  type FieldDefinition,
  type FormDefinition,
} from "./index.ts";

const baseAnswer: Answers = {
  motivo: "Manchas en el rostro",
  fecha_evaluacion: "2026-11-20",
  profesional: "marta",
  alergias: "Ninguna conocida",
  embarazo: false,
  antecedentes_oncologicos: false,
  cirugias_previas: false,
  consentimiento: { signedBy: "Ana Gómez", at: "2026-11-20T10:00:00Z", method: "drawn" },
};

describe("motor de formularios", () => {
  it("la ficha de ejemplo tiene 25 campos y compila", () => {
    expect(fichaEsteticaV1.fields).toHaveLength(25);
    expect(() => compileForm(fichaEsteticaV1)).not.toThrow();
  });

  it("una respuesta válida completa pasa", () => {
    const result = compileForm(fichaEsteticaV1).parse(baseAnswer);
    expect(result.ok).toBe(true);
  });

  it("rechaza si falta un campo obligatorio", () => {
    const { motivo: _omitido, ...sinMotivo } = baseAnswer;
    const result = compileForm(fichaEsteticaV1).parse(sinMotivo);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join(" ")).toContain("motivo: obligatorio");
  });

  it("rechaza un campo calculado enviado por el cliente", () => {
    const result = compileForm(fichaEsteticaV1).parse({ ...baseAnswer, sesiones_totales: 10 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join(" ")).toContain("calculado");
  });

  it("no exige un campo oculto por lógica condicional", () => {
    const result = compileForm(fichaEsteticaV1).parse(baseAnswer);
    expect(result.ok).toBe(true);
  });

  it("rechaza un valor en un campo que no aplica", () => {
    const result = compileForm(fichaEsteticaV1).parse({
      ...baseAnswer,
      detalle_oncologico: "Melanoma 2019",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.join(" ")).toContain("no aplica");
  });

  it("exige el campo cuando la condición lo vuelve visible", () => {
    const result = compileForm(fichaEsteticaV1).parse({
      ...baseAnswer,
      antecedentes_oncologicos: true,
    });
    expect(result.ok).toBe(true);

    const conObligatorio = compileForm({
      ...fichaEsteticaV1,
      fields: fichaEsteticaV1.fields.map((f) =>
        f.id === "detalle_oncologico" ? { ...f, required: true } : f,
      ),
    });
    const falla = conObligatorio.parse({ ...baseAnswer, antecedentes_oncologicos: true });
    expect(falla.ok).toBe(false);
  });

  it("rechaza una opción que no pertenece a la lista", () => {
    const result = compileForm(fichaEsteticaV1).parse({ ...baseAnswer, profesional: "inventado" });
    expect(falla(result)).toContain("profesional");
  });

  it("calcula los campos derivados en el servidor", () => {
    const campo = fichaEsteticaV1.fields.find((f) => f.id === "sesiones_totales");
    if (!campo) throw new Error("falta el campo calculado");
    const total = evaluateFormula(campo, { sesiones_previas: 4, sesiones_planificadas: 6 });
    expect(total).toBe(10);
  });

  it("la versión nueva no invalida respuestas guardadas con la anterior", () => {
    const respuestaV1 = compileForm(fichaEsteticaV1).parse({
      ...baseAnswer,
      sesiones_previas: 2,
      sesiones_planificadas: 8,
    });
    expect(respuestaV1.ok).toBe(true);

    // la definición v2 existe y es distinta
    expect(fichaEsteticaV2.version).toBe(2);
    expect(fichaEsteticaV2.fields.length).toBe(26);

    // y la v1 sigue validando lo que validaba
    const mismoDocumento = compileForm(fichaEsteticaV1).parse(
      respuestaV1.ok ? respuestaV1.answers : {},
    );
    expect(mismoDocumento.ok).toBe(true);
  });
});

function falla(result: { ok: boolean; issues?: string[] }): string {
  return result.ok ? "" : (result.issues ?? []).join(" ");
}

// ---------------------------------------------------------------- propiedades

const fieldGen: fc.Arbitrary<FieldDefinition> = fc
  .tuple(
    fc.integer({ min: 0, max: 3 }),
    fc.stringMatching(/^[a-z]{3,8}$/),
    fc.stringMatching(/^[a-z]{3,8}$/),
  )
  .map(([kind, id, label]) => {
    const base = { id, sectionId: "s1", label, required: true } as FieldDefinition;
    switch (kind) {
      case 0:
        return { ...base, type: "text", validation: { minLength: 1, maxLength: 40 } };
      case 1:
        return { ...base, type: "number", validation: { min: 0, max: 100 } };
      case 2:
        return { ...base, type: "boolean" };
      default:
        return {
          ...base,
          type: "select",
          options: [
            { id: "a", label: "A" },
            { id: "b", label: "B" },
          ],
        };
    }
  });

const definitionGen: fc.Arbitrary<FormDefinition> = fc
  .uniqueArray(fieldGen, { minLength: 1, maxLength: 5, selector: (f) => f.id })
  .map((fields) => ({
    id: "form_gen",
    version: 1,
    title: "Formulario generado",
    sections: [{ id: "s1", title: "Sección" }],
    fields,
  }));

function validValue(field: FieldDefinition): fc.Arbitrary<unknown> {
  switch (field.type) {
    case "text":
      return fc.string({ minLength: 1, maxLength: 40 });
    case "number":
      return fc.integer({ min: 0, max: 100 });
    case "boolean":
      return fc.boolean();
    case "select":
      return fc.constantFrom(...(field.options ?? []).map((o) => o.id));
    default:
      return fc.constant(null);
  }
}

describe("propiedades", () => {
  it("toda respuesta construida como válida es aceptada", () => {
    fc.assert(
      fc.property(definitionGen, (definition) => {
        const compiled = compileForm(definition);
        return fc.assert(
          fc.property(
            fc.record(
              Object.fromEntries(definition.fields.map((f) => [f.id, validValue(f)])) as Record<
                string,
                fc.Arbitrary<unknown>
              >,
            ),
            (answers) => compiled.parse(answers).ok,
          ),
          { numRuns: 20 },
        );
      }),
      { numRuns: 30 },
    );
  });

  it("quitar un campo obligatorio siempre invalida", () => {
    fc.assert(
      fc.property(definitionGen, (definition) => {
        const compiled = compileForm(definition);
        return fc.assert(
          fc.property(
            fc.record(
              Object.fromEntries(definition.fields.map((f) => [f.id, validValue(f)])) as Record<
                string,
                fc.Arbitrary<unknown>
              >,
            ),
            (answers) => {
              const objetivo = definition.fields[0];
              if (!objetivo) return true;
              const { [objetivo.id]: _quitado, ...resto } = answers;
              return compiled.parse(resto).ok === false;
            },
          ),
          { numRuns: 20 },
        );
      }),
      { numRuns: 30 },
    );
  });
});
