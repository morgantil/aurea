import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertConcept,
  assertKind,
  assertPoints,
  assertRuleApplicable,
  assertSufficientBalance,
  type LoyaltyRule,
} from "./loyalty.ts";

describe("assertKind", () => {
  it("acepta earn y redeem", () => {
    expect(() => assertKind("earn")).not.toThrow();
    expect(() => assertKind("redeem")).not.toThrow();
  });

  it("rechaza un tipo inventado", () => {
    expect(() => assertKind("bonus")).toThrow(DomainError);
  });
});

describe("assertConcept", () => {
  it("rechaza vacío", () => {
    expect(() => assertConcept("")).toThrow(DomainError);
    expect(() => assertConcept("   ")).toThrow(DomainError);
  });

  it("acepta un concepto con contenido", () => {
    expect(() => assertConcept("compra-mostrador")).not.toThrow();
  });
});

describe("assertPoints", () => {
  it("rechaza cero, negativos y no enteros", () => {
    expect(() => assertPoints(0)).toThrow(DomainError);
    expect(() => assertPoints(-5)).toThrow(DomainError);
    expect(() => assertPoints(1.5)).toThrow(DomainError);
  });

  it("acepta un entero positivo", () => {
    expect(() => assertPoints(10)).not.toThrow();
  });
});

function regla(parcial: Partial<LoyaltyRule> = {}): LoyaltyRule {
  return {
    id: "r1",
    kind: "earn",
    points: 10,
    active: true,
    validFrom: null,
    validUntil: null,
    ...parcial,
  };
}

describe("assertRuleApplicable", () => {
  it("rechaza una regla inactiva", () => {
    expect(() => assertRuleApplicable(regla({ active: false }))).toThrow(DomainError);
  });

  it("rechaza antes de su validFrom", () => {
    const futuro = new Date(Date.now() + 86_400_000).toISOString();
    expect(() => assertRuleApplicable(regla({ validFrom: futuro }))).toThrow(DomainError);
  });

  it("rechaza después de su validUntil", () => {
    const pasado = new Date(Date.now() - 86_400_000).toISOString();
    expect(() => assertRuleApplicable(regla({ validUntil: pasado }))).toThrow(DomainError);
  });

  it("acepta una regla activa, sin vigencia o dentro de ella", () => {
    expect(() => assertRuleApplicable(regla())).not.toThrow();
    const desde = new Date(Date.now() - 86_400_000).toISOString();
    const hasta = new Date(Date.now() + 86_400_000).toISOString();
    expect(() =>
      assertRuleApplicable(regla({ validFrom: desde, validUntil: hasta })),
    ).not.toThrow();
  });
});

describe("assertSufficientBalance", () => {
  it("rechaza canjear más de lo que hay", () => {
    expect(() => assertSufficientBalance(100, 500)).toThrow(DomainError);
  });

  it("permite canjear exactamente lo que hay o menos", () => {
    expect(() => assertSufficientBalance(500, 500)).not.toThrow();
    expect(() => assertSufficientBalance(600, 500)).not.toThrow();
  });
});
