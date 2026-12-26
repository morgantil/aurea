/**
 * Rutas de auditoría, soporte y cuotas.
 *
 * Toda lectura de bitácora se audita a sí misma: leer quién hizo qué también deja rastro.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type AuditContext,
  activeSupportSession,
  activityForUser,
  closeSupportSession,
  consumeQuota,
  exportLogCsv,
  historyForEntity,
  type LogFilters,
  openSupportSession,
  quotaStatus,
  recordAccess,
  searchLog,
  setQuota,
  verifyLogIntegrity,
} from "../application/audit.ts";

function contextOf(request: FastifyRequest): AuditContext {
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

function fail(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

export async function auditRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/audit/entity/:type/:id", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { type, id } = request.params as { type: string; id: string };
      const rows = await historyForEntity(context, type, id);
      await recordAccess(context, {
        action: "audit.entity.read",
        entityType: type,
        entityId: id,
        detail: { rows: rows.length },
      });
      reply.send({ history: rows });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/audit/user/:id", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { id } = request.params as { id: string };
      const query = request.query as { from?: string; to?: string };
      reply.send({
        activity: await activityForUser(context, id, {
          ...(query.from ? { from: query.from } : {}),
          ...(query.to ? { to: query.to } : {}),
        }),
      });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Registro manual de un acceso que la ruta no puede inferir. */
  app.post("/v1/audit/events", async (request, reply) => {
    try {
      await requirePermission("audit.event.write")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const body = request.body as {
        action?: string;
        entityType?: string;
        entityId?: string;
        outcome?: "success" | "denied" | "failed";
        detail?: Record<string, unknown>;
      };
      if (!body?.action) throw new DomainError("VALIDATION_FAILED", "action es obligatorio");
      await recordAccess(context, {
        action: body.action,
        ...(body.entityType ? { entityType: body.entityType } : {}),
        ...(body.entityId ? { entityId: body.entityId } : {}),
        ...(body.outcome ? { outcome: body.outcome } : {}),
        ...(body.detail ? { detail: body.detail } : {}),
        ...(request.ip ? { ip: request.ip } : {}),
      });
      reply.code(201).send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/support/sessions", async (request, reply) => {
    try {
      await requirePermission("audit.support.manage")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const body = request.body as {
        operatorId?: string;
        userId?: string;
        reason?: string;
        consent?: boolean;
        minutes?: number;
      };
      if (!body?.operatorId || !body?.userId) {
        throw new DomainError("VALIDATION_FAILED", "operatorId y userId son obligatorios");
      }
      const result = await openSupportSession(context, {
        operatorId: body.operatorId,
        userId: body.userId,
        reason: body.reason ?? "",
        consent: body.consent ?? false,
        ...(body.minutes ? { minutes: body.minutes } : {}),
      });
      reply.code(201).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/support/sessions/:id", async (request, reply) => {
    try {
      await requirePermission("audit.support.manage")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { id } = request.params as { id: string };
      await closeSupportSession(context, id);
      reply.send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  /**
   * ¿Hay una sesión de soporte activa para este usuario? `operatorId` es opcional: el propio
   * administrador impersonado la pregunta sin saber de antemano qué operador lo está ayudando —
   * es el aviso de `HU-005.4` (HU-079), una consulta, no un empuje.
   */
  app.get("/v1/support/sessions/active", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const query = request.query as { operatorId?: string; userId?: string };
      if (!query.userId) {
        throw new DomainError("VALIDATION_FAILED", "userId es obligatorio");
      }
      const active = await activeSupportSession(context, query.userId, query.operatorId);
      reply.send({ active: active ?? null });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** AUD-02: búsqueda combinada por entidad, actor, acción y fecha, con paginación en servidor. */
  app.get("/v1/audit/log", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const query = request.query as LogFilters & { limit?: string; offset?: string };
      const resultado = await searchLog(
        context,
        {
          ...(query.entityType ? { entityType: query.entityType } : {}),
          ...(query.entityId ? { entityId: query.entityId } : {}),
          ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
          ...(query.action ? { action: query.action } : {}),
          ...(query.from ? { from: query.from } : {}),
          ...(query.to ? { to: query.to } : {}),
        },
        {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.offset ? { offset: Number(query.offset) } : {}),
        },
      );
      reply.send(resultado);
    } catch (error) {
      fail(reply, error);
    }
  });

  /**
   * AUD-08: exportación filtrada de la bitácora para auditorías externas, en CSV. Usa el mismo
   * filtro que `/v1/audit/log` — coincide con la consulta en pantalla para el mismo filtro.
   */
  app.get("/v1/audit/export", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const query = request.query as LogFilters;
      const filtros: LogFilters = {
        ...(query.entityType ? { entityType: query.entityType } : {}),
        ...(query.entityId ? { entityId: query.entityId } : {}),
        ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
        ...(query.action ? { action: query.action } : {}),
        ...(query.from ? { from: query.from } : {}),
        ...(query.to ? { to: query.to } : {}),
      };
      const csv = await exportLogCsv(context, filtros);
      await recordAccess(context, {
        action: "audit.export",
        detail: { filters: filtros as Record<string, unknown> },
      });
      reply
        .header("content-type", "text/csv; charset=utf-8")
        .header("content-disposition", 'attachment; filename="bitacora.csv"')
        .send(csv);
    } catch (error) {
      fail(reply, error);
    }
  });

  /** AUD-06: ¿la bitácora de este negocio tiene filas alteradas o faltantes? */
  app.get("/v1/audit/integrity", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      reply.send(await verifyLogIntegrity(context));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/quotas/:key", async (request, reply) => {
    try {
      await requirePermission("audit.read")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { key } = request.params as { key: string };
      reply.send(await quotaStatus(context, key));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.put("/v1/quotas/:key", async (request, reply) => {
    try {
      await requirePermission("audit.quota.write")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { key } = request.params as { key: string };
      const body = request.body as { limit?: number; period?: string };
      if (typeof body?.limit !== "number") {
        throw new DomainError("VALIDATION_FAILED", "limit es obligatorio");
      }
      await setQuota(context, {
        key,
        limit: body.limit,
        ...(body.period ? { period: body.period } : {}),
      });
      reply.send({ key, limit: body.limit });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/quotas/:key/consume", async (request, reply) => {
    try {
      await requirePermission("audit.quota.write")(request as AuthedRequest, reply);
      const context = contextOf(request);
      const { key } = request.params as { key: string };
      const body = request.body as { amount?: number };
      const result = await consumeQuota(context, key, body?.amount ?? 1);
      reply.code(result.ok ? 200 : 409).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });
}
