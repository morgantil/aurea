/**
 * Dominio de evaluación de desempeño (RRH-07).
 */
import { DomainError } from "@aurea/kernel";

export interface PerformanceCriterion {
  name: string;
  score: number;
  comment?: string;
}

const SCORE_MIN = 1;
const SCORE_MAX = 5;

/** Al menos un criterio, cada uno con nombre y puntaje de 1 a 5. */
export function assertCriteria(criteria: PerformanceCriterion[] | undefined): void {
  if (!criteria || criteria.length === 0) {
    throw new DomainError("VALIDATION_FAILED", "la evaluación necesita al menos un criterio");
  }
  for (const criterio of criteria) {
    if (!criterio.name?.trim()) {
      throw new DomainError("VALIDATION_FAILED", "cada criterio necesita un nombre");
    }
    if (
      typeof criterio.score !== "number" ||
      criterio.score < SCORE_MIN ||
      criterio.score > SCORE_MAX
    ) {
      throw new DomainError(
        "VALIDATION_FAILED",
        `el puntaje de "${criterio.name}" debe ser un número entre ${SCORE_MIN} y ${SCORE_MAX}`,
      );
    }
  }
}

export function assertPeriod(periodStart: string, periodEnd: string): void {
  if (periodEnd < periodStart) {
    throw new DomainError("VALIDATION_FAILED", "el fin del período debe ser posterior al inicio");
  }
}
