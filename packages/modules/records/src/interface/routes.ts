/**
 * Rutas de fichas clínicas.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  accessTrail,
  amendRecord,
  createTemplate,
  listTemplates,
  openRecord,
  type RecordsContext,
  recordHistory,
  saveDraft,
  signRecord,
  startRecord,
} from "../application/record.ts";
import type { AccessAction, TemplateField } from "../domain/record.ts";

function contexto(request: FastifyRequest): RecordsContext {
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

export async function recordsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/records/templates", async (request, reply) => {
    try {
      reply.send({ templates: await listTemplates(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records/templates", async (request, reply) => {
    try {
      const body = request.body as {
        code?: string;
        name?: string;
        specialty?: string;
        fields?: TemplateField[];
      };
      if (!body?.code || !body?.name) {
        throw new DomainError("VALIDATION_FAILED", "code y name son obligatorios");
      }
      reply.code(201).send(
        await createTemplate(contexto(request), {
          code: body.code,
          name: body.name,
          ...(body.specialty ? { specialty: body.specialty } : {}),
          fields: body.fields ?? [],
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records", async (request, reply) => {
    try {
      const body = request.body as {
        patientId?: string;
        branchId?: string;
        templateId?: string;
        professionalId?: string;
        appointmentId?: string;
        content?: Record<string, unknown>;
      };
      if (!body?.patientId || !body?.branchId || !body?.templateId || !body?.professionalId) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos de la ficha");
      }
      reply.code(201).send(
        await startRecord(contexto(request), {
          patientId: body.patientId,
          branchId: body.branchId,
          templateId: body.templateId,
          professionalId: body.professionalId,
          ...(body.appointmentId ? { appointmentId: body.appointmentId } : {}),
          ...(body.content ? { content: body.content } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/records/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { content?: Record<string, unknown> };
      if (!body?.content) throw new DomainError("VALIDATION_FAILED", "content es obligatorio");
      reply.send(await saveDraft(contexto(request), id, body.content));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records/:id/sign", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await signRecord(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records/:id/amend", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { content?: Record<string, unknown>; reason?: string };
      if (!body?.content || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "content y reason son obligatorios");
      }
      reply
        .code(201)
        .send(
          await amendRecord(contexto(request), id, { content: body.content, reason: body.reason }),
        );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const query = request.query as {
        sameBranch?: string;
        reason?: string;
        action?: AccessAction;
      };
      reply.send(
        await openRecord(contexto(request), id, {
          ...(query.sameBranch === "true" ? { sameBranch: true } : {}),
          ...(query.reason ? { reason: query.reason } : {}),
          ...(query.action ? { action: query.action } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/:id/history", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ versions: await recordHistory(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/patients/:id/access", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ accesses: await accessTrail(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
