/**
 * Rutas de segmentos (RET-01/RET-02).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  copySegment,
  createSegment,
  deactivateSegment,
  type EngagementContext,
  listSegments,
  seedPredefinedSegments,
  segmentMembers,
  updateSegment,
} from "../application/segment.ts";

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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function engagementRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/segments", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.read")(request as AuthedRequest, reply);
      reply.send({ segments: await listSegments(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/segments", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.write")(request as AuthedRequest, reply);
      const body = request.body as { name?: string; description?: string; criteria?: unknown };
      if (!body?.name || !body?.criteria) {
        throw new DomainError("VALIDATION_FAILED", "name y criteria son obligatorios");
      }
      reply.code(201).send(
        await createSegment(contexto(request), {
          name: body.name,
          criteria: body.criteria,
          ...(body.description ? { description: body.description } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/segments/seed-predefined", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.write")(request as AuthedRequest, reply);
      await seedPredefinedSegments(contexto(request));
      reply.send({ segments: await listSegments(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.patch("/v1/engagement/segments/:id", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { name?: string; description?: string; criteria?: unknown };
      reply.send(await updateSegment(contexto(request), id, body ?? {}));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/segments/:id/copy", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { name?: string };
      reply.code(201).send(await copySegment(contexto(request), id, body?.name));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/segments/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      await deactivateSegment(contexto(request), id);
      reply.send({ id, active: false });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/segments/:id/members", async (request, reply) => {
    try {
      await requirePermission("engagement.segment.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: string; offset?: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await segmentMembers(
          contexto(request),
          id,
          {
            ...(query.limit ? { limit: Number(query.limit) } : {}),
            ...(query.offset ? { offset: Number(query.offset) } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });
}
