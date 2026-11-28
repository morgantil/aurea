/**
 * Catálogo de planes para la consola y asignación a un centro.
 *
 * El catálogo ya existía en `platform.plan` pero solo se podía leer desde la pantalla del cliente, que
 * muestra **su** plan. Quien vende el sistema necesita ver todos y asignarlos; sin eso, la facturación
 * mensual siempre da cero porque ningún centro tiene plan.
 */
import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId } from "@aurea/kernel";

export interface PlanPlataforma {
  id: string;
  code: string;
  name: string;
  priceMinor: string;
  currency: string;
  active: boolean;
  centros: number;
  limites: { metric: string; value: number }[];
}

export async function listarPlanes(): Promise<{ planes: PlanPlataforma[] }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.id, p.code, p.name, p.price_minor::text AS price_minor, p.currency, p.active,
              (SELECT count(*)::int FROM platform.tenant t WHERE t.plan_id = p.id) AS centros
         FROM platform.plan p
        ORDER BY p.price_minor`,
    );

    const { rows: limites } = await tx.query(
      `SELECT plan_code, metric, limit_value FROM platform.plan_limit ORDER BY metric`,
    );

    return {
      planes: rows.map((fila) => ({
        id: fila.id,
        code: fila.code,
        name: fila.name,
        priceMinor: String(fila.price_minor),
        currency: fila.currency,
        active: fila.active,
        centros: Number(fila.centros ?? 0),
        limites: limites
          .filter((limite) => limite.plan_code === fila.code)
          .map((limite) => ({ metric: limite.metric, value: Number(limite.limit_value ?? 0) })),
      })),
    };
  });
}

/** Asigna un plan a un centro. El cambio de precio no prorratea acá: eso es de la suscripción. */
export async function asignarPlan(
  tenantId: string,
  planId: string,
): Promise<{ id: string; planId: string }> {
  return withPlatformTx(async (tx) => {
    const plan = await tx.query("SELECT 1 FROM platform.plan WHERE id = $1 AND active", [planId]);
    if (plan.rowCount === 0) {
      throw new DomainError("VALIDATION_FAILED", "el plan no existe o está desactivado", {
        planId,
      });
    }

    const { rows } = await tx.query(
      `UPDATE platform.tenant
          SET plan_id = $2, updated_at = now(), version = version + 1
        WHERE id = $1
        RETURNING id, plan_id`,
      [tenantId, planId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });

    return { id: fila.id, planId: fila.plan_id };
  });
}

/** Solo para tipar la tabla de límites sin `any`. */
export type TenantRef = TenantId;
