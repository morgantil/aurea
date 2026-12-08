import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertBalanced,
  assertCashOpen,
  assertCloseAllowed,
  assertCostBps,
  balanceOf,
  cashDifference,
  checkBalance,
  expectedCash,
  feeAccountCode,
  financialCost,
  isPaymentMethodAvailable,
} from "./ledger.ts";

describe("asientos", () => {
  it("acepta un asiento que balancea", () => {
    expect(() =>
      assertBalanced([
        { accountId: "a", debitMinor: 1000n, creditMinor: 0n },
        { accountId: "b", debitMinor: 0n, creditMinor: 1000n },
      ]),
    ).not.toThrow();
  });

  it("rechaza un asiento desbalanceado", () => {
    expect(() =>
      assertBalanced([
        { accountId: "a", debitMinor: 1000n, creditMinor: 0n },
        { accountId: "b", debitMinor: 0n, creditMinor: 999n },
      ]),
    ).toThrow(/no balancea/);
  });

  it("rechaza líneas con dos lados o con ninguno", () => {
    expect(() =>
      assertBalanced([
        { accountId: "a", debitMinor: 100n, creditMinor: 100n },
        { accountId: "b", debitMinor: 0n, creditMinor: 0n },
      ]),
    ).toThrow(/nunca los dos/);
  });

  it("rechaza un asiento de una sola línea", () => {
    expect(() => assertBalanced([{ accountId: "a", debitMinor: 100n, creditMinor: 0n }])).toThrow(
      /al menos dos/,
    );
  });

  it("informa la diferencia cuando no balancea", () => {
    const chequeo = checkBalance([
      { accountId: "a", debitMinor: 500n, creditMinor: 0n },
      { accountId: "b", debitMinor: 0n, creditMinor: 400n },
    ]);
    expect(chequeo.balanced).toBe(false);
    expect(chequeo.difference).toBe(100n);
  });
});

describe("saldos", () => {
  it("el saldo es débitos menos créditos", () => {
    expect(
      balanceOf([
        { debitMinor: 5000n, creditMinor: 0n },
        { debitMinor: 0n, creditMinor: 2000n },
      ]),
    ).toBe(3000n);
  });

  it("un saldo puede ser negativo (a favor del cliente)", () => {
    expect(balanceOf([{ debitMinor: 0n, creditMinor: 1000n }])).toBe(-1000n);
  });
});

describe("caja", () => {
  it("detecta faltante, sobrante y coincidencia", () => {
    expect(cashDifference(10_000n, 10_000n)).toEqual({ differenceMinor: 0n, kind: "exact" });
    expect(cashDifference(10_000n, 9_500n)).toEqual({ differenceMinor: -500n, kind: "short" });
    expect(cashDifference(10_000n, 10_500n)).toEqual({ differenceMinor: 500n, kind: "over" });
  });

  it("un faltante exige motivo; un sobrante no", () => {
    expect(() => assertCloseAllowed({ differenceMinor: -500n, kind: "short" }, undefined)).toThrow(
      /faltante/,
    );
    expect(() =>
      assertCloseAllowed({ differenceMinor: -500n, kind: "short" }, "se pagó un delivery"),
    ).not.toThrow();
    expect(() =>
      assertCloseAllowed({ differenceMinor: 500n, kind: "over" }, undefined),
    ).not.toThrow();
    expect(() =>
      assertCloseAllowed({ differenceMinor: 0n, kind: "exact" }, undefined),
    ).not.toThrow();
  });

  it("calcula el efectivo esperado", () => {
    expect(expectedCash({ openingMinor: 5_000n, cashInMinor: 12_000n, cashOutMinor: 2_000n })).toBe(
      15_000n,
    );
  });

  it("no se cobra en efectivo con la caja cerrada", () => {
    expect(() => assertCashOpen("closed")).toThrow(DomainError);
    expect(() => assertCashOpen("open")).not.toThrow();
  });
});

describe("costo financiero por medio de pago (FIN-07)", () => {
  it("valida el costo en puntos básicos", () => {
    expect(() => assertCostBps(290)).not.toThrow();
    expect(() => assertCostBps(0)).not.toThrow();
    expect(() => assertCostBps(10_000)).not.toThrow();
    expect(() => assertCostBps(-1)).toThrow(DomainError);
    expect(() => assertCostBps(10_001)).toThrow(DomainError);
    expect(() => assertCostBps(1.5)).toThrow(DomainError);
  });

  it("calcula el costo redondeado al centavo", () => {
    expect(financialCost(290, 10_000n)).toBe(290n); // 2,90% de $100,00
    expect(financialCost(0, 10_000n)).toBe(0n);
    expect(financialCost(100, 1n)).toBe(0n); // redondea hacia abajo, no inventa centavos
  });

  it("nombra la cuenta de costo por medio", () => {
    expect(feeAccountCode("card")).toBe("fee:card");
  });

  it("sin sucursales declaradas, el medio está disponible en cualquiera", () => {
    expect(isPaymentMethodAvailable([], "cualquiera")).toBe(true);
  });

  it("con sucursales declaradas, solo está disponible en esas", () => {
    expect(isPaymentMethodAvailable(["a"], "a")).toBe(true);
    expect(isPaymentMethodAvailable(["a"], "b")).toBe(false);
  });
});
