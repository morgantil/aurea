/**
 * Dominio de encuestas de satisfacción (RET-08).
 */
import { DomainError } from "@aurea/kernel";

export function assertScore(score: unknown): asserts score is number {
  if (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > 5) {
    throw new DomainError("VALIDATION_FAILED", "el puntaje tiene que ser un entero entre 1 y 5");
  }
}

/** RET-08: cada encuesta se responde una sola vez. */
export function assertNotResponded(respondedAt: string | null): void {
  if (respondedAt) {
    throw new DomainError("CONFLICT", "esta encuesta ya fue respondida");
  }
}
