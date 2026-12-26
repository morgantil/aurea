/**
 * Ajuste masivo de precios (CAT-06).
 *
 * Puro: recibe un monto en la unidad menor de la moneda y devuelve el monto ajustado. Quien llama
 * decide a qué precios se les aplica y cómo se persiste el resultado — acá solo vive el cálculo.
 */
import { type CurrencyCode, decimals } from "./money.ts";
import { DomainError } from "./result.ts";

export type AdjustmentInput =
  | { kind: "fixed"; amountMinor: bigint }
  | { kind: "percent"; value: number };

export type RoundingMode = "none" | "integer" | "tens" | "hundreds" | "thousands";

const ROUNDING_STEP_UNITS: Record<Exclude<RoundingMode, "none">, bigint> = {
  integer: 1n,
  tens: 10n,
  hundreds: 100n,
  thousands: 1000n,
};

export function assertAdjustmentInput(input: AdjustmentInput): void {
  if (input.kind !== "fixed" && input.kind !== "percent") {
    throw new DomainError("VALIDATION_FAILED", "el tipo de ajuste debe ser fixed o percent", {
      kind: (input as { kind: unknown }).kind,
    });
  }
  if (input.kind === "percent" && (typeof input.value !== "number" || input.value === 0)) {
    throw new DomainError("VALIDATION_FAILED", "el valor del ajuste no puede ser cero", {
      value: input.value,
    });
  }
  if (input.kind === "fixed" && input.amountMinor === 0n) {
    throw new DomainError("VALIDATION_FAILED", "el valor del ajuste no puede ser cero", {
      amountMinor: input.amountMinor,
    });
  }
}

/**
 * Redondeo hacia arriba (techo) al escalón indicado, en la unidad mayor de la moneda —
 * verificado contra los ejemplos reales de la pantalla de SIAP ($1144.99 con cada modo:
 * $1145.00 / $1150.00 / $1200.00 / $2000.00, siempre hacia arriba, nunca al más cercano).
 */
function round(amountMinor: bigint, mode: RoundingMode, currency: CurrencyCode): bigint {
  if (mode === "none") return amountMinor;
  const unitMinor = 10n ** BigInt(decimals(currency));
  const step = ROUNDING_STEP_UNITS[mode] * unitMinor;
  return ((amountMinor + step - 1n) / step) * step;
}

/**
 * Aplica un ajuste fijo o porcentual a un monto y redondea el resultado. Nunca devuelve negativo
 * (un ajuste que llevaría el precio por debajo de cero lo deja en cero).
 */
export function applyAdjustment(
  amountMinor: bigint,
  adjustment: AdjustmentInput,
  rounding: RoundingMode,
  currency: CurrencyCode = "ARS",
): bigint {
  const ajustado =
    adjustment.kind === "fixed"
      ? amountMinor + adjustment.amountMinor
      : amountMinor + (amountMinor * BigInt(Math.round(adjustment.value * 100))) / 10000n;

  const noNegativo = ajustado < 0n ? 0n : ajustado;
  return round(noNegativo, rounding, currency);
}
