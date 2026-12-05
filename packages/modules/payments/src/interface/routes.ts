/**
 * Rutas de pagos.
 *
 * El webhook de Mercado Pago vive acá sin sesión, sin cabecera de tenant: lo llama el proveedor.
 * El pago del saldo desde el portal se expone en `/v1/portal/payments` (módulo `portal`), porque
 * es ahí donde ya vive la sesión del paciente. La conciliación (`COB-07`, `HU-059`) también vive
 * acá, pero con su propio esquema de autenticación: es una operación de operador de plataforma,
 * no de un negocio — ver la historia para el porqué.
 */

import { DomainError, toProblem } from "@aurea/kernel";
import { authenticateOperator } from "@aurea/module-platform";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { handleMercadoPagoWebhook, reconcilePayments } from "../application/payment.ts";

async function requireOperator(request: FastifyRequest) {
  const header = request.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return authenticateOperator(token);
}

function fail(reply: FastifyReply, error: unknown): void {
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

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

  app.get("/v1/payments/reconcile", async (request, reply) => {
    try {
      await requireOperator(request);
      const query = request.query as { from?: string; to?: string };
      if (!query.from || !query.to) {
        throw new DomainError("VALIDATION_FAILED", "from y to son obligatorios");
      }
      reply.send(await reconcilePayments({ from: query.from, to: query.to }));
    } catch (error) {
      fail(reply, error);
    }
  });
}
