/**
 * Rutas de seguimientos (RET-03) y alertas (RET-04).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  closeFollowUp,
  createFollowUp,
  listAlerts,
  listFollowUps,
} from "../application/follow-up.ts";
import type { EngagementContext } from "../application/segment.ts";

function contexto(request: FastifyRequest): EngagementContext {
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

export async function followUpRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/follow-ups", async (request, reply) => {
    try {
      await requirePermission("engagement.follow_up.read")(request as AuthedRequest, reply);
      const query = request.query as { patientId?: string; responsibleUserId?: string };
      reply.send({
        followUps: await listFollowUps(contexto(request), {
          ...(query.patientId ? { patientId: query.patientId } : {}),
          ...(query.responsibleUserId ? { responsibleUserId: query.responsibleUserId } : {}),
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/follow-ups", async (request, reply) => {
    try {
      await requirePermission("engagement.follow_up.write")(request as AuthedRequest, reply);
      const body = request.body as {
        patientId?: string;
        type?: string;
        responsibleUserId?: string;
        nextStep?: string;
        nextStepAt?: string;
      };
      if (!body?.patientId || !body?.type || !body?.responsibleUserId) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "patientId, type y responsibleUserId son obligatorios",
        );
      }
      reply.code(201).send(
        await createFollowUp(contexto(request), {
          patientId: body.patientId,
          type: body.type,
          responsibleUserId: body.responsibleUserId,
          ...(body.nextStep ? { nextStep: body.nextStep } : {}),
          ...(body.nextStepAt ? { nextStepAt: body.nextStepAt } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/follow-ups/:id/close", async (request, reply) => {
    try {
      await requirePermission("engagement.follow_up.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { result?: string };
      reply.send(await closeFollowUp(contexto(request), id, body?.result));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/alerts", async (request, reply) => {
    try {
      await requirePermission("engagement.follow_up.read")(request as AuthedRequest, reply);
      reply.send({ alerts: await listAlerts(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
