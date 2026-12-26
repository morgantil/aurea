import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { assertCriteria, assertEditable, PREDEFINED_SEGMENTS } from "./segment.ts";

describe("assertCriteria", () => {
  it("acepta una lista válida de criterios", () => {
    expect(() =>
      assertCriteria([
        { field: "balance", op: ">", value: 0 },
        { field: "tag", op: "=", value: "vip" },
      ]),
    ).not.toThrow();
  });

  it("rechaza una lista vacía", () => {
    expect(() => assertCriteria([])).toThrow(/al menos un criterio/);
  });

  it("rechaza algo que no es una lista", () => {
    expect(() => assertCriteria({ field: "balance" })).toThrow(DomainError);
    expect(() => assertCriteria("balance > 0")).toThrow(DomainError);
  });

  it("rechaza un campo desconocido", () => {
    expect(() => assertCriteria([{ field: "nombre", op: "=", value: "Ana" }])).toThrow(
      /campo de criterio desconocido/,
    );
  });

  it("rechaza un operador que ese campo no admite", () => {
    expect(() => assertCriteria([{ field: "tag", op: ">", value: "vip" }])).toThrow(
      /no admite el operador/,
    );
  });

  it("rechaza el tipo de valor equivocado para el campo", () => {
    expect(() => assertCriteria([{ field: "balance", op: ">", value: "mucho" }])).toThrow(
      /valor numérico/,
    );
    expect(() =>
      assertCriteria([{ field: "has_upcoming_appointment", op: "=", value: "si" }]),
    ).toThrow(/true\/false/);
    expect(() => assertCriteria([{ field: "tag", op: "=", value: 5 }])).toThrow(/valor de texto/);
  });

  it("rechaza un estado de cliente que no existe", () => {
    expect(() => assertCriteria([{ field: "status", op: "=", value: "vip" }])).toThrow(
      /estado de cliente desconocido/,
    );
  });

  it("acepta disconforme como estado de cliente válido (CLI-06)", () => {
    expect(() =>
      assertCriteria([{ field: "status", op: "=", value: "dissatisfied" }]),
    ).not.toThrow();
  });

  it("rechaza más de diez criterios", () => {
    const muchos = Array.from({ length: 11 }, () => ({
      field: "balance",
      op: ">" as const,
      value: 0,
    }));
    expect(() => assertCriteria(muchos)).toThrow(/no admite más de 10/);
  });
});

describe("assertEditable", () => {
  it("permite editar un segmento propio", () => {
    expect(() => assertEditable({ is_predefined: false })).not.toThrow();
  });

  it("rechaza editar un segmento predefinido", () => {
    expect(() => assertEditable({ is_predefined: true })).toThrow(/no se edita/);
  });
});

describe("PREDEFINED_SEGMENTS", () => {
  it("son exactamente los seis de RET-02, cada uno con un criterio válido", () => {
    expect(PREDEFINED_SEGMENTS).toHaveLength(6);
    const codigos = PREDEFINED_SEGMENTS.map((s) => s.code);
    expect(new Set(codigos).size).toBe(6);
    for (const segmento of PREDEFINED_SEGMENTS) {
      expect(() => assertCriteria(segmento.criteria)).not.toThrow();
    }
  });
});
