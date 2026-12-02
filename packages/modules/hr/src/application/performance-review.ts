/**
 * Casos de uso de evaluación de desempeño (RRH-07, HU-046).
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import {
  assertCriteria,
  assertPeriod,
  type PerformanceCriterion,
} from "../domain/performance-review.ts";
import type { HrContext } from "./time-entry.ts";

export async function recordPerformanceReview(
  context: HrContext,
  input: {
    professionalId: string;
    periodStart: string;
    periodEnd: string;
    criteria: PerformanceCriterion[];
    overallComment?: string;
  },
): Promise<{ id: string }> {
  assertPeriod(input.periodStart, input.periodEnd);
  assertCriteria(input.criteria);
  if (!context.userId) {
    throw new DomainError("UNAUTHENTICATED", "falta el usuario que evalúa");
  }

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO hr.performance_review
         (tenant_id, id, professional_id, period_start, period_end, evaluator_id, criteria, overall_comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.professionalId,
        input.periodStart,
        input.periodEnd,
        context.userId,
        JSON.stringify(input.criteria),
        input.overallComment ?? null,
      ],
    );
    return { id };
  });
}

export async function listPerformanceReviews(context: HrContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, professional_id, period_start::text AS period_start,
              period_end::text AS period_end, evaluator_id, criteria, overall_comment, created_at
         FROM hr.performance_review
        WHERE professional_id = $1
        ORDER BY period_start DESC`,
      [professionalId],
    );
    return rows;
  });
}
