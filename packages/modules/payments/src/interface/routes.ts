/**
 * Rutas de pagos.
 *
 * Solo el webhook de Mercado Pago vive acá: sin sesión, sin cabecera de tenant, lo llama el
 * proveedor. El pago del saldo desde el portal se expone en `/v1/portal/payments` (módulo
 * `portal`), porque es ahí donde ya vive la sesión del paciente.
 */
import type { FastifyInstance } from "fastify";
import { handleMercadoPagoWebhook } from "../application/payment.ts";

export async function paymentsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/payments/webhooks/mercadopago", async (request, reply) => {
    try {
      await handleMercadoPagoWebhook(request.body as { type?: string; data?: { id?: string } });
    } catch (error) {
      // Mercado Pago reintenta si no responde 200: un error nuestro no tiene que bloquear sus
      // reintentos futuros, pero tampoco se oculta.
      console.error("error procesando webhook de Mercado Pago", error);
    }
    reply.code(200).send({ received: true });
  });
}
