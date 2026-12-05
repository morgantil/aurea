/**
 * Dominio de pagos: el puerto hacia el proveedor y las validaciones puras.
 *
 * El dominio no sabe que el proveedor es Mercado Pago — solo conoce esta forma. Pagos,
 * facturación fiscal y mensajería comparten el mismo criterio en todo el proyecto.
 */
import { DomainError } from "@aurea/kernel";

export interface PaymentPreferenceInput {
  externalReference: string;
  amountMinor: bigint;
  currency: string;
  description: string;
  notificationUrl: string;
}

export interface PaymentPreferenceResult {
  externalId: string;
  initPoint: string;
}

export interface ProviderPayment {
  status: "approved" | "pending" | "rejected" | "other";
  amountMinor: bigint;
  externalReference: string | null;
}

/** Un pago tal como lo lista la búsqueda del proveedor (`COB-07`, `HU-059`): necesita su propio
 * id, que `ProviderPayment` no lleva porque `fetchPayment` ya lo recibe aparte. */
export interface ProviderPaymentSummary extends ProviderPayment {
  id: string;
  dateApproved: string | null;
}

/** Respuesta del proveedor a una solicitud de reembolso (`COB-06`, `HU-060`). */
export interface RefundResult {
  id: string;
  status: "approved" | "pending" | "rejected" | "other";
  amountMinor: bigint;
}

export interface PaymentPort {
  createPreference(input: PaymentPreferenceInput): Promise<PaymentPreferenceResult>;
  fetchPayment(providerPaymentId: string): Promise<ProviderPayment>;
  /** Pagos aprobados por el proveedor en el rango, para conciliar contra lo registrado. */
  listApprovedPayments(input: { from: string; to: string }): Promise<ProviderPaymentSummary[]>;
  /** Pide la devolución, total o parcial, de un pago ya aprobado. */
  refundPayment(providerPaymentId: string, amountMinor: bigint): Promise<RefundResult>;
}

/** No se puede iniciar un pago si no hay nada que cobrarle al paciente. */
export function assertHasBalance(balanceMinor: bigint): void {
  if (balanceMinor <= 0n) {
    throw new DomainError("PRECONDITION_FAILED", "no hay saldo pendiente para pagar");
  }
}
