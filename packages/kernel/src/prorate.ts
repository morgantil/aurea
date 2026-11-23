/**
 * Prorrateo por el método del mayor resto.
 *
 * Reparte un total entre varias partes proporcionales a sus pesos, sin perder ni inventar
 * una sola unidad. La suma de las partes es exactamente el total.
 *
 * Es el método que exige la contabilidad: si un presupuesto de $ 10.000 con descuento se
 * reparte entre tres tratamientos, las tres partes suman $ 10.000, no $ 9.999 ni $ 10.001.
 */
import { DomainError } from "./result.ts";

export interface ProrateInput {
  total: bigint;
  weights: bigint[];
}

/**
 * Reparte `total` proporcionalmente a `weights`.
 *
 * - Cada parte es `total * peso / suma` truncada hacia abajo.
 * - El remanente se asigna de a una unidad a las partes con mayor resto, en orden estable.
 * - Empates se resuelven por posición, de modo que el resultado es determinístico.
 *
 * Requiere `total >= 0`, pesos no negativos y suma de pesos mayor que cero.
 */
export function prorate(total: bigint, weights: bigint[]): bigint[] {
  if (total < 0n) {
    throw new DomainError("PRORATE_INVALID_INPUT", "el total no puede ser negativo", {
      total: total.toString(),
    });
  }
  if (weights.length === 0) {
    throw new DomainError("PRORATE_INVALID_INPUT", "se necesita al menos un peso");
  }
  let weightSum = 0n;
  for (const weight of weights) {
    if (weight < 0n) {
      throw new DomainError("PRORATE_INVALID_INPUT", "los pesos no pueden ser negativos");
    }
    weightSum += weight;
  }
  if (weightSum === 0n) {
    throw new DomainError("PRORATE_INVALID_INPUT", "la suma de pesos no puede ser cero");
  }

  const parts: bigint[] = [];
  const remainders: { index: number; remainder: bigint }[] = [];
  let assigned = 0n;

  for (let index = 0; index < weights.length; index++) {
    const weight = weights[index] as bigint;
    const product = total * weight;
    const base = product / weightSum;
    parts.push(base);
    remainders.push({ index, remainder: product % weightSum });
    assigned += base;
  }

  let leftover = total - assigned;

  // mayor resto primero; a igual resto, gana el índice menor (estable)
  remainders.sort((a, b) => {
    if (a.remainder > b.remainder) return -1;
    if (a.remainder < b.remainder) return 1;
    return a.index - b.index;
  });

  for (const entry of remainders) {
    if (leftover === 0n) break;
    parts[entry.index] = (parts[entry.index] as bigint) + 1n;
    leftover -= 1n;
  }

  return parts;
}

/** Versión con pesos iguales: reparte lo más parejo posible. */
export function prorateEven(total: bigint, count: number): bigint[] {
  if (count <= 0) {
    throw new DomainError("PRORATE_INVALID_INPUT", "la cantidad debe ser positiva");
  }
  return prorate(
    total,
    Array.from({ length: count }, () => 1n),
  );
}
