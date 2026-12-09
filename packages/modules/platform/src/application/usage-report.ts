/**
 * Uso y métricas por negocio, por período (PLT-09, HU-090; errores agregados en HU-116).
 *
 * "Usuarios activos" acá es distinto de lo que mide `billing.usage` (usuarios con
 * `status = 'active'` hoy, para los topes del plan): este reporte es por período, así que
 * "activos" es quién inició sesión en ese rango — dato que existe desde que el trabajador audita
 * `iam.user.logged_in` (HU-085). Almacenamiento sigue siendo una foto del momento, no tiene
 * sentido "almacenamiento del período".
 *
 * "Errores" (`ADR-020`, HU-116): 5xx/excepciones no capturadas del período, nunca rechazos de
 * negocio esperables — los registra el hook global de observabilidad, esto solo los cuenta.
 */

import type { TenantId } from "@aurea/kernel";
import { countDistinctActors } from "@aurea/module-audit";
import { usage } from "@aurea/module-billing";
import { countMessagesSent } from "@aurea/module-comms";
import { countQueries } from "@aurea/module-copilot";
import { countErrors } from "./error-log.ts";

export interface UsageReportPeriod {
  from?: string;
  to?: string;
}

export interface UsageReport {
  from: string;
  to: string;
  activeUsers: number;
  messagesSent: number;
  copilotQueries: number;
  storageMb: number;
  errors: number;
}

function primerDiaDelMes(): string {
  const hoy = new Date();
  return new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString().slice(0, 10);
}

export async function usageReport(
  tenantId: TenantId,
  period: UsageReportPeriod = {},
): Promise<UsageReport> {
  const from = period.from ?? primerDiaDelMes();
  const to = period.to ?? new Date().toISOString().slice(0, 10);
  const context = { tenantId };

  const [activeUsers, messagesSent, copilotQueries, usoActual, errors] = await Promise.all([
    countDistinctActors(context, "iam.user.logged_in", from, to),
    countMessagesSent(context, from, to),
    countQueries(context, from, to),
    usage(context),
    countErrors(tenantId, from, to),
  ]);

  const almacenamiento = usoActual.find((item) => item.metric === "storage_mb");

  return {
    from,
    to,
    activeUsers,
    messagesSent,
    copilotQueries,
    storageMb: almacenamiento ? Number(almacenamiento.used) : 0,
    errors,
  };
}
