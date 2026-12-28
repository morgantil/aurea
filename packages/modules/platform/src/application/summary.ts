/**
 * Resumen del negocio para el superadmin.
 *
 * Es la pantalla que mira quien vende el sistema: cuántos centros hay, cuántos están activos y cuánto
 * factura la plataforma por mes. Se calcula sobre las tablas de plataforma, sin tocar datos clínicos.
 *
 * La facturación es **estimada**: suma el precio de lista del plan de cada centro activo. El importe
 * realmente cobrado vive en las facturas de cada suscripción, y conciliarlo es otra tarea.
 *
 * "En riesgo" (HU-005.2) es, literal: activo, y (sin ingreso en los últimos 14 días, o con una
 * factura vencida). No hay un campo "fecha de vencimiento" en `platform.invoice` — se interpreta
 * como "emitida, no pagada, y ya pasó el fin de su período", que es lo que hay sin inventar una
 * columna nueva.
 */
import { withPlatformTx } from "@aurea/db";

export interface ResumenNegocio {
  tenants: number;
  activos: number;
  suspendidos: number;
  enPreparacion: number;
  fallidos: number;
  altasDelMes: number;
  enRiesgo: number;
  mrrMinor: string;
  /**
   * `null` cuando ningún centro activo tiene un plan asignado (HU-149): sin un plan no hay moneda
   * que informar, y asumir "ARS" sería el mismo hardcodeo de configuración de negocio que esta
   * historia corrige — se muestra el vacío tal cual es.
   */
  moneda: string | null;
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
         count(*) FILTER (
           WHERE t.status = 'active' AND (
             COALESCE(s.ultimo_acceso, t.created_at) < now() - interval '14 days'
             OR EXISTS (
               SELECT 1 FROM platform.invoice i
                WHERE i.tenant_id = t.id AND i.status = 'issued' AND i.period_end < now()
             )
           )
         )::int AS en_riesgo,
         COALESCE(sum(p.price_minor) FILTER (WHERE t.status = 'active'), 0)::text AS mrr,
         max(p.currency) AS moneda
       FROM platform.tenant t
       LEFT JOIN platform.plan p ON p.id = t.plan_id AND p.active
       LEFT JOIN (
         SELECT tenant_id, max(last_seen_at) AS ultimo_acceso FROM iam.session GROUP BY tenant_id
       ) s ON s.tenant_id = t.id`,
    );

    const fila = rows[0] ?? {};
    return {
      tenants: Number(fila.tenants ?? 0),
      activos: Number(fila.activos ?? 0),
      suspendidos: Number(fila.suspendidos ?? 0),
      enPreparacion: Number(fila.en_preparacion ?? 0),
      fallidos: Number(fila.fallidos ?? 0),
      altasDelMes: Number(fila.altas_del_mes ?? 0),
      enRiesgo: Number(fila.en_riesgo ?? 0),
      mrrMinor: String(fila.mrr ?? "0"),
      moneda: fila.moneda === null || fila.moneda === undefined ? null : String(fila.moneda),
    };
  });
}
