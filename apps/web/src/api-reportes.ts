/**
 * Cliente de reportes.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Tablero {
  period: { from: string; to: string };
  previousPeriod: { from: string; to: string };
  revenue: {
    totalMinor: string;
    averageTicketMinor: string;
    salesCount: number;
    variation: { absolute: string; percent: number; direction: "up" | "down" | "flat" };
    series: { day: string; amountMinor: string }[];
  };
  appointments: {
    total: number;
    attended: number;
    noShow: number;
    cancelled: number;
    noShowRate: number;
    cancellationRate: number;
  };
  topServices: { description: string; amountMinor: string; count: number }[];
  retention: { eligible: number; returned: number; retentionRate: number };
}

export function tablero(sesion: Sesion, month: string) {
  return pedir<Tablero>(sesion, `/v1/reports/dashboard?month=${month}`);
}

export function cobrosPorMedio(sesion: Sesion, month: string) {
  return pedir<{
    methods: { method: string; amountMinor: string; count: number; share: number }[];
  }>(sesion, `/v1/reports/payments?month=${month}`);
}

export interface ControlDeCaja {
  period: { from: string; to: string };
  sessionsCount: number;
  withDifferenceCount: number;
  totals: { expectedMinor: string; countedMinor: string; differenceMinor: string };
  sessions: {
    cashSessionId: string;
    branchName: string;
    closedAt: string;
    expectedMinor: string;
    countedMinor: string;
    differenceMinor: string;
    differenceReason: string | null;
  }[];
}

export function controlDeCaja(sesion: Sesion, month: string) {
  return pedir<ControlDeCaja>(sesion, `/v1/reports/cash-control?month=${month}`);
}

export interface PrimerasConsultas {
  period: { from: string; to: string };
  count: number;
  patients: { patientId: string; patientName: string; firstVisitAt: string }[];
}

export function primerasConsultas(sesion: Sesion, month: string) {
  return pedir<PrimerasConsultas>(sesion, `/v1/reports/first-visits?month=${month}`);
}

export interface Rentabilidad {
  period: { from: string; to: string };
  sessionsCount: number;
  totals: { revenueMinor: string; costMinor: string; profitMinor: string; marginPercent: number };
  sessions: {
    appointmentId: string;
    patientName: string;
    serviceName: string;
    revenueMinor: string;
    costMinor: string;
    profitMinor: string;
    marginPercent: number;
  }[];
}

export function rentabilidad(sesion: Sesion, month: string) {
  return pedir<Rentabilidad>(sesion, `/v1/reports/profitability?month=${month}`);
}

export interface AgendaDetallada {
  period: { from: string; to: string };
  count: number;
  appointments: {
    appointmentId: string;
    startsAt: string;
    status: string;
    patientName: string;
    serviceName: string;
    professionalName: string;
    branchName: string;
  }[];
}

export function agendaDetallada(sesion: Sesion, month: string) {
  return pedir<AgendaDetallada>(sesion, `/v1/reports/agenda-detail?month=${month}`);
}

export interface ConsumoDeInsumos {
  period: { from: string; to: string };
  products: {
    productId: string;
    productName: string;
    unit: string;
    quantity: string;
    valuedMinor: string;
  }[];
  totalMinor: string;
}

export function consumoDeInsumos(sesion: Sesion, month: string, branchId?: string) {
  const sucursal = branchId ? `&branchId=${branchId}` : "";
  return pedir<ConsumoDeInsumos>(
    sesion,
    `/v1/reports/inventory-consumption?month=${month}${sucursal}`,
  );
}

export interface MovimientosDeInsumos {
  period: { from: string; to: string };
  count: number;
  movements: {
    movementId: string;
    kind: string;
    quantity: string;
    reason: string | null;
    createdAt: string;
    productName: string;
    unit: string;
    branchName: string;
  }[];
}

export function movimientosDeInsumos(sesion: Sesion, month: string, branchId?: string) {
  const sucursal = branchId ? `&branchId=${branchId}` : "";
  return pedir<MovimientosDeInsumos>(
    sesion,
    `/v1/reports/inventory-movements?month=${month}${sucursal}`,
  );
}

export function textoTipoMovimiento(kind: string): string {
  const mapa: Record<string, string> = {
    in: "Ingreso",
    out: "Egreso",
    adjust: "Ajuste",
    transfer_in: "Transferencia (entrada)",
    transfer_out: "Transferencia (salida)",
  };
  return mapa[kind] ?? kind;
}

export interface CohortesDeClientes {
  cohorts: { cohortMonth: string; patients: number; retained: number; retainedPercent: number }[];
}

export function cohortesDeClientes(sesion: Sesion) {
  return pedir<CohortesDeClientes>(sesion, "/v1/reports/client-cohorts");
}

export interface ClientesEnRiesgo {
  count: number;
  patients: { patientId: string; patientName: string; lastActivityAt: string | null }[];
}

export function clientesEnRiesgo(sesion: Sesion, branchId?: string) {
  const sucursal = branchId ? `?branchId=${branchId}` : "";
  return pedir<ClientesEnRiesgo>(sesion, `/v1/reports/clients-at-risk${sucursal}`);
}

export interface RankingDeClientes {
  period: { from: string; to: string };
  ranking: { rank: number; patientId: string; patientName: string; totalMinor: string }[];
}

export function rankingDeClientes(sesion: Sesion, month: string, branchId?: string) {
  const sucursal = branchId ? `&branchId=${branchId}` : "";
  return pedir<RankingDeClientes>(
    sesion,
    `/v1/reports/client-revenue-ranking?month=${month}${sucursal}`,
  );
}

export function textoEstadoTurno(status: string): string {
  const mapa: Record<string, string> = {
    scheduled: "Agendado",
    confirmed: "Confirmado",
    in_room: "En sala",
    attended: "Atendido",
    no_show: "No asistió",
    cancelled: "Cancelado",
  };
  return mapa[status] ?? status;
}

export function mesActual(): string {
  const ahora = new Date();
  const local = new Date(ahora.getTime() - ahora.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 7);
}

export function nombreMes(mes: string): string {
  const [anio, numero] = mes.split("-").map(Number);
  if (!anio || !numero) return mes;
  return new Date(anio, numero - 1, 1).toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric",
  });
}
