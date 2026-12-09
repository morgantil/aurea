/**
 * Rutas de fichaje (RRH-05).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  listPerformanceReviews,
  recordPerformanceReview,
} from "../application/performance-review.ts";
import {
  correctTimeEntry,
  type HrContext,
  listTimeEntries,
  recordTimeEntry,
} from "../application/time-entry.ts";
import type { PerformanceCriterion } from "../domain/performance-review.ts";
import type { TimeEntryKind } from "../domain/time-entry.ts";

function contexto(request: FastifyRequest): HrContext {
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

export async function hrRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/hr/time-entries", async (request, reply) => {
    try {
      await requirePermission("hr.time_entry.write")(request as AuthedRequest, reply);
      const body = request.body as {
        professionalId?: string;
        kind?: TimeEntryKind;
        recordedAt?: string;
      };
      if (!body?.professionalId || !body?.kind) {
        throw new DomainError("VALIDATION_FAILED", "professionalId y kind son obligatorios");
      }
      reply.code(201).send(
        await recordTimeEntry(contexto(request), {
          professionalId: body.professionalId,
          kind: body.kind,
          ...(body.recordedAt ? { recordedAt: body.recordedAt } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/hr/time-entries", async (request, reply) => {
    try {
      const query = request.query as { professionalId?: string; from?: string; to?: string };
      if (!query.professionalId) {
        throw new DomainError("VALIDATION_FAILED", "professionalId es obligatorio");
      }
      reply.send({
        entries: await listTimeEntries(contexto(request), {
          professionalId: query.professionalId,
          ...(query.from ? { from: query.from } : {}),
          ...(query.to ? { to: query.to } : {}),
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/hr/time-entries/:id/correct", async (request, reply) => {
    try {
      await requirePermission("hr.time_entry.correct")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { recordedAt?: string; reason?: string };
      if (!body?.recordedAt || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "recordedAt y reason son obligatorios");
      }
      reply.code(201).send(
        await correctTimeEntry(contexto(request), id, {
          recordedAt: body.recordedAt,
          reason: body.reason,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Registra una evaluación de desempeño (RRH-07): el evaluador es siempre quien la registra. */
  app.post("/v1/hr/performance-reviews", async (request, reply) => {
    try {
      await requirePermission("hr.performance_review.write")(request as AuthedRequest, reply);
      const body = request.body as {
        professionalId?: string;
        periodStart?: string;
        periodEnd?: string;
        criteria?: PerformanceCriterion[];
        overallComment?: string;
      };
      if (!body?.professionalId || !body?.periodStart || !body?.periodEnd) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "professionalId, periodStart y periodEnd son obligatorios",
        );
      }
      reply.code(201).send(
        await recordPerformanceReview(contexto(request), {
          professionalId: body.professionalId,
          periodStart: body.periodStart,
          periodEnd: body.periodEnd,
          criteria: body.criteria ?? [],
          ...(body.overallComment ? { overallComment: body.overallComment } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Evaluaciones de desempeño de un profesional (RRH-07). Lectura sensible: datos de personal. */
  app.get("/v1/hr/performance-reviews", async (request, reply) => {
    try {
      await requirePermission("hr.performance_review.read")(request as AuthedRequest, reply);
      const query = request.query as { professionalId?: string };
      if (!query.professionalId) {
        throw new DomainError("VALIDATION_FAILED", "professionalId es obligatorio");
      }
      reply.send({
        reviews: await listPerformanceReviews(contexto(request), query.professionalId),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
