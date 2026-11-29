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

/**
 * Activa o desactiva un plan del catálogo.
 *
 * Un plan **en uso no se puede desactivar**: dejaría centros con un plan que ya no existe. La regla
 * vive en el servidor y el mensaje dice cuántos centros hay que mover primero.
 */
export async function cambiarEstadoPlan(
  planId: string,
  activo: boolean,
): Promise<{ id: string; active: boolean }> {
  return withPlatformTx(async (tx) => {
    const plan = await tx.query("SELECT id FROM platform.plan WHERE id = $1", [planId]);
    if (plan.rowCount === 0) {
      throw new DomainError("NOT_FOUND", "el plan no existe", { planId });
    }

    if (!activo) {
      const enUso = await tx.query(
        "SELECT count(*)::int AS n FROM platform.tenant WHERE plan_id = $1",
        [planId],
      );
      const centros = Number(enUso.rows[0]?.n ?? 0);
      if (centros > 0) {
        throw new DomainError(
          "PRECONDITION_FAILED",
          `no se puede desactivar: ${centros} centro(s) lo están usando. Movelos a otro plan primero.`,
          { planId, centros },
        );
      }
    }

    const { rows } = await tx.query(
      "UPDATE platform.plan SET active = $2 WHERE id = $1 RETURNING id, active",
      [planId, activo],
    );
    return { id: rows[0].id, active: rows[0].active };
  });
}
