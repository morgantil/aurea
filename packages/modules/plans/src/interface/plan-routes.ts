/**
 * Rutas de planes emitidos: alta, detalle, movimientos, consumo y reversa (PLN-02 a 06, 09).
 */
import { DomainError, monedaDelTenant, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  consumeSession,
  issuePlan,
  listPlansForPatient,
  type PlansContext,
  planDetail,
  planMovements,
  reverseConsumption,
} from "../application/plan.ts";

function contexto(request: FastifyRequest): PlansContext {
  const tenantId = request.headers["x-tenant-id"];
  const userId = request.headers["x-user-id"];
  if (typeof tenantId !== "string" || !tenantId) {
    throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
  }
  return {
    tenantId: tenantId as TenantId,
    currency: monedaDelTenant(request.headers),
    ...(typeof userId === "string" && userId ? { userId: userId as UserId } : {}),
  };
}

function restrictToOwner(request: FastifyRequest): string | undefined {
  const authed = request as AuthedRequest;
  return authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
}

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function planRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/plans/patients/:patientId/plans", async (request, reply) => {
    try {
      await requirePermission("plans.plan.read")(request as AuthedRequest, reply);
      const { patientId } = request.params as { patientId: string };
      reply.send({
        plans: await listPlansForPatient(contexto(request), patientId, restrictToOwner(request)),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/plans/patients/:patientId/plans", async (request, reply) => {
    try {
      await requirePermission("plans.plan.write")(request as AuthedRequest, reply);
      const { patientId } = request.params as { patientId: string };
      const body = request.body as {
        planDefinitionId?: string;
        sourceType?: "sale" | "manual";
        sourceId?: string;
        unitsOverride?: number;
      };
      if (!body?.planDefinitionId || !body?.sourceType) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "planDefinitionId y sourceType son obligatorios",
        );
      }
      reply.code(201).send(
        await issuePlan(
          contexto(request),
          {
            patientId,
            planDefinitionId: body.planDefinitionId,
            sourceType: body.sourceType,
            ...(body.sourceId ? { sourceId: body.sourceId } : {}),
            ...(body.unitsOverride !== undefined ? { unitsOverride: body.unitsOverride } : {}),
          },
          restrictToOwner(request),
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/plans/:id", async (request, reply) => {
    try {
      await requirePermission("plans.plan.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await planDetail(contexto(request), id, restrictToOwner(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/plans/:id/movements", async (request, reply) => {
    try {
      await requirePermission("plans.plan.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: string; asOf?: string };
      reply.send({
        movements: await planMovements(
          contexto(request),
          id,
          {
            ...(query.limit ? { limit: Number(query.limit) } : {}),
            ...(query.asOf ? { asOf: query.asOf } : {}),
          },
          restrictToOwner(request),
        ),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/plans/:id/consume", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { appointmentId?: string; allowDebt?: boolean };
      if (!body?.appointmentId) {
        throw new DomainError("VALIDATION_FAILED", "appointmentId es obligatorio");
      }

      await requirePermission("plans.plan.write")(request as AuthedRequest, reply);
      if (body.allowDebt) {
        await requirePermission("plans.consumption.override")(request as AuthedRequest, reply);
      }

      reply.send(
        await consumeSession(
          contexto(request),
          id,
          {
            appointmentId: body.appointmentId,
            ...(body.allowDebt !== undefined ? { allowDebt: body.allowDebt } : {}),
          },
          restrictToOwner(request),
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/plans/:id/movements/:movementId/reverse", async (request, reply) => {
    try {
      await requirePermission("plans.consumption.reverse")(request as AuthedRequest, reply);
      const { id, movementId } = request.params as { id: string; movementId: string };
      const body = request.body as { reason?: string };
      if (!body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      }
      reply.send(
        await reverseConsumption(
          contexto(request),
          id,
          movementId,
          { reason: body.reason },
          restrictToOwner(request),
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });
}
