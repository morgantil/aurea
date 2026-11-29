/**
 * Cliente de comisiones y liquidación.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Profesional {
  id: string;
  full_name: string;
  branch_id: string;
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

export interface ComisionPendiente {
  id: string;
  appointment_id: string;
  baseMinor: string;
  amountMinor: string;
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
