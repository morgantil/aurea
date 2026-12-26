/**
 * Cliente de cobros y cuenta corriente.
 */
import { pedir } from "./api.ts";
import type { Sesion } from "./sesion.ts";

export interface FilaAntiguedad {
  patientId: string;
  patientName: string;
  current: string;
  d0_30: string;
  d31_60: string;
  d61_90: string;
  d90_plus: string;
  total: string;
}

export interface Antiguedad {
  asOf: string;
  clients: FilaAntiguedad[];
  totals: Omit<FilaAntiguedad, "patientId" | "patientName">;
}

export function antiguedad(sesion: Sesion) {
  return pedir<Antiguedad>(sesion, "/v1/collections/aging");
}

export interface MovimientoCuenta {
  kind: string;
  debitMinor: string;
  creditMinor: string;
  occurred_at: string;
  entry_id: string;
  source_type: string | null;
  source_id: string | null;
  payment_status: string | null;
}

export function cuentaCorriente(sesion: Sesion, patientId: string) {
  return pedir<{
    balanceMinor: string;
    movements: MovimientoCuenta[];
  }>(sesion, `/v1/finance/patients/${patientId}/account`);
}

/** Anular un cobro (HU-131, HU-107): revierte el pago completo con un asiento contrario. */
export function anularCobro(sesion: Sesion, paymentId: string, reason: string) {
  return pedir<{ status: string }>(sesion, `/v1/collections/payments/${paymentId}/reverse`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/** Reembolsar total o parcialmente un cobro (HU-131, HU-060). */
export function reembolsarCobro(
  sesion: Sesion,
  paymentId: string,
  input: { amount: string; reason: string },
) {
  return pedir<{ entryId: string }>(sesion, `/v1/finance/payments/${paymentId}/refund`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function registrarCobro(
  sesion: Sesion,
  input: { patientId: string; branchId: string; method: string; amount: string },
) {
  return pedir<{ paymentId: string; entryId: string }>(sesion, "/v1/finance/payments", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function imputarCobro(
  sesion: Sesion,
  paymentId: string,
  input: { patientId: string; branchId: string },
) {
  return pedir<{ receiptNumber: string; unappliedMinor: string }>(
    sesion,
    `/v1/collections/payments/${paymentId}/apply`,
    { method: "POST", body: JSON.stringify(input) },
  );
}
