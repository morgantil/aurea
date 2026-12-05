/**
 * Rutas de encuestas de satisfacción (RET-08).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { EngagementContext } from "../application/segment.ts";
import { respondSurvey, surveyByAppointment, surveyResults } from "../application/survey.ts";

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

export async function surveyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/surveys/appointment/:appointmentId", async (request, reply) => {
    try {
      await requirePermission("engagement.survey.read")(request as AuthedRequest, reply);
      const { appointmentId } = request.params as { appointmentId: string };
      reply.send(await surveyByAppointment(contexto(request), appointmentId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/surveys/:id/respond", async (request, reply) => {
    try {
      await requirePermission("engagement.survey.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { score?: number; comment?: string };
      if (body?.score === undefined) {
        throw new DomainError("VALIDATION_FAILED", "score es obligatorio");
      }
      reply.send(
        await respondSurvey(contexto(request), id, {
          score: body.score,
          ...(body.comment ? { comment: body.comment } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/surveys/results", async (request, reply) => {
    try {
      await requirePermission("engagement.survey.read")(request as AuthedRequest, reply);
      reply.send(await surveyResults(contexto(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
