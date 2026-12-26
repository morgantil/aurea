/**
 * Rutas de pagos.
 *
 * El webhook de Mercado Pago vive acá sin sesión, sin cabecera de tenant: lo llama el proveedor.
 * El pago del saldo desde el portal se expone en `/v1/portal/payments` (módulo `portal`), porque
 * es ahí donde ya vive la sesión del paciente. La conciliación (`COB-07`, `HU-059`) también vive
 * acá, pero con su propio esquema de autenticación: es una operación de operador de plataforma,
 * no de un negocio — ver la historia para el porqué. El reembolso (`COB-06`, `HU-060`) sí es una
 * acción de negocio, con sesión y permiso normales.
 */

import { withTenantTx } from "@aurea/db";
import {
  DomainError,
  monedaDelTenant,
  parse,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import { authenticateOperator } from "@aurea/module-platform";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  deactivateGatewayCredential,
  listGatewayCredentials,
  saveGatewayCredential,
} from "../application/credential.ts";
import {
  deactivateDepositPolicy,
  listDepositPolicies,
  setDepositPolicy,
} from "../application/deposit-policy.ts";
import {
  handleMercadoPagoWebhook,
  type PaymentsContext,
  reconcilePayments,
  refundBalancePayment,
} from "../application/payment.ts";

async function requireOperator(request: FastifyRequest) {
  const header = request.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return authenticateOperator(token);
}

function fail(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

function contexto(request: FastifyRequest): PaymentsContext {
  const tenantId = request.headers["x-tenant-id"];
  const userId = request.headers["x-user-id"];
  if (typeof tenantId !== "string" || !tenantId) {
    throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
  }
  return {
    tenantId: tenantId as TenantId,
    ...(typeof userId === "string" && userId ? { userId: userId as UserId } : {}),
  };
}

/**
 * `payments.refund.write` es de alcance sucursal: hay que resolver la sucursal del intento de
 * pago *antes* de llamar a `requirePermission`, mismo criterio que ya usa `finance` para la caja.
 */
async function marcarSucursalDelIntento(
  request: FastifyRequest,
  paymentIntentId: string,
): Promise<void> {
  const fila = await withTenantTx(contexto(request), async (tx) => {
    const { rows } = await tx.query("SELECT branch_id FROM payments.payment_intent WHERE id = $1", [
      paymentIntentId,
    ]);
    return rows[0] as { branch_id?: string } | undefined;
  });
  if (fila?.branch_id) {
    (request.query as Record<string, unknown>).branchId = fila.branch_id;
  }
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

  app.post("/v1/payments/:id/refund", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDelIntento(request, id);
      await requirePermission("payments.refund.write")(request as AuthedRequest, reply);
      const body = request.body as { reason?: string; amount?: string };
      if (!body?.reason?.trim()) {
        throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      }
      reply.code(201).send(
        await refundBalancePayment(contexto(request), {
          paymentIntentId: id,
          reason: body.reason,
          ...(body.amount
            ? { amountMinor: parse(body.amount, monedaDelTenant(request.headers)).amount }
            : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/payments/credentials", async (request, reply) => {
    try {
      await requirePermission("payments.credential.write")(request as AuthedRequest, reply);
      const body = request.body as {
        environment?: "test" | "production";
        accessToken?: string;
        publicKey?: string;
        branchId?: string;
      };
      if (!body?.environment || !body?.accessToken) {
        throw new DomainError("VALIDATION_FAILED", "environment y accessToken son obligatorios");
      }
      reply.code(201).send(
        await saveGatewayCredential(contexto(request), {
          environment: body.environment,
          accessToken: body.accessToken,
          ...(body.publicKey ? { publicKey: body.publicKey } : {}),
          ...(body.branchId ? { branchId: body.branchId } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/payments/credentials", async (request, reply) => {
    try {
      await requirePermission("payments.credential.write")(request as AuthedRequest, reply);
      reply.send({ credentials: await listGatewayCredentials(contexto(request)) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/payments/credentials/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("payments.credential.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await deactivateGatewayCredential(contexto(request), id));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/payments/deposit-policies", async (request, reply) => {
    try {
      await requirePermission("payments.deposit_policy.write")(request as AuthedRequest, reply);
      const body = request.body as { amount?: string; serviceId?: string };
      if (!body?.amount) {
        throw new DomainError("VALIDATION_FAILED", "amount es obligatorio");
      }
      reply.code(201).send(
        await setDepositPolicy(contexto(request), {
          amountMinor: parse(body.amount, monedaDelTenant(request.headers)).amount,
          ...(body.serviceId ? { serviceId: body.serviceId } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/payments/deposit-policies", async (request, reply) => {
    try {
      await requirePermission("payments.deposit_policy.write")(request as AuthedRequest, reply);
      reply.send({ policies: await listDepositPolicies(contexto(request)) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/payments/deposit-policies/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("payments.deposit_policy.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await deactivateDepositPolicy(contexto(request), id));
    } catch (error) {
      fail(reply, error);
    }
  });
}
