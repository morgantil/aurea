import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertPeriod,
  averageTicket,
  dailySeries,
  daysIn,
  monthPeriod,
  noShowRate,
  occupancyRate,
  percent,
  previousPeriod,
  quarterPeriod,
  retentionRate,
  round1,
  variation,
} from "./metrics.ts";

describe("períodos", () => {
  it("valida el formato y el orden", () => {
    expect(() => assertPeriod({ from: "2026-06-01", to: "2026-06-30" })).not.toThrow();
    expect(() => assertPeriod({ from: "01/06/2026", to: "2026-06-30" })).toThrow(/YYYY-MM-DD/);
    expect(() => assertPeriod({ from: "2026-06-30", to: "2026-06-01" })).toThrow(/termina antes/);
  });

  it("cuenta los días incluyendo ambos extremos", () => {
    expect(daysIn({ from: "2026-06-01", to: "2026-06-30" })).toBe(30);
    expect(daysIn({ from: "2026-06-01", to: "2026-06-01" })).toBe(1);
  });

  it("arma el mes completo, con febrero bisiesto", () => {
    expect(monthPeriod("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthPeriod("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthPeriod("2026-06")).toEqual({ from: "2026-06-01", to: "2026-06-30" });
  });

  it("arma el trimestre", () => {
    expect(quarterPeriod("2026-Q2")).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(quarterPeriod("2026-Q4")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(() => quarterPeriod("2026-Q5")).toThrow(DomainError);
  });

  it("el período anterior tiene la misma duración", () => {
    const anterior = previousPeriod({ from: "2026-06-01", to: "2026-06-30" });
    expect(daysIn(anterior)).toBe(30);
    expect(anterior.to).toBe("2026-05-31");
  });
});

describe("fórmulas", () => {
  it("el porcentaje no explota con denominador cero", () => {
    expect(percent(5, 0)).toBe(0);
    expect(percent(0, 0)).toBe(0);
    expect(percent(1, 3)).toBe(33.3);
    expect(percent(2, 2)).toBe(100);
  });

  it("el ticket promedio reparte sin decimales de centavo", () => {
    expect(averageTicket(100_000n, 3)).toBe(33_333n);
    expect(averageTicket(0n, 0)).toBe(0n);
  });

  it("la tasa de ausencias excluye cancelados", () => {
    // 2 ausentes sobre 20 turnos que debían ocurrir
    expect(noShowRate(2, 15, 3)).toBe(10);
  });

  it("la ocupación no supera el 100 %", () => {
    expect(occupancyRate(300, 480)).toBe(62.5);
    expect(occupancyRate(600, 480)).toBe(100);
  });

  it("la retención es la proporción que volvió", () => {
    expect(retentionRate(30, 100)).toBe(30);
    expect(retentionRate(0, 0)).toBe(0);
  });

  it("la variación indica dirección y porcentaje", () => {
    expect(variation(1200n, 1000n)).toEqual({ absolute: 200n, percent: 20, direction: "up" });
    expect(variation(800n, 1000n)).toEqual({ absolute: -200n, percent: -20, direction: "down" });
    expect(variation(1000n, 1000n).direction).toBe("flat");
    // desde cero, cualquier valor es 100 % más
    expect(variation(500n, 0n).percent).toBe(100);
    expect(variation(0n, 0n).percent).toBe(0);
  });
});

describe("series", () => {
  it("completa los días sin ventas con cero", () => {
    const serie = dailySeries(
      [
        { day: "2026-06-01", amountMinor: 500n },
        { day: "2026-06-03", amountMinor: 300n },
      ],
      { from: "2026-06-01", to: "2026-06-03" },
    );
    expect(serie).toEqual([
      { day: "2026-06-01", amountMinor: "500" },
      { day: "2026-06-02", amountMinor: "0" },
      { day: "2026-06-03", amountMinor: "300" },
    ]);
  });
});

describe("redondeo", () => {
  it("deja un decimal", () => {
    expect(round1(33.3333)).toBe(33.3);
    expect(round1(66.6666)).toBe(66.7);
  });
});
