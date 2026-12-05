/**
 * Puerto de pagos.
 *
 * El dominio no sabe si detrás hay Mercado Pago u otro proveedor. En desarrollo, sin
 * `MERCADOPAGO_ACCESS_TOKEN`, se usa `MemoryAdapter`; en producción, el adaptador real. Mismo
 * criterio que ya usa `comms` con `MessagePort`.
 */
import type {
  PaymentPort,
  PaymentPreferenceInput,
  PaymentPreferenceResult,
  ProviderPayment,
  ProviderPaymentSummary,
  RefundResult,
} from "../domain/payment.ts";
import { MercadoPagoAdapter } from "./mercadopago-adapter.ts";

/** Adaptador de memoria: no llama a ningún proveedor; las pruebas simulan el aviso del webhook. */
export class MemoryAdapter implements PaymentPort {
  public readonly created: { externalId: string; input: PaymentPreferenceInput }[] = [];
  public readonly refunded: { providerPaymentId: string; amountMinor: bigint }[] = [];
  private readonly pagos = new Map<string, ProviderPaymentSummary>();
  private refundResponse: RefundResult["status"] = "approved";

  async createPreference(input: PaymentPreferenceInput): Promise<PaymentPreferenceResult> {
    const externalId = input.externalReference;
    this.created.push({ externalId, input });
    return { externalId, initPoint: `https://mercadopago.test/checkout/${externalId}` };
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPayment> {
    const pago = this.pagos.get(providerPaymentId);
    if (!pago) {
      return { status: "other", amountMinor: 0n, externalReference: null };
    }
    return pago;
  }

  async listApprovedPayments(input: {
    from: string;
    to: string;
  }): Promise<ProviderPaymentSummary[]> {
    return [...this.pagos.values()].filter(
      (pago) =>
        pago.status === "approved" &&
        pago.dateApproved !== null &&
        pago.dateApproved >= input.from &&
        pago.dateApproved <= input.to,
    );
  }

  async refundPayment(providerPaymentId: string, amountMinor: bigint): Promise<RefundResult> {
    this.refunded.push({ providerPaymentId, amountMinor });
    return {
      id: `refund-${providerPaymentId}-${this.refunded.length}`,
      status: this.refundResponse,
      amountMinor,
    };
  }

  /** Solo para pruebas: fuerza lo que el proveedor respondería al próximo reembolso. */
  simulateRefundResponse(status: RefundResult["status"]): void {
    this.refundResponse = status;
  }

  /** Solo para pruebas: deja preparado lo que Mercado Pago reportaría para ese pago. */
  simulate(providerPaymentId: string, payment: ProviderPayment, dateApproved?: string): void {
    this.pagos.set(providerPaymentId, {
      ...payment,
      id: providerPaymentId,
      dateApproved:
        payment.status === "approved" ? (dateApproved ?? new Date().toISOString()) : null,
    });
  }
}

let instancia: PaymentPort | undefined;

export function getPaymentPort(): PaymentPort {
  instancia ??= process.env.MERCADOPAGO_ACCESS_TOKEN
    ? new MercadoPagoAdapter(process.env.MERCADOPAGO_ACCESS_TOKEN)
    : new MemoryAdapter();
  return instancia;
}

export function setPaymentPort(port: PaymentPort): void {
  instancia = port;
}

/**
 * Fábrica para un puerto a partir de una credencial propia de un negocio (`COB-01`, `HU-062`).
 * Separada de `getPaymentPort`/`setPaymentPort` (el token global) porque cada negocio con
 * credencial propia necesita su propio adaptador, no el singleton compartido — las pruebas
 * reemplazan esta fábrica para no pegarle a la API real con un token de prueba.
 */
let fabricaPorToken: (accessToken: string) => PaymentPort = (accessToken) =>
  new MercadoPagoAdapter(accessToken);

export function paymentPortForToken(accessToken: string): PaymentPort {
  return fabricaPorToken(accessToken);
}

export function setPaymentAdapterFactory(fabrica: (accessToken: string) => PaymentPort): void {
  fabricaPorToken = fabrica;
}
