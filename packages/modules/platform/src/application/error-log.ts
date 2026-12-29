/**
 * Registro de errores por negocio (PLT-09, ADR-020).
 *
 * "Error" es lo que decidió `ADR-020`: un 5xx o una excepción no capturada, nunca un rechazo de
 * negocio esperable — eso es flujo normal, no una falla. Lo escribe el hook global de
 * `apps/api/src/observability.ts` para cualquier ruta de cualquier módulo; lo lee
 * `usage-report.ts` para contar cuántos tuvo un negocio en un período.
 */

import { withTenantTx } from "@aurea/db";
import { decodeCursor, encodeCursor, type TenantId } from "@aurea/kernel";

export interface ErrorLogInput {
  method: string;
  route: string;
  status: number;
  code: string;
  message?: string;
  requestId?: string;
}

export interface ErrorLogRow {
  id: string;
  occurredAt: string;
  method: string;
  route: string;
  status: number;
  code: string;
  message: string | null;
  requestId: string | null;
}

interface ErrorLogCursor {
  [key: string]: string;
  t: string; // occurred_at de la última fila de la página anterior
  i: string; // id, desempate de `occurred_at` repetido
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

/**
 * Lista los errores de un negocio, paginados por cursor (RT-10, HU-159) — mismo patrón que
 * `audit.searchLog` (HU-148): orden por `(occurred_at, id)` DESC, desde más reciente, con el
 * timestamp también `::text` dentro del cursor para no perder precisión al decodificarlo (el
 * bug real que ya tuvo `HU-148` si se arma el cursor con el `Date` en vez del texto).
 */
export async function listErrors(
  tenantId: TenantId,
  page: { limit?: number; cursor?: string } = {},
): Promise<{ rows: ErrorLogRow[]; nextCursor: string | null }> {
  return withTenantTx({ tenantId }, async (tx) => {
    const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
    const desde = page.cursor ? decodeCursor<ErrorLogCursor>(page.cursor) : null;

    const condiciones: string[] = [];
    const values: unknown[] = [];
    if (desde) {
      values.push(desde.t, desde.i);
      condiciones.push(
        `(occurred_at, id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
      );
    }
    const whereFinal = condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "";

    const { rows } = await tx.query(
      `SELECT id, occurred_at, occurred_at::text AS occurred_at_cursor, method, route, status,
              code, message, request_id
         FROM platform.error_log ${whereFinal}
        ORDER BY occurred_at DESC, id DESC
        LIMIT $${values.length + 1}`,
      [...values, limit],
    );

    const ultima = rows.at(-1) as { occurred_at_cursor: string; id: string } | undefined;
    const nextCursor =
      rows.length === limit && ultima
        ? encodeCursor({ t: ultima.occurred_at_cursor, i: ultima.id })
        : null;

    return {
      rows: rows.map(
        (row: {
          id: string;
          occurred_at: Date;
          method: string;
          route: string;
          status: number;
          code: string;
          message: string | null;
          request_id: string | null;
        }) => ({
          id: row.id,
          occurredAt: row.occurred_at.toISOString(),
          method: row.method,
          route: row.route,
          status: row.status,
          code: row.code,
          message: row.message,
          requestId: row.request_id,
        }),
      ),
      nextCursor,
    };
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
