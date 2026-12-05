/**
 * Catálogo de planes para la consola y asignación a un centro.
 *
 * El catálogo ya existía en `platform.plan` pero solo se podía leer desde la pantalla del cliente, que
 * muestra **su** plan. Quien vende el sistema necesita ver todos y asignarlos; sin eso, la facturación
 * mensual siempre da cero porque ningún centro tiene plan.
 */
import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId, uuidv7 } from "@aurea/kernel";

const METRICAS_VALIDAS = new Set([
  "seats",
  "branches",
  "patients",
  "storage_mb",
  "messages_month",
  "documents",
]);

export interface PlanPlataforma {
  id: string;
  code: string;
  name: string;
  priceMinor: string;
  currency: string;
  active: boolean;
  centros: number;
  limites: { metric: string; value: number }[];
  modules: string[];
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
    const { rows: modulos } = await tx.query(
      `SELECT plan_id, module_key FROM platform.plan_module ORDER BY module_key`,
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
        modules: modulos
          .filter((modulo) => modulo.plan_id === fila.id)
          .map((modulo) => modulo.module_key as string),
        limites: limites
          .filter((limite) => limite.plan_code === fila.code)
          .map((limite) => ({ metric: limite.metric, value: Number(limite.limit_value ?? 0) })),
      })),
    };
  });
}

/**
 * Crea un plan nuevo en el catálogo (HU-005.5).
 *
 * El código es único y estable: lo usan `platform.plan_limit` y `billing.subscription` para
 * referenciar el plan sin depender de su `id`. El precio y los límites se fijan al crear; cambiar
 * uno más tarde es otra operación, no esta.
 */
export async function crearPlan(input: {
  code: string;
  name: string;
  priceMinor: bigint;
  currency?: string;
  limits?: { metric: string; value: number | null }[];
}): Promise<{ id: string }> {
  if (!/^[a-z0-9_-]{2,40}$/.test(input.code)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "el código debe ser minúsculas, números, guiones o guion bajo (2 a 40 caracteres)",
    );
  }
  if (!input.name.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el plan necesita un nombre");
  }
  if (input.priceMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el precio no puede ser negativo");
  }
  for (const limite of input.limits ?? []) {
    if (!METRICAS_VALIDAS.has(limite.metric)) {
      throw new DomainError("VALIDATION_FAILED", `métrica de límite desconocida: ${limite.metric}`);
    }
  }

  return withPlatformTx(async (tx) => {
    const existente = await tx.query("SELECT 1 FROM platform.plan WHERE code = $1", [input.code]);
    if ((existente.rowCount ?? 0) > 0) {
      throw new DomainError("CONFLICT", "ya existe un plan con ese código", { code: input.code });
    }

    const id = uuidv7();
    await tx.query(
      `INSERT INTO platform.plan (id, code, name, price_minor, currency, active)
       VALUES ($1, $2, $3, $4, $5, true)`,
      [id, input.code, input.name.trim(), input.priceMinor, input.currency ?? "ARS"],
    );
    for (const limite of input.limits ?? []) {
      await tx.query(
        `INSERT INTO platform.plan_limit (plan_code, metric, limit_value)
         VALUES ($1, $2, $3)
         ON CONFLICT (plan_code, metric) DO UPDATE SET limit_value = EXCLUDED.limit_value`,
        [input.code, limite.metric, limite.value],
      );
    }
    return { id };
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
