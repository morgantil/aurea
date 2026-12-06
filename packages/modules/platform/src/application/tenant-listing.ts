/**
 * Listado de centros para la consola (HU-005.1).
 *
 * "Último acceso" viene de `iam.session.last_seen_at` (la misma columna que ya actualiza cada
 * pedido autenticado, ver `touchSession` en `iam`), no de un campo nuevo: es el dato que ya
 * existía, solo que el rol de plataforma no podía leerlo.
 *
 * "Consumo del mes" (HU-076) es, literal, el mismo `usageWithLimits` que `billing` ya calcula
 * para la pantalla propia del negocio (`HU-016`) — las cinco métricas con su tope de plan, no
 * una elegida entre ellas. Se llama una vez por fila de la página (no una consulta cruzada
 * agregada): el volumen de una pantalla paginada de superadmin no justifica reimplementar la
 * lógica de `billing` a mano.
 */
import { withPlatformTx } from "@aurea/db";
import type { TenantId } from "@aurea/kernel";
import { type UsageSnapshot, usageWithLimits } from "@aurea/module-billing";

export interface CentroFila {
  id: string;
  name: string;
  status: string;
  host: string | null;
  created_at: string;
  plan_id: string | null;
  plan_name: string | null;
  plan_price_minor: string | null;
  last_access_at: string | null;
  usage: UsageSnapshot[];
}

export type OrdenCentros = "created_at" | "mrr" | "last_access";

const COLUMNA_ORDEN: Record<OrdenCentros, string> = {
  created_at: "t.created_at DESC",
  // los sin plan quedan al final, no primero, cuando se ordena por facturación
  mrr: "p.price_minor DESC NULLS LAST",
  // los que nunca entraron quedan al final, no confundidos con "hace mucho"
  last_access: "ultimo_acceso DESC NULLS LAST",
};

export async function listarCentros(input: {
  limit?: number;
  offset?: number;
  sort?: OrdenCentros;
}): Promise<{ tenants: CentroFila[]; total: number }> {
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
  const offset = Math.max(input.offset ?? 0, 0);
  const orden = COLUMNA_ORDEN[input.sort ?? "created_at"];

  const { tenants, total } = await withPlatformTx(async (tx) => {
    const { rows: tenants } = await tx.query(
      `SELECT t.id, t.name, t.status, r.host, t.created_at, t.plan_id,
              p.name AS plan_name, p.price_minor::text AS plan_price_minor,
              s.ultimo_acceso AS last_access_at
         FROM platform.tenant t
         LEFT JOIN platform.tenant_route r ON r.tenant_id = t.id
         LEFT JOIN platform.plan p ON p.id = t.plan_id
         LEFT JOIN (
           SELECT tenant_id, max(last_seen_at) AS ultimo_acceso
             FROM iam.session
            GROUP BY tenant_id
         ) s ON s.tenant_id = t.id
        ORDER BY ${orden}
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    const { rows: totalRows } = await tx.query("SELECT count(*)::int AS n FROM platform.tenant");
    return { tenants, total: Number(totalRows[0]?.n ?? 0) };
  });

  const conConsumo: CentroFila[] = [];
  for (const tenant of tenants) {
    const usage = await usageWithLimits({ tenantId: tenant.id as TenantId });
    conConsumo.push({ ...tenant, usage });
  }

  return { tenants: conConsumo, total };
}
