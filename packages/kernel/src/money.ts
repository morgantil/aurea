/**
 * Dinero.
 *
 * El importe es un entero en la unidad menor (centavos) y la moneda es ISO 4217.
 * Nunca se usa punto flotante: 0.1 + 0.2 deja de ser un problema cuando no existen.
 */
import { DomainError } from "./result.ts";

export type CurrencyCode = "ARS" | "USD" | "EUR" | "BRL" | "CLP" | "UYU";

export interface Money {
  readonly amount: bigint;
  readonly currency: CurrencyCode;
}

const ZERO_DECIMALS: ReadonlySet<CurrencyCode> = new Set<CurrencyCode>(["CLP"]);

/** Cantidad de decimales de la moneda. */
export function decimals(currency: CurrencyCode): number {
  return ZERO_DECIMALS.has(currency) ? 0 : 2;
}

export function money(amount: bigint, currency: CurrencyCode): Money {
  if (typeof amount !== "bigint") {
    throw new DomainError("MONEY_INVALID_AMOUNT", "el importe debe ser un entero (bigint)");
  }
  return { amount, currency };
}

export function zero(currency: CurrencyCode): Money {
  return money(0n, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new DomainError(
      "MONEY_CURRENCY_MISMATCH",
      `no se puede operar ${a.currency} con ${b.currency}`,
      { left: a.currency, right: b.currency },
    );
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount - b.amount, a.currency);
}

export function negate(a: Money): Money {
  return money(-a.amount, a.currency);
}

export function abs(a: Money): Money {
  return money(a.amount < 0n ? -a.amount : a.amount, a.currency);
}

/** Multiplica por un entero (cantidad de unidades). */
export function multiplyByInt(a: Money, factor: bigint): Money {
  return money(a.amount * factor, a.currency);
}

/**
 * Multiplica por puntos básicos (1 bp = 0,01 %).
 * 10000 bps = 100 %. Redondeo al par más cercano, alejándose del cero en el empate.
 */
export function multiplyByBps(a: Money, bps: bigint): Money {
  return money(divideRoundHalfAwayFromZero(a.amount * bps, 10_000n), a.currency);
}

/** División entera con redondeo al más cercano, alejándose del cero en el empate. */
export function divideRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new DomainError("MONEY_INVALID_AMOUNT", "división por cero");
  }
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = n / d;
  const remainder = n % d;
  const rounded = remainder * 2n >= d ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b);
  if (a.amount < b.amount) return -1;
  if (a.amount > b.amount) return 1;
  return 0;
}

export function equals(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.amount === b.amount;
}

export function isZero(a: Money): boolean {
  return a.amount === 0n;
}

export function isNegative(a: Money): boolean {
  return a.amount < 0n;
}

export function sum(items: Money[], currency: CurrencyCode): Money {
  return items.reduce((acc, item) => add(acc, item), zero(currency));
}

/** Formatea para mostrar. No se usa para calcular. */
export function format(a: Money, locale = "es-AR"): string {
  const places = decimals(a.currency);
  const negative = a.amount < 0n;
  const digits = (negative ? -a.amount : a.amount).toString().padStart(places + 1, "0");
  const integerPart = places === 0 ? digits : digits.slice(0, -places);
  const fractionPart = places === 0 ? "" : digits.slice(-places);
  const integer = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  const formatted = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: a.currency,
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(Number(`${negative ? "-" : ""}${integerPart}.${fractionPart || "0"}`));

  // se reemplaza el número por el agrupado exacto, para no perder precisión en importes grandes
  return formatted.replace(
    /[\d.,\u00a0\u202f]+/,
    integer + (fractionPart ? `,${fractionPart}` : ""),
  );
}

const MONEDAS_VALIDAS: ReadonlySet<string> = new Set<CurrencyCode>([
  "ARS",
  "USD",
  "EUR",
  "BRL",
  "CLP",
  "UYU",
]);

/**
 * Moneda del negocio, resuelta por `apps/api/src/server.ts` (HU-127) y propagada vía
 * `x-tenant-currency` para que ningún módulo hardcodee una moneda en su capa de interfaz. Sin el
 * header (negocio recién creado, o un test que no pasa por ese `preHandler`), vale "ARS": mismo
 * comportamiento que tenía el hardcodeo que reemplaza.
 */
export function monedaDelTenant(
  headers: Record<string, string | string[] | undefined>,
): CurrencyCode {
  const valor = headers["x-tenant-currency"];
  if (typeof valor === "string" && MONEDAS_VALIDAS.has(valor)) return valor as CurrencyCode;
  return "ARS";
}

/** Convierte un texto decimal ("1234.56", "1.234,56") a la unidad menor, sin punto flotante. */
export function parse(text: string, currency: CurrencyCode): Money {
  const places = decimals(currency);
  let normalized = text.trim().replace(/\s/g, "");

  const lastComma = normalized.lastIndexOf(",");
  const lastDot = normalized.lastIndexOf(".");

  if (lastComma > -1 && lastDot > -1) {
    // el último separador es el decimal; el otro es de miles
    normalized =
      lastComma > lastDot
        ? normalized.replace(/\./g, "").replace(",", ".")
        : normalized.replace(/,/g, "");
  } else if (lastComma > -1) {
    normalized = normalized.replace(",", ".");
  }

  const match = /^(-)?(\d+)(?:\.(\d{0,9}))?$/.exec(normalized);
  if (!match) {
    throw new DomainError("MONEY_INVALID_AMOUNT", `importe inválido: ${text}`, { text });
  }
  const [, sign, integer, fraction = ""] = match;
  const fractionPadded = fraction.padEnd(places, "0").slice(0, places);
  const amount = BigInt(`${integer}${fractionPadded}`);
  return money(sign ? -amount : amount, currency);
}
