/**
 * Rutas del copiloto.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ask, type CopilotContext, conversation } from "../application/copilot.ts";

function contexto(request: FastifyRequest): CopilotContext {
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

export async function copilotRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/copilot/ask", async (request, reply) => {
    try {
      await requirePermission("copilot.ask")(request as AuthedRequest, reply);
      const body = request.body as { question?: string; conversationId?: string };
      if (!body?.question) throw new DomainError("VALIDATION_FAILED", "question es obligatoria");
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await ask(
          contexto(request),
          {
            question: body.question,
            ...(body.conversationId ? { conversationId: body.conversationId } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/copilot/conversations/:id", async (request, reply) => {
    try {
      await requirePermission("copilot.ask")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send({ messages: await conversation(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
