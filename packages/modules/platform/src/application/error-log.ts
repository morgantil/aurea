/**
 * Registro de errores por negocio (PLT-09, ADR-020).
 *
 * "Error" es lo que decidió `ADR-020`: un 5xx o una excepción no capturada, nunca un rechazo de
 * negocio esperable — eso es flujo normal, no una falla. Lo escribe el hook global de
 * `apps/api/src/observability.ts` para cualquier ruta de cualquier módulo; lo lee
 * `usage-report.ts` para contar cuántos tuvo un negocio en un período.
 */

import { withTenantTx } from "@aurea/db";
import type { TenantId } from "@aurea/kernel";

export interface ErrorLogInput {
  method: string;
  route: string;
  status: number;
  code: string;
  message?: string;
  requestId?: string;
}

export async function recordError(tenantId: TenantId, input: ErrorLogInput): Promise<void> {
  await withTenantTx({ tenantId }, async (tx) => {
    await tx.query(
      `INSERT INTO platform.error_log (tenant_id, method, route, status, code, message, request_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        tenantId,
        input.method,
        input.route,
        input.status,
        input.code,
        input.message ?? null,
        input.requestId ?? null,
      ],
    );
  });
}

export async function countErrors(tenantId: TenantId, from: string, to: string): Promise<number> {
  return withTenantTx({ tenantId }, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(*)::int AS n FROM platform.error_log
        WHERE occurred_at >= $1::date AND occurred_at < ($2::date + interval '1 day')`,
      [from, to],
    );
    return rows[0].n;
  });
}
