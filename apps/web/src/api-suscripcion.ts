/**
 * Cliente de planes y suscripción.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Plan {
  code: string;
  name: string;
  priceMinor: string;
  currency: string;
}

export interface Suscripcion {
  id: string;
  plan_code: string;
  status: string;
  price_minor: string;
  currency: string;
  seats: number;
  current_period_start: string;
  current_period_end: string;
}

export interface Uso {
  metric: string;
  used: number;
  limit: number | null;
  check: { allowed: boolean; remaining: number | null; nearLimit: boolean };
}

export interface Factura {
  id: string;
  number: string;
  period_start: string;
  period_end: string;
  totalMinor: string;
  currency: string;
  status: string;
}

export function planes(sesion: Sesion) {
  return pedir<{ plans: Plan[] }>(sesion, "/v1/billing/plans");
}

export function suscripcion(sesion: Sesion) {
  return pedir<Suscripcion>(sesion, "/v1/billing/subscription");
}

export function uso(sesion: Sesion) {
  return pedir<{ usage: Uso[] }>(sesion, "/v1/billing/usage");
}

export function suscribir(
  sesion: Sesion,
  input: { planCode: string; price: string; seats?: number },
) {
  return pedir<{ subscriptionId: string; cycle: { start: string; end: string } }>(
    sesion,
    "/v1/billing/subscribe",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function cambiarPlan(sesion: Sesion, input: { planCode: string; price: string }) {
  return pedir<{
    from: string;
    to: string;
    prorated: { amountMinor: string; kind: string; daysRemaining: number; daysInCycle: number };
  }>(sesion, "/v1/billing/change-plan", { method: "POST", body: JSON.stringify(input) });
}

export function emitirFactura(sesion: Sesion) {
  return pedir<{ invoiceId: string; number: string; totalMinor: string }>(
    sesion,
    "/v1/billing/invoices",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

export function facturas(sesion: Sesion) {
  return pedir<{ invoices: Factura[] }>(sesion, "/v1/billing/invoices");
}

export function textoMetrica(metric: string): string {
  const mapa: Record<string, string> = {
    seats: "Usuarios",
    branches: "Sucursales",
    patients: "Pacientes",
    storage_mb: "Almacenamiento (MB)",
    messages_month: "Mensajes del mes",
    documents: "Archivos",
  };
  return mapa[metric] ?? metric;
}

export function textoEstado(status: string): string {
  const mapa: Record<string, string> = {
    active: "Activa",
    trial: "En prueba",
    past_due: "Pago vencido",
    cancelled: "Cancelada",
    draft: "Borrador",
    issued: "Emitida",
    paid: "Pagada",
    void: "Anulada",
  };
  return mapa[status] ?? status;
}
