import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { prorate, prorateEven } from "./prorate.ts";
import { DomainError } from "./result.ts";

describe("prorrateo por mayor resto", () => {
  it("reparte sin perder unidades en un caso con centavos", () => {
    // 100,00 entre tres partes iguales: 33,34 + 33,33 + 33,33
    const parts = prorate(10_000n, [1n, 1n, 1n]);
    expect(parts.reduce((a, b) => a + b, 0n)).toBe(10_000n);
    expect(parts).toEqual([3334n, 3333n, 3333n]);
  });

  it("respeta la proporción de los pesos", () => {
    const parts = prorate(1000n, [3n, 2n, 5n]);
    expect(parts).toEqual([300n, 200n, 500n]);
  });

  it("asigna el remanente a los mayores restos", () => {
    const parts = prorate(10n, [1n, 1n, 1n]);
    expect(parts.reduce((a, b) => a + b, 0n)).toBe(10n);
    expect(parts).toEqual([4n, 3n, 3n]);
  });

  it("un solo peso recibe todo", () => {
    expect(prorate(777n, [5n])).toEqual([777n]);
  });

  it("reparte parejo con pesos iguales", () => {
    expect(prorateEven(10n, 4)).toEqual([3n, 3n, 2n, 2n]);
  });

  it("rechaza entradas inválidas", () => {
    expect(() => prorate(-1n, [1n])).toThrow(DomainError);
    expect(() => prorate(10n, [])).toThrow(DomainError);
    expect(() => prorate(10n, [0n, 0n])).toThrow(DomainError);
    expect(() => prorate(10n, [-1n, 2n])).toThrow(DomainError);
    expect(() => prorateEven(10n, 0)).toThrow(DomainError);
  });

  // ------------------------------------------------------------ propiedades
  it("propiedad: la suma de las partes es siempre el total", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.array(fc.bigInt({ min: 0n, max: 10n ** 6n }), { minLength: 1, maxLength: 12 }),
        (total, weights) => {
          if (weights.every((w) => w === 0n)) return true;
          const parts = prorate(total, weights);
          return parts.reduce((a, b) => a + b, 0n) === total;
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("propiedad: ninguna parte se aleja una unidad del reparto exacto", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 10n }),
        fc.array(fc.bigInt({ min: 1n, max: 10n ** 5n }), { minLength: 1, maxLength: 8 }),
        (total, weights) => {
          const sum = weights.reduce((a, b) => a + b, 0n);
          const parts = prorate(total, weights);
          return parts.every((part, index) => {
            const exact = (total * (weights[index] as bigint)) / sum;
            const difference = part > exact ? part - exact : exact - part;
            return difference <= 1n;
          });
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("propiedad: el reparto es determinístico", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 9n }),
        fc.array(fc.bigInt({ min: 0n, max: 1000n }), { minLength: 1, maxLength: 10 }),
        (total, weights) => {
          if (weights.every((w) => w === 0n)) return true;
          const first = prorate(total, weights);
          const second = prorate(total, weights);
          return first.every((value, index) => value === second[index]);
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("propiedad: con pesos iguales, las partes difieren en a lo sumo una unidad", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 9n }),
        fc.integer({ min: 1, max: 20 }),
        (total, count) => {
          const parts = prorateEven(total, count);
          const max = parts.reduce((a, b) => (b > a ? b : a), 0n);
          const min = parts.reduce((a, b) => (b < a ? b : a), parts[0] as bigint);
          return max - min <= 1n;
        },
      ),
      { numRuns: 1000 },
    );
  });
});
