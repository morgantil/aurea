/**
 * Cliente de ventas.
 *
 * Un flujo de mostrador es una secuencia: presupuesto → líneas → conversión → cobro → recibo.
 * Se expone por pasos y no como una única llamada para que la pantalla pueda mostrar el total
 * antes de cobrar.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface Servicio {
  id: string;
  code: string;
  name: string;
  duration_minutes: number;
  price: { amountMinor: string; currency: string; source: string } | null;
}

export interface Linea {
  id: string;
  kind: string;
  description: string;
  quantity: number;
  unitMinor: string;
  totalMinor: string;
  reason?: string | null;
}

export interface Presupuesto {
  id: string;
  status: string;
  patient_id: string;
  totalMinor: string;
  lines: Linea[];
}

export function servicios(sesion: Sesion, branchId: string) {
  return pedir<{ services: Servicio[] }>(sesion, `/v1/catalog/services?branchId=${branchId}`);
}

export function nuevoPresupuesto(sesion: Sesion, branchId: string, patientId: string) {
  return pedir<{ quoteId: string }>(sesion, "/v1/sales/quotes", {
    method: "POST",
    body: JSON.stringify({ branchId, patientId }),
  });
}

export function agregarLinea(
  sesion: Sesion,
  quoteId: string,
  input: {
    description: string;
    quantity: number;
    unitPrice: string;
    serviceId?: string;
    kind?: string;
    reason?: string;
  },
) {
  return pedir<{ lineId: string; totalMinor: string }>(
    sesion,
    `/v1/sales/quotes/${quoteId}/lines`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function verPresupuesto(sesion: Sesion, quoteId: string) {
  return pedir<Presupuesto>(sesion, `/v1/sales/quotes/${quoteId}`);
}

export function convertir(sesion: Sesion, quoteId: string) {
  return pedir<{ saleId: string; totalMinor: string; lines: number }>(
    sesion,
    `/v1/sales/quotes/${quoteId}/convert`,
    { method: "POST" },
  );
}
