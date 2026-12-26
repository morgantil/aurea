/**
 * Rutas de suscripciones y límites.
 */

import {
  DomainError,
  monedaDelTenant,
  parse,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type BillingContext,
  changePlan,
  currentSubscription,
  issueInvoice,
  listInvoices,
  subscribe,
  usageWithLimits,
} from "../application/subscription.ts";
import { checkLimit } from "../domain/subscription.ts";

function contexto(request: FastifyRequest): BillingContext {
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

function fallo(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function billingRoutes(app: FastifyInstance): Promise<void> {
  /** Catálogo de planes disponibles, para poder elegir uno. */
  app.get("/v1/billing/plans", async (request, reply) => {
    try {
      const { withPlatformTx } = await import("@aurea/db");
      const filas = await withPlatformTx(async (tx) => {
        const { rows } = await tx.query(
          "SELECT code, name, price_minor, currency FROM platform.plan WHERE active ORDER BY price_minor",
        );
        return rows;
      });
      reply.send({
        plans: filas.map((fila) => ({
          code: fila.code,
          name: fila.name,
          priceMinor: String(fila.price_minor),
          currency: fila.currency,
        })),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
  app.get("/v1/billing/subscription", async (request, reply) => {
    try {
      await requirePermission("billing.subscription.read")(request as AuthedRequest, reply);
      const suscripcion = await currentSubscription(contexto(request));
      if (!suscripcion) throw new DomainError("NOT_FOUND", "el negocio no tiene suscripción");
      reply.send(suscripcion);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/billing/subscribe", async (request, reply) => {
    try {
      await requirePermission("billing.subscription.write")(request as AuthedRequest, reply);
      const body = request.body as {
        planCode?: string;
        price?: string;
        seats?: number;
        trial?: boolean;
      };
      if (!body?.planCode || !body?.price) {
        throw new DomainError("VALIDATION_FAILED", "planCode y price son obligatorios");
      }
      reply.code(201).send(
        await subscribe(contexto(request), {
          planCode: body.planCode,
          priceMinor: parse(body.price, monedaDelTenant(request.headers)).amount,
          ...(body.seats !== undefined ? { seats: body.seats } : {}),
          ...(body.trial !== undefined ? { trial: body.trial } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/billing/change-plan", async (request, reply) => {
    try {
      await requirePermission("billing.subscription.write")(request as AuthedRequest, reply);
      const body = request.body as { planCode?: string; price?: string; changeDate?: string };
      if (!body?.planCode || !body?.price) {
        throw new DomainError("VALIDATION_FAILED", "planCode y price son obligatorios");
      }
      reply.send(
        await changePlan(contexto(request), {
          planCode: body.planCode,
          priceMinor: parse(body.price, monedaDelTenant(request.headers)).amount,
          ...(body.changeDate ? { changeDate: body.changeDate } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/billing/usage", async (request, reply) => {
    try {
      await requirePermission("billing.subscription.read")(request as AuthedRequest, reply);
      const uso = await usageWithLimits(contexto(request));
      reply.send({
        usage: uso.map((fila) => ({
          ...fila,
          check: checkLimit(fila, 0),
        })),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/billing/invoices", async (request, reply) => {
    try {
      await requirePermission("billing.invoice.write")(request as AuthedRequest, reply);
      reply.code(201).send(await issueInvoice(contexto(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/billing/invoices", async (request, reply) => {
    try {
      await requirePermission("billing.subscription.read")(request as AuthedRequest, reply);
      reply.send({ invoices: await listInvoices(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
