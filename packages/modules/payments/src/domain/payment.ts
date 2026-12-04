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

export interface PaymentPort {
  createPreference(input: PaymentPreferenceInput): Promise<PaymentPreferenceResult>;
  fetchPayment(providerPaymentId: string): Promise<ProviderPayment>;
}

/** No se puede iniciar un pago si no hay nada que cobrarle al paciente. */
export function assertHasBalance(balanceMinor: bigint): void {
  if (balanceMinor <= 0n) {
    throw new DomainError("PRECONDITION_FAILED", "no hay saldo pendiente para pagar");
  }
}
