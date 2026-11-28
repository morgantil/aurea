/**
 * Resumen del negocio para el superadmin.
 *
 * Es la pantalla que mira quien vende el sistema: cuántos centros hay, cuántos están activos y cuánto
 * factura la plataforma por mes. Se calcula sobre las tablas de plataforma, sin tocar datos clínicos.
 *
 * La facturación es **estimada**: suma el precio de lista del plan de cada centro activo. El importe
 * realmente cobrado vive en las facturas de cada suscripción, y conciliarlo es otra tarea.
 */
import { withPlatformTx } from "@aurea/db";

export interface ResumenNegocio {
  tenants: number;
  activos: number;
  suspendidos: number;
  enPreparacion: number;
  fallidos: number;
  altasDelMes: number;
  mrrMinor: string;
  moneda: string;
}

export async function resumenNegocio(): Promise<ResumenNegocio> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT
         count(*)::int AS tenants,
         count(*) FILTER (WHERE t.status = 'active')::int AS activos,
         count(*) FILTER (WHERE t.status = 'suspended')::int AS suspendidos,
         count(*) FILTER (WHERE t.status IN ('provisioning', 'pending'))::int AS en_preparacion,
         count(*) FILTER (WHERE t.status = 'failed')::int AS fallidos,
         count(*) FILTER (WHERE t.created_at >= date_trunc('month', now()))::int AS altas_del_mes,
         COALESCE(sum(p.price_minor) FILTER (WHERE t.status = 'active'), 0)::text AS mrr,
         COALESCE(max(p.currency), 'ARS') AS moneda
       FROM platform.tenant t
       LEFT JOIN platform.plan p ON p.id = t.plan_id AND p.active`,
    );

    const fila = rows[0] ?? {};
    return {
      tenants: Number(fila.tenants ?? 0),
      activos: Number(fila.activos ?? 0),
      suspendidos: Number(fila.suspendidos ?? 0),
      enPreparacion: Number(fila.en_preparacion ?? 0),
      fallidos: Number(fila.fallidos ?? 0),
      altasDelMes: Number(fila.altas_del_mes ?? 0),
      mrrMinor: String(fila.mrr ?? "0"),
      moneda: String(fila.moneda ?? "ARS"),
    };
  });
}
