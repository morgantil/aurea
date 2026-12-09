/**
 * Rutas de retención y bloqueo legal.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  activeHolds,
  anonymizePatientData,
  expiryReport,
  exportPatient,
  listPolicies,
  placeHold,
  type RetentionContext,
  releaseHold,
  retentionLog,
  upsertPolicy,
} from "../application/retention.ts";
import type { RetentionAction, RetentionEntity } from "../domain/retention.ts";

function contexto(request: FastifyRequest): RetentionContext {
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

export async function retentionRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/retention/policies", async (request, reply) => {
    try {
      await requirePermission("retention.read")(request as AuthedRequest, reply);
      reply.send({ policies: await listPolicies(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/retention/policies", async (request, reply) => {
    try {
      await requirePermission("retention.policy.write")(request as AuthedRequest, reply);
      const body = request.body as {
        entity?: RetentionEntity;
        retentionMonths?: number;
        action?: RetentionAction;
        legalBasis?: string;
      };
      if (!body?.entity || !body?.retentionMonths || !body?.action || !body?.legalBasis) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos de la política");
      }
      reply.send(
        await upsertPolicy(contexto(request), {
          entity: body.entity,
          retentionMonths: Number(body.retentionMonths),
          action: body.action,
          legalBasis: body.legalBasis,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/retention/expiry", async (request, reply) => {
    try {
      await requirePermission("retention.read")(request as AuthedRequest, reply);
      const query = request.query as { asOf?: string };
      reply.send(await expiryReport(contexto(request), query.asOf));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/retention/patients/:id/holds", async (request, reply) => {
    try {
      await requirePermission("retention.hold.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string; reference?: string };
      if (!body?.reason) throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      reply.code(201).send(
        await placeHold(contexto(request), {
          patientId: id,
          reason: body.reason,
          ...(body.reference ? { reference: body.reference } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/retention/patients/:id/holds", async (request, reply) => {
    try {
      await requirePermission("retention.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send({ holds: await activeHolds(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/retention/holds/:id/release", async (request, reply) => {
    try {
      await requirePermission("retention.hold.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await releaseHold(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/retention/patients/:id/anonymize", async (request, reply) => {
    try {
      await requirePermission("retention.anonymize")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { asOf?: string };
      reply.send(await anonymizePatientData(contexto(request), id, body?.asOf));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/retention/patients/:id/export", async (request, reply) => {
    try {
      await requirePermission("retention.export")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await exportPatient(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/retention/log", async (request, reply) => {
    try {
      await requirePermission("retention.read")(request as AuthedRequest, reply);
      const query = request.query as { limit?: string };
      reply.send({
        entries: await retentionLog(contexto(request), query.limit ? Number(query.limit) : 100),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
