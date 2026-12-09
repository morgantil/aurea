/**
 * Rutas de fichas clínicas.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  accessTrail,
  amendRecord,
  createTemplate,
  getTemplateVersion,
  listTemplates,
  openRecord,
  publishTemplateVersion,
  type RecordsContext,
  recordHistory,
  saveDraft,
  signRecord,
  startRecord,
  uploadRecordField,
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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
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
      await requirePermission("records.template.write")(request as AuthedRequest, reply);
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

  /** Publica una versión nueva de una plantilla (REG-05): no altera ninguna versión anterior. */
  app.post("/v1/records/templates/:id/versions", async (request, reply) => {
    try {
      await requirePermission("records.template.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        name?: string;
        specialty?: string;
        fields?: TemplateField[];
      };
      if (!body?.fields) throw new DomainError("VALIDATION_FAILED", "fields es obligatorio");
      reply.code(201).send(
        await publishTemplateVersion(contexto(request), {
          templateId: id,
          ...(body.name ? { name: body.name } : {}),
          ...(body.specialty !== undefined ? { specialty: body.specialty } : {}),
          fields: body.fields,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/templates/:id/versions/:versionNumber", async (request, reply) => {
    try {
      const { id, versionNumber } = request.params as { id: string; versionNumber: string };
      reply.send(
        await getTemplateVersion(contexto(request), {
          templateId: id,
          versionNumber: Number(versionNumber),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records", async (request, reply) => {
    try {
      await requirePermission("records.record.write")(request as AuthedRequest, reply);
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
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await startRecord(
          contexto(request),
          {
            patientId: body.patientId,
            branchId: body.branchId,
            templateId: body.templateId,
            professionalId: body.professionalId,
            ...(body.appointmentId ? { appointmentId: body.appointmentId } : {}),
            ...(body.content ? { content: body.content } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/records/:id", async (request, reply) => {
    try {
      await requirePermission("records.record.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { content?: Record<string, unknown> };
      if (!body?.content) throw new DomainError("VALIDATION_FAILED", "content es obligatorio");
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await saveDraft(contexto(request), id, body.content, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Sube un archivo/imagen para un campo de la ficha (REG-02, HU-119). No completa el campo: eso se hace con el PUT de arriba, mandando el `documentId` que esto devuelve. */
  app.post("/v1/records/:id/fields/:key/upload", async (request, reply) => {
    try {
      await requirePermission("records.record.write")(request as AuthedRequest, reply);
      const { id, key } = request.params as { id: string; key: string };
      const body = request.body as { filename?: string; contentType?: string; content?: string };
      if (!body?.filename || !body?.contentType || !body?.content) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del archivo");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await uploadRecordField(
          contexto(request),
          id,
          key,
          {
            filename: body.filename,
            contentType: body.contentType,
            content: body.content,
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records/:id/sign", async (request, reply) => {
    try {
      await requirePermission("records.record.sign")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await signRecord(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/records/:id/amend", async (request, reply) => {
    try {
      await requirePermission("records.record.amend")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { content?: Record<string, unknown>; reason?: string };
      if (!body?.content || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "content y reason son obligatorios");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply
        .code(201)
        .send(
          await amendRecord(
            contexto(request),
            id,
            { content: body.content, reason: body.reason },
            restrictToOwner,
          ),
        );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/:id", async (request, reply) => {
    try {
      await requirePermission("records.record.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as {
        sameBranch?: string;
        reason?: string;
        action?: AccessAction;
      };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await openRecord(
          contexto(request),
          id,
          {
            ...(query.sameBranch === "true" ? { sameBranch: true } : {}),
            ...(query.reason ? { reason: query.reason } : {}),
            ...(query.action ? { action: query.action } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Fichas de un paciente, para la pantalla clínica. */
  app.get("/v1/records/patients/:id/records", async (request, reply) => {
    try {
      await requirePermission("records.record.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      await assertPatientInCartera(contexto(request), id, restrictToOwner);
      const { withTenantTx } = await import("@aurea/db");
      const filas = await withTenantTx(contexto(request), async (tx) => {
        const { rows } = await tx.query(
          `SELECT r.id, r.status, r.signed_at, r.version_number, t.name AS template_name,
                  r.created_at
             FROM records.record r
             JOIN records.template t ON t.tenant_id = r.tenant_id AND t.id = r.template_id
            WHERE r.patient_id = $1
            ORDER BY r.created_at DESC
            LIMIT 50`,
          [id],
        );
        return rows;
      });
      reply.send({ records: filas });
    } catch (error) {
      fallo(reply, error);
    }
  });
  app.get("/v1/records/:id/history", async (request, reply) => {
    try {
      await requirePermission("records.record.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send({ versions: await recordHistory(contexto(request), id, restrictToOwner) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/records/patients/:id/access", async (request, reply) => {
    try {
      await requirePermission("records.record.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send({
        accesses: await accessTrail(contexto(request), id, undefined, restrictToOwner),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
