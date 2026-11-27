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

export function cuentaCorriente(sesion: Sesion, patientId: string) {
  return pedir<{
    balanceMinor: string;
    movements: { kind: string; debitMinor: string; creditMinor: string; occurred_at: string }[];
  }>(sesion, `/v1/finance/patients/${patientId}/account`);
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
