import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  add,
  type CurrencyCode,
  compare,
  divideRoundHalfAwayFromZero,
  equals,
  format,
  monedaDelTenant,
  money,
  multiplyByBps,
  multiplyByInt,
  parse,
  subtract,
  sum,
  zero,
} from "./money.ts";
import { DomainError } from "./result.ts";

const ARS: CurrencyCode = "ARS";
const USD: CurrencyCode = "USD";

describe("dinero", () => {
  it("suma y resta con enteros", () => {
    expect(add(money(1000n, ARS), money(250n, ARS)).amount).toBe(1250n);
    expect(subtract(money(1000n, ARS), money(250n, ARS)).amount).toBe(750n);
  });

  it("rechaza operar monedas distintas", () => {
    expect(() => add(money(100n, ARS), money(100n, USD))).toThrow(DomainError);
    try {
      add(money(100n, ARS), money(100n, USD));
    } catch (error) {
      expect((error as DomainError).code).toBe("MONEY_CURRENCY_MISMATCH");
    }
  });

  it("multiplica por puntos básicos con redondeo alejándose del cero", () => {
    expect(multiplyByBps(money(10_000n, ARS), 1050n).amount).toBe(1050n);
    expect(divideRoundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(4n, 2n)).toBe(2n);
  });

  it("compara y suma listas", () => {
    expect(compare(money(100n, ARS), money(200n, ARS))).toBe(-1);
    expect(compare(money(200n, ARS), money(200n, ARS))).toBe(0);
    expect(equals(money(1n, USD), money(1n, USD))).toBe(true);
    expect(sum([money(100n, ARS), money(250n, ARS)], ARS).amount).toBe(350n);
    expect(zero(ARS).amount).toBe(0n);
  });

  it("parsea sin punto flotante y detecta entradas inválidas", () => {
    expect(parse("1234.56", ARS).amount).toBe(123_456n);
    expect(parse("1.234,56", ARS).amount).toBe(123_456n);
    expect(parse("-10.5", ARS).amount).toBe(-1050n);
    expect(parse("999", "CLP" as CurrencyCode).amount).toBe(999n);
    expect(() => parse("abc", ARS)).toThrow(DomainError);
  });

  it("formatea para mostrar", () => {
    expect(format(money(123_456n, ARS))).toContain("1.234,56");
    expect(format(money(100n, USD))).toContain("1,00");
  });

  // ------------------------------------------------------------ propiedades
  it("propiedad: restar lo sumado devuelve el original", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
        fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
        (a, b) => {
          const original = money(a, ARS);
          const result = subtract(add(original, money(b, ARS)), money(b, ARS));
          return result.amount === a;
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("propiedad: multiplicar por 10.000 puntos básicos no altera el importe", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 15n }), (amount) => {
        return multiplyByBps(money(amount, ARS), 10_000n).amount === amount;
      }),
      { numRuns: 1000 },
    );
  });

  it("propiedad: el porcentaje aplicado es monótono", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.bigInt({ min: 0n, max: 20_000n }),
        fc.bigInt({ min: 0n, max: 20_000n }),
        (amount, a, b) => {
          const [low, high] = a <= b ? [a, b] : [b, a];
          const lowValue = multiplyByBps(money(amount, ARS), low).amount;
          const highValue = multiplyByBps(money(amount, ARS), high).amount;
          return lowValue <= highValue;
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("propiedad: multiplicar por entero es sumar repetidas veces", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 9n }),
        fc.integer({ min: 1, max: 20 }),
        (amount, factor) => {
          const direct = multiplyByInt(money(amount, ARS), BigInt(factor)).amount;
          let repeated = 0n;
          for (let i = 0; i < factor; i++) repeated += amount;
          return direct === repeated;
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("moneda del negocio (HU-127): sin header o con uno inválido, usa ARS", () => {
    expect(monedaDelTenant({})).toBe("ARS");
    expect(monedaDelTenant({ "x-tenant-currency": "XXX" })).toBe("ARS");
    expect(monedaDelTenant({ "x-tenant-currency": ["ARS", "USD"] })).toBe("ARS");
  });

  it("moneda del negocio: con un header válido, lo usa", () => {
    expect(monedaDelTenant({ "x-tenant-currency": "USD" })).toBe("USD");
  });
});
