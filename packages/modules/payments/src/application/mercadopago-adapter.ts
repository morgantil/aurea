/**
 * Adaptador real: Mercado Pago, Checkout Pro.
 *
 * Dos llamadas nomás: crear la preferencia de pago (a la que se redirige al paciente) y, desde el
 * webhook, consultar el pago por su id para confirmar el estado antes de acreditar nada — nunca se
 * confía en el cuerpo del webhook por sí solo, es solo el aviso de "fijate este pago".
 */
import type {
  PaymentPort,
  PaymentPreferenceInput,
  PaymentPreferenceResult,
  ProviderPayment,
} from "../domain/payment.ts";

const BASE_URL = "https://api.mercadopago.com";

export class MercadoPagoAdapter implements PaymentPort {
  constructor(private readonly accessToken: string) {}

  async createPreference(input: PaymentPreferenceInput): Promise<PaymentPreferenceResult> {
    const respuesta = await fetch(`${BASE_URL}/checkout/preferences`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: [
          {
            title: input.description,
            quantity: 1,
            currency_id: input.currency,
            unit_price: Number(input.amountMinor) / 100,
          },
        ],
        external_reference: input.externalReference,
        notification_url: input.notificationUrl,
      }),
    });

    if (!respuesta.ok) {
      throw new Error(
        `mercado pago rechazó la preferencia: ${respuesta.status} ${await respuesta.text()}`,
      );
    }

    const cuerpo = (await respuesta.json()) as { id: string; init_point: string };
    return { externalId: cuerpo.id, initPoint: cuerpo.init_point };
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPayment> {
    const respuesta = await fetch(`${BASE_URL}/v1/payments/${providerPaymentId}`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });

    if (!respuesta.ok) {
      throw new Error(`mercado pago rechazó la consulta del pago: ${respuesta.status}`);
    }

    const cuerpo = (await respuesta.json()) as {
      status: string;
      transaction_amount: number;
      external_reference: string | null;
    };

    const estado =
      cuerpo.status === "approved" || cuerpo.status === "pending" || cuerpo.status === "rejected"
        ? cuerpo.status
        : "other";

    return {
      status: estado,
      amountMinor: BigInt(Math.round(cuerpo.transaction_amount * 100)),
      externalReference: cuerpo.external_reference,
    };
  }
}
