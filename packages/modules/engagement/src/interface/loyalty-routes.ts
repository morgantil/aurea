/**
 * Rutas de puntos de fidelización (RET-06).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  applyLoyaltyRule,
  createLoyaltyRule,
  listLoyaltyRules,
  loyaltyBalance,
  loyaltyMovements,
} from "../application/loyalty.ts";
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

export async function loyaltyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/loyalty/rules", async (request, reply) => {
    try {
      await requirePermission("engagement.loyalty.read")(request as AuthedRequest, reply);
      reply.send({ rules: await listLoyaltyRules(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/loyalty/rules", async (request, reply) => {
    try {
      await requirePermission("engagement.loyalty.write")(request as AuthedRequest, reply);
      const body = request.body as {
        concept?: string;
        kind?: string;
        points?: number;
        validFrom?: string;
        validUntil?: string;
      };
      if (!body?.concept || !body?.kind || body?.points === undefined) {
        throw new DomainError("VALIDATION_FAILED", "concept, kind y points son obligatorios");
      }
      reply.code(201).send(
        await createLoyaltyRule(contexto(request), {
          concept: body.concept,
          kind: body.kind,
          points: body.points,
          ...(body.validFrom ? { validFrom: body.validFrom } : {}),
          ...(body.validUntil ? { validUntil: body.validUntil } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/loyalty/apply", async (request, reply) => {
    try {
      await requirePermission("engagement.loyalty.write")(request as AuthedRequest, reply);
      const body = request.body as { patientId?: string; ruleId?: string; reference?: string };
      if (!body?.patientId || !body?.ruleId) {
        throw new DomainError("VALIDATION_FAILED", "patientId y ruleId son obligatorios");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await applyLoyaltyRule(
          contexto(request),
          {
            patientId: body.patientId,
            ruleId: body.ruleId,
            ...(body.reference ? { reference: body.reference } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/loyalty/patients/:id/balance", async (request, reply) => {
    try {
      await requirePermission("engagement.loyalty.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await loyaltyBalance(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/loyalty/patients/:id/movements", async (request, reply) => {
    try {
      await requirePermission("engagement.loyalty.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send({
        movements: await loyaltyMovements(contexto(request), id, 50, restrictToOwner),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
