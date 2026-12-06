/**
 * Módulo de reportes: tablero, ingresos, turnos y retención. Solo lectura.
 */

export {
  agendaDetail,
  appointmentsSummary,
  cashControl,
  dashboard,
  firstVisits,
  paymentsByMethod,
  profitability,
  type ReportsContext,
  retention,
  revenueSummary,
  topServices,
} from "./src/application/reports.ts";
export { toCsv } from "./src/domain/export.ts";
export {
  assertPeriod,
  averageTicket,
  dailySeries,
  daysIn,
  monthPeriod,
  noShowRate,
  occupancyRate,
  type Period,
  percent,
  previousPeriod,
  quarterPeriod,
  retentionRate,
  round1,
  type Variation,
  variation,
} from "./src/domain/metrics.ts";
export { reportsRoutes } from "./src/interface/routes.ts";
