import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertFeeRate,
  assertNotSettled,
  assertPeriodNotSettled,
  assertReversible,
  assertRule,
  assertSettleable,
  assertSettlementPayable,
  type CommissionRule,
  computeCommission,
  type FeeRate,
  resolveFeeRate,
  resolveRule,
  ruleApplies,
  settlementPeriod,
  summarizeSettlement,
} from "./commission.ts";

const regla = (overrides: Partial<CommissionRule> & { id: string }): CommissionRule => ({
  id: overrides.id,
  scope: overrides.scope ?? "all",
  serviceId: overrides.serviceId ?? null,
  categoryId: overrides.categoryId ?? null,
  kind: overrides.kind ?? "percent",
  value: overrides.value ?? 3000n,
  validFrom: overrides.validFrom ?? "2026-01-01",
  validTo: overrides.validTo ?? null,
});

describe("vigencia de reglas", () => {
  it("respeta el rango de fechas", () => {
    const conFin = regla({ id: "a", validFrom: "2026-01-01", validTo: "2026-05-31" });
    expect(ruleApplies(conFin, "2026-03-15")).toBe(true);
    expect(ruleApplies(conFin, "2026-06-01")).toBe(false);
    expect(ruleApplies(conFin, "2025-12-31")).toBe(false);
  });
});

describe("resolución de regla", () => {
  const reglas = [
    regla({ id: "general", scope: "all", value: 2000n }),
    regla({ id: "categoria", scope: "category", categoryId: "c1", value: 3000n }),
    regla({ id: "servicio", scope: "service", serviceId: "s1", value: 4000n }),
  ];

  it("el servicio puntual gana sobre categoría y general", () => {
    expect(
      resolveRule(reglas, { onDate: "2026-06-01", serviceId: "s1", categoryId: "c1" })?.id,
    ).toBe("servicio");
  });

  it("sin servicio puntual, gana la categoría", () => {
    expect(
      resolveRule(reglas, { onDate: "2026-06-01", serviceId: "s2", categoryId: "c1" })?.id,
    ).toBe("categoria");
  });

  it("sin coincidencias puntuales, gana la general", () => {
    expect(
      resolveRule(reglas, { onDate: "2026-06-01", serviceId: "s9", categoryId: "c9" })?.id,
    ).toBe("general");
  });

  it("sin reglas vigentes devuelve vacío, no un error", () => {
    expect(
      resolveRule(reglas, { onDate: "2020-01-01", serviceId: "s1", categoryId: "c1" }),
    ).toBeUndefined();
  });
});

describe("cálculo", () => {
  it("aplica porcentaje en puntos básicos", () => {
    expect(computeCommission(50_000n, regla({ id: "x", value: 3000n }))).toBe(15_000n);
    expect(computeCommission(45_000n, regla({ id: "x", value: 3300n }))).toBe(14_850n);
  });

  it("aplica importe fijo", () => {
    expect(computeCommission(50_000n, regla({ id: "x", kind: "fixed", value: 8_000n }))).toBe(
      8_000n,
    );
  });

  it("la comisión nunca supera la base", () => {
    expect(computeCommission(1_000n, regla({ id: "x", kind: "fixed", value: 99_999n }))).toBe(
      1_000n,
    );
    expect(computeCommission(1_000n, regla({ id: "x", value: 10_000n }))).toBe(1_000n);
  });

  it("sin regla o sin base, no hay comisión", () => {
    expect(computeCommission(50_000n, undefined)).toBe(0n);
    expect(computeCommission(0n, regla({ id: "x" }))).toBe(0n);
  });
});

describe("validación de reglas", () => {
  it("rechaza porcentajes imposibles y valores negativos", () => {
    expect(() => assertRule({ kind: "percent", scope: "all", value: 10_001n })).toThrow(/100/);
    expect(() => assertRule({ kind: "fixed", scope: "all", value: -1n })).toThrow(/negativo/);
  });

  it("exige el objetivo de la regla", () => {
    expect(() => assertRule({ kind: "percent", scope: "service", value: 1000n })).toThrow(
      /servicio/,
    );
    expect(() => assertRule({ kind: "percent", scope: "category", value: 1000n })).toThrow(
      /categoría/,
    );
    expect(() => assertRule({ kind: "percent", scope: "all", value: 1000n })).not.toThrow();
  });
});

describe("liquidación", () => {
  const devengos = [
    { appointmentId: "a1", baseMinor: 50_000n, amountMinor: 15_000n, earnedOn: "2026-06-02" },
    { appointmentId: "a2", baseMinor: 40_000n, amountMinor: 12_000n, earnedOn: "2026-06-05" },
  ];

  it("suma los devengos del período", () => {
    const resumen = summarizeSettlement(devengos);
    expect(resumen.totalMinor).toBe(27_000n);
    expect(resumen.count).toBe(2);
  });

  it("sin devengos no se liquida", () => {
    expect(() => assertSettleable([], { start: "2026-06-01", end: "2026-06-15" })).toThrow(
      /no hay comisiones/,
    );
  });

  it("un devengo fuera del período se rechaza", () => {
    expect(() => assertSettleable(devengos, { start: "2026-06-01", end: "2026-06-03" })).toThrow(
      /fuera del período/,
    );
  });

  it("no se liquida dos veces", () => {
    expect(() => assertNotSettled("settled")).toThrow(DomainError);
    expect(() => assertNotSettled("accrued")).not.toThrow();
  });

  it("arma las quincenas del mes", () => {
    expect(settlementPeriod("2026-06", 1)).toEqual({ start: "2026-06-01", end: "2026-06-15" });
    expect(settlementPeriod("2026-06", 2)).toEqual({ start: "2026-06-16", end: "2026-06-30" });
    expect(settlementPeriod("2026-02", 2)).toEqual({ start: "2026-02-16", end: "2026-02-28" });
  });

  it("no se liquida un período que ya tiene una liquidación vigente, aunque haya devengos nuevos", () => {
    const existentes = [{ start: "2026-06-01", end: "2026-06-15" }];
    expect(() =>
      assertPeriodNotSettled(existentes, { start: "2026-06-01", end: "2026-06-15" }),
    ).toThrow(DomainError);
    expect(() =>
      assertPeriodNotSettled(existentes, { start: "2026-06-01", end: "2026-06-15" }),
    ).toThrow(/se superpone/);
  });

  it("no bloquea un período distinto, aunque sea del mismo profesional", () => {
    const existentes = [{ start: "2026-06-01", end: "2026-06-15" }];
    expect(() =>
      assertPeriodNotSettled(existentes, { start: "2026-06-16", end: "2026-06-30" }),
    ).not.toThrow();
  });

  it("detecta un solapamiento parcial, no solo el período idéntico", () => {
    const existentes = [{ start: "2026-06-01", end: "2026-06-15" }];
    expect(() =>
      assertPeriodNotSettled(existentes, { start: "2026-06-10", end: "2026-06-20" }),
    ).toThrow(/se superpone/);
  });

  it("no se paga una liquidación dos veces", () => {
    expect(() => assertSettlementPayable(true)).toThrow(/ya fue pagada/);
    expect(() => assertSettlementPayable(false)).not.toThrow();
  });
});

describe("honorario por categoría (CMS-06)", () => {
  const tarifa = (overrides: Partial<FeeRate> & { id: string }): FeeRate => ({
    id: overrides.id,
    category: overrides.category ?? "senior",
    valueMinor: overrides.valueMinor ?? 5_000n,
    validFrom: overrides.validFrom ?? "2026-01-01",
    validTo: overrides.validTo ?? null,
  });

  it("elige la tarifa vigente de la categoría", () => {
    const tarifas = [
      tarifa({ id: "vieja", validFrom: "2026-01-01", validTo: "2026-05-31", valueMinor: 4_000n }),
      tarifa({ id: "nueva", validFrom: "2026-06-01", valueMinor: 5_500n }),
    ];
    expect(resolveFeeRate(tarifas, { onDate: "2026-07-01", category: "senior" })?.id).toBe("nueva");
    expect(resolveFeeRate(tarifas, { onDate: "2026-02-01", category: "senior" })?.id).toBe("vieja");
  });

  it("sin categoría o sin tarifa vigente, no hay honorario", () => {
    const tarifas = [tarifa({ id: "a" })];
    expect(resolveFeeRate(tarifas, { onDate: "2026-07-01", category: null })).toBeUndefined();
    expect(resolveFeeRate(tarifas, { onDate: "2026-07-01", category: "junior" })).toBeUndefined();
    expect(resolveFeeRate([], { onDate: "2026-07-01", category: "senior" })).toBeUndefined();
  });

  it("valida la tarifa antes de guardarla", () => {
    expect(() => assertFeeRate({ category: "", valueMinor: 1_000n })).toThrow(/categoría/);
    expect(() => assertFeeRate({ category: "senior", valueMinor: -1n })).toThrow(/negativo/);
    expect(() => assertFeeRate({ category: "senior", valueMinor: 0n })).not.toThrow();
  });
});

describe("reversa de una comisión (CMS-04)", () => {
  it("una comisión devengada se puede revertir", () => {
    expect(() => assertReversible("accrued")).not.toThrow();
  });

  it("una comisión ya revertida no se revierte otra vez", () => {
    expect(() => assertReversible("reversed")).toThrow(DomainError);
    expect(() => assertReversible("reversed")).toThrow(/ya fue revertida/);
  });

  it("una comisión liquidada no se revierte por esta vía", () => {
    expect(() => assertReversible("settled")).toThrow(/ajuste posterior/);
  });
});
