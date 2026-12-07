/**
 * Rutas de membresías (RET-07).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createMembershipTier,
  listMembershipTiers,
  membershipHistory,
  membershipStatus,
  recalculateMembership,
} from "../application/membership.ts";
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

export async function membershipRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/membership/tiers", async (request, reply) => {
    try {
      await requirePermission("engagement.membership.read")(request as AuthedRequest, reply);
      reply.send({ tiers: await listMembershipTiers(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/membership/tiers", async (request, reply) => {
    try {
      await requirePermission("engagement.membership.write")(request as AuthedRequest, reply);
      const body = request.body as { name?: string; minPoints?: number; benefits?: string };
      if (!body?.name || body?.minPoints === undefined) {
        throw new DomainError("VALIDATION_FAILED", "name y minPoints son obligatorios");
      }
      reply.code(201).send(
        await createMembershipTier(contexto(request), {
          name: body.name,
          minPoints: body.minPoints,
          ...(body.benefits ? { benefits: body.benefits } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/membership/patients/:id", async (request, reply) => {
    try {
      await requirePermission("engagement.membership.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await membershipStatus(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/membership/patients/:id/recalculate", async (request, reply) => {
    try {
      await requirePermission("engagement.membership.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await recalculateMembership(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/membership/patients/:id/history", async (request, reply) => {
    try {
      await requirePermission("engagement.membership.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send({
        history: await membershipHistory(contexto(request), id, 50, restrictToOwner),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
