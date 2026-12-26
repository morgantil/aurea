import { describe, expect, it } from "vitest";
import {
  type AdjustmentInput,
  applyAdjustment,
  assertAdjustmentInput,
} from "./price-adjustment.ts";

describe("ajuste de precios", () => {
  it("aplica un porcentaje con redondeo a enteros", () => {
    // $1144.99 + 10% = $1259.489 -> redondeo hacia arriba a enteros, $1260.00
    const actual = 114499n; // centavos
    const nuevo = applyAdjustment(actual, { kind: "percent", value: 10 }, "integer", "ARS");
    expect(nuevo).toBe(126000n);
  });

  it("aplica un monto fijo sin redondeo", () => {
    const actual = 100000n; // $1000.00
    const nuevo = applyAdjustment(actual, { kind: "fixed", amountMinor: 50000n }, "none", "ARS");
    expect(nuevo).toBe(150000n); // $1500.00
  });

  it("redondea a decenas, centenas y miles como en los ejemplos de SIAP", () => {
    // $1144.99 -> b) enteros $1145.00, c) decenas $1150.00, d) centenas $1200.00, e) miles $2000.00
    const actual = 114499n;
    const sinAjuste: AdjustmentInput = { kind: "fixed", amountMinor: 0n };
    expect(applyAdjustment(actual, sinAjuste, "integer", "ARS")).toBe(114500n);
    expect(applyAdjustment(actual, sinAjuste, "tens", "ARS")).toBe(115000n);
    expect(applyAdjustment(actual, sinAjuste, "hundreds", "ARS")).toBe(120000n);
    expect(applyAdjustment(actual, sinAjuste, "thousands", "ARS")).toBe(200000n);
  });

  it("un porcentaje negativo reduce el precio", () => {
    const actual = 100000n;
    const nuevo = applyAdjustment(actual, { kind: "percent", value: -10 }, "none", "ARS");
    expect(nuevo).toBe(90000n);
  });

  it("nunca devuelve un monto negativo", () => {
    const actual = 1000n;
    const nuevo = applyAdjustment(actual, { kind: "percent", value: -200 }, "none", "ARS");
    expect(nuevo).toBe(0n);
  });

  it("una moneda sin decimales (CLP) redondea en pesos enteros, no en centavos", () => {
    const actual = 1145n; // $1145 CLP (sin decimales, amountMinor = unidad)
    const nuevo = applyAdjustment(actual, { kind: "fixed", amountMinor: 0n }, "tens", "CLP");
    expect(nuevo).toBe(1150n);
  });

  it("rechaza un ajuste sin tipo, o con valor/monto cero", () => {
    expect(() => assertAdjustmentInput({ kind: "percent", value: 0 })).toThrow(/valor/);
    expect(() => assertAdjustmentInput({ kind: "fixed", amountMinor: 0n })).toThrow(/valor/);
    expect(() =>
      // @ts-expect-error - tipo inválido a propósito
      assertAdjustmentInput({ kind: "otro", value: 10 }),
    ).toThrow(/tipo/);
  });
});
