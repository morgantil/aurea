/**
 * Rutas de cobros e imputación.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  applyPaymentToSales,
  paymentDetail,
  receivablesAging,
  reversePayment,
} from "../application/collections.ts";
import type { FinanceContext } from "../application/ledger.ts";

function contexto(request: FastifyRequest): FinanceContext {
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
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function collectionsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/collections/payments/:id/apply", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as {
        patientId?: string;
        branchId?: string;
        preferSaleIds?: string[];
      };
      if (!body?.patientId || !body?.branchId) {
        throw new DomainError("VALIDATION_FAILED", "patientId y branchId son obligatorios");
      }
      reply.send(
        await applyPaymentToSales(contexto(request), {
          paymentId: id,
          patientId: body.patientId,
          branchId: body.branchId,
          ...(body.preferSaleIds ? { preferSaleIds: body.preferSaleIds } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/collections/payments/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await paymentDetail(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/collections/payments/:id/reverse", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      reply.send(await reversePayment(contexto(request), id, body?.reason ?? ""));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/collections/aging", async (request, reply) => {
    try {
      const query = request.query as { asOf?: string };
      reply.send(await receivablesAging(contexto(request), query.asOf));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
