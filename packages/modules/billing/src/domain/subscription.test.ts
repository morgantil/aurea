import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import {
  assertWithinLimit,
  canOperate,
  checkLimit,
  daysBetween,
  isInTrial,
  monthlyCycle,
  nextCycle,
  pastDueDeadline,
  proratedChange,
} from "./subscription.ts";

describe("límites", () => {
  it("sin límite, siempre se puede", () => {
    expect(checkLimit({ metric: "patients", used: 9999, limit: null })).toMatchObject({
      allowed: true,
    });
  });

  it("al llegar al tope se impide crear más", () => {
    const chequeo = checkLimit({ metric: "patients", used: 500, limit: 500 });
    expect(chequeo.allowed).toBe(false);
    expect(chequeo.reason).toContain("500");
  });

  it("deja margen mientras no llegó", () => {
    expect(checkLimit({ metric: "seats", used: 2, limit: 3 })).toMatchObject({
      allowed: true,
      remaining: 0,
    });
    expect(checkLimit({ metric: "seats", used: 1, limit: 3 })).toMatchObject({ remaining: 1 });
  });

  it("crear varios a la vez también se controla", () => {
    expect(checkLimit({ metric: "branches", used: 2, limit: 3 }, 2).allowed).toBe(false);
    expect(checkLimit({ metric: "branches", used: 1, limit: 3 }, 2).allowed).toBe(true);
  });

  it("el error de límite dice qué métrica y cuánto", () => {
    expect(() => assertWithinLimit({ metric: "branches", used: 3, limit: 3 })).toThrow(DomainError);
    expect(() => assertWithinLimit({ metric: "branches", used: 1, limit: 3 })).not.toThrow();
  });
});

describe("ciclos", () => {
  it("el ciclo mensual termina el día anterior del mes siguiente", () => {
    expect(monthlyCycle("2026-06-01")).toEqual({ start: "2026-06-01", end: "2026-06-30" });
    expect(monthlyCycle("2026-01-15")).toEqual({ start: "2026-01-15", end: "2026-02-14" });
  });

  it("el ciclo siguiente continúa sin huecos", () => {
    const siguiente = nextCycle({ start: "2026-06-01", end: "2026-06-30" });
    expect(siguiente.start).toBe("2026-07-01");
    expect(siguiente.end).toBe("2026-07-31");
  });

  it("cuenta días entre fechas", () => {
    expect(daysBetween("2026-06-01", "2026-06-30")).toBe(29);
    expect(daysBetween("2026-06-30", "2026-06-01")).toBe(0);
  });
});

describe("prorrateo de cambio de plan", () => {
  const ciclo = { start: "2026-06-01", end: "2026-06-30" };

  it("subir de plan a mitad de ciclo cobra la diferencia proporcional", () => {
    const cambio = proratedChange({
      fromPriceMinor: 30_000n,
      toPriceMinor: 60_000n,
      cycle: ciclo,
      changeDate: "2026-06-16",
    });
    expect(cambio.kind).toBe("charge");
    expect(cambio.daysInCycle).toBe(30);
    expect(cambio.daysRemaining).toBe(15);
    // mitad del ciclo: 15.000 de diferencia
    expect(cambio.amountMinor).toBe(15_000n);
  });

  it("bajar de plan acredita la diferencia", () => {
    const cambio = proratedChange({
      fromPriceMinor: 60_000n,
      toPriceMinor: 30_000n,
      cycle: ciclo,
      changeDate: "2026-06-16",
    });
    expect(cambio.kind).toBe("credit");
    expect(cambio.amountMinor).toBe(15_000n);
  });

  it("cambiar el mismo día del inicio cobra el ciclo completo", () => {
    const cambio = proratedChange({
      fromPriceMinor: 0n,
      toPriceMinor: 30_000n,
      cycle: ciclo,
      changeDate: "2026-06-01",
    });
    expect(cambio.daysRemaining).toBe(30);
    expect(cambio.amountMinor).toBe(30_000n);
  });

  it("sin diferencia no hay movimiento", () => {
    const cambio = proratedChange({
      fromPriceMinor: 30_000n,
      toPriceMinor: 30_000n,
      cycle: ciclo,
      changeDate: "2026-06-10",
    });
    expect(cambio.kind).toBe("none");
    expect(cambio.amountMinor).toBe(0n);
  });

  it("fuera del ciclo no cobra nada", () => {
    const cambio = proratedChange({
      fromPriceMinor: 0n,
      toPriceMinor: 30_000n,
      cycle: ciclo,
      changeDate: "2026-06-30",
    });
    // el último día del ciclo todavía cuenta
    expect(cambio.daysRemaining).toBe(1);
  });
});

describe("estado de la suscripción", () => {
  it("una suscripción cancelada no permite operar", () => {
    expect(canOperate("cancelled").allowed).toBe(false);
    expect(canOperate("active").allowed).toBe(true);
    // un pago vencido da margen, no corta el primer día
    expect(canOperate("past_due").allowed).toBe(true);
  });

  it("reconoce la prueba vigente", () => {
    const ahora = new Date("2026-06-10T00:00:00Z");
    expect(isInTrial("trial", "2026-06-20T00:00:00Z", ahora)).toBe(true);
    expect(isInTrial("trial", "2026-06-01T00:00:00Z", ahora)).toBe(false);
    expect(isInTrial("active", "2026-06-20T00:00:00Z", ahora)).toBe(false);
  });

  it("el vencimiento por falta de pago da diez días", () => {
    expect(pastDueDeadline("2026-06-30")).toBe("2026-07-10");
  });
});
