/**
 * Cliente de comisiones y liquidación.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Profesional {
  id: string;
  full_name: string;
  branch_id: string;
  category: string | null;
}

export interface Regla {
  id: string;
  professional_id: string;
  scope: string;
  kind: string;
  value: string;
  valid_from: string;
  service_id: string | null;
  category_id: string | null;
}

export type Concepto = "commission" | "referral" | "fee";

export interface ComisionPendiente {
  id: string;
  appointment_id: string;
  concept: Concepto;
  baseMinor: string;
  amountMinor: string;
  earned_on: string;
}

export interface TarifaHonorario {
  id: string;
  category: string;
  valueMinor: string;
  valid_from: string;
  valid_to: string | null;
}

export interface FilaReporte {
  id: string;
  professional_id: string;
  professional_name: string;
  appointment_id: string;
  concept: Concepto;
  baseMinor: string;
  amountMinor: string;
  status: string;
  earned_on: string;
}

export type MetodoPago = "cash" | "transfer" | "other";

export interface Liquidacion {
  id: string;
  period_start: string;
  period_end: string;
  totalMinor: string;
  status: string;
  payment_method: MetodoPago | null;
  paid_at: string | null;
}

export function profesionales(sesion: Sesion) {
  return pedir<{ professionals: Profesional[] }>(sesion, "/v1/staff/professionals");
}

export function reglas(sesion: Sesion, professionalId: string) {
  return pedir<{ rules: Regla[] }>(sesion, `/v1/staff/rules?professionalId=${professionalId}`);
}

export function crearRegla(
  sesion: Sesion,
  input: {
    professionalId: string;
    kind: "percent" | "fixed";
    value: number;
    scope?: "all" | "service" | "category";
    serviceId?: string;
  },
) {
  return pedir<{ ruleId: string }>(sesion, "/v1/staff/rules", {
    method: "POST",
    body: JSON.stringify({ ...input, scope: input.serviceId ? "service" : "all" }),
  });
}

export function comisionesPendientes(sesion: Sesion, professionalId: string) {
  return pedir<{ commissions: ComisionPendiente[] }>(
    sesion,
    `/v1/staff/professionals/${professionalId}/commissions`,
  );
}

export function liquidar(sesion: Sesion, professionalId: string, month: string, half: 1 | 2) {
  return pedir<{ settlementId: string; totalMinor: string; count: number }>(
    sesion,
    `/v1/staff/professionals/${professionalId}/settle`,
    { method: "POST", body: JSON.stringify({ month, half }) },
  );
}

export function liquidaciones(sesion: Sesion, professionalId: string) {
  return pedir<{ settlements: Liquidacion[] }>(
    sesion,
    `/v1/staff/settlements?professionalId=${professionalId}`,
  );
}

export function pagarLiquidacion(sesion: Sesion, settlementId: string, method: MetodoPago) {
  return pedir<{ settlementId: string; journalEntryId: string; paidAt: string }>(
    sesion,
    `/v1/staff/settlements/${settlementId}/pay`,
    { method: "POST", body: JSON.stringify({ method }) },
  );
}

/** Puntos básicos a porcentaje legible: 3000 → "30 %". */
export function porcentaje(valor: string): string {
  return `${(Number(valor) / 100).toFixed(0)} %`;
}

export const ETIQUETA_CONCEPTO: Record<Concepto, string> = {
  commission: "comisión",
  referral: "derivador",
  fee: "honorario",
};

export function asignarDerivador(sesion: Sesion, appointmentId: string, referredById: string) {
  return pedir<{ appointmentId: string; referredById: string }>(
    sesion,
    `/v1/staff/appointments/${appointmentId}/referral`,
    { method: "PUT", body: JSON.stringify({ referredById }) },
  );
}

export function fijarCategoria(sesion: Sesion, professionalId: string, category: string) {
  return pedir<{ professionalId: string; category: string }>(
    sesion,
    `/v1/staff/professionals/${professionalId}/category`,
    { method: "POST", body: JSON.stringify({ category }) },
  );
}

export function crearTarifa(
  sesion: Sesion,
  input: { category: string; valueMinor: number; validFrom?: string },
) {
  return pedir<{ feeRateId: string }>(sesion, "/v1/staff/fee-rates", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function tarifasDe(sesion: Sesion, category: string) {
  return pedir<{ feeRates: TarifaHonorario[] }>(
    sesion,
    `/v1/staff/fee-rates?category=${encodeURIComponent(category)}`,
  );
}

export function revertirComision(sesion: Sesion, entryId: string, reason: string) {
  return pedir<{ entryId: string; status: "reversed" }>(
    sesion,
    `/v1/staff/commissions/${entryId}/reverse`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export function reporteComisiones(
  sesion: Sesion,
  input: { from: string; to: string; professionalId?: string },
) {
  const query = new URLSearchParams({ from: input.from, to: input.to });
  if (input.professionalId) query.set("professionalId", input.professionalId);
  return pedir<{ rows: FilaReporte[]; totalMinor: string; count: number }>(
    sesion,
    `/v1/staff/commissions/report?${query.toString()}`,
  );
}
