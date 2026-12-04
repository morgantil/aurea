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
} from "../domain/payment.ts";
import { MercadoPagoAdapter } from "./mercadopago-adapter.ts";

/** Adaptador de memoria: no llama a ningún proveedor; las pruebas simulan el aviso del webhook. */
export class MemoryAdapter implements PaymentPort {
  public readonly created: { externalId: string; input: PaymentPreferenceInput }[] = [];
  private readonly pagos = new Map<string, ProviderPayment>();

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

  /** Solo para pruebas: deja preparado lo que Mercado Pago reportaría para ese pago. */
  simulate(providerPaymentId: string, payment: ProviderPayment): void {
    this.pagos.set(providerPaymentId, payment);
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
