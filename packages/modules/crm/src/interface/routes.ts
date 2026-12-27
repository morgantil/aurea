/**
 * Rutas de clientes.
 *
 * Contexto de desarrollo por cabeceras, igual que organización. La identidad real llega cuando
 * todas las rutas usen la sesión; está anotado en pendientes.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { recordAccess } from "@aurea/module-audit";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import { toCsv } from "@aurea/module-reports";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { listConsentDocuments, publishConsentDocument } from "../application/consent-document.ts";
import {
  anonymizePatient,
  assignOwner,
  assignOwnerBulk,
  assignTag,
  type CrmContext,
  canContactPatient,
  changePatientStatus,
  createPatient,
  createTag,
  getPatient,
  listTags,
  mergePatients,
  patientTimeline,
  searchPatients,
  setConsent,
  undoMergePatients,
  updatePatientContact,
} from "../application/patient.ts";
import type { ConsentKind, PatientStatus } from "../domain/patient.ts";

function contexto(request: FastifyRequest): CrmContext {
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

export async function crmRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/crm/patients", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const body = request.body as {
        fullName?: string;
        document?: string;
        birthDate?: string;
        email?: string;
        phone?: string;
      };
      const resultado = await createPatient(contexto(request), {
        fullName: body?.fullName ?? "",
        ...(body?.document ? { document: body.document } : {}),
        ...(body?.birthDate ? { birthDate: body.birthDate } : {}),
        ...(body?.email ? { email: body.email } : {}),
        ...(body?.phone ? { phone: body.phone } : {}),
      });
      // CLI-05/HU-001 (CA-05): quién dio de alta, cuándo y con qué datos iniciales.
      await recordAccess(contexto(request), {
        action: "crm.patient.created",
        entityType: "patient",
        entityId: resultado.patientId,
        detail: {
          fullName: body?.fullName ?? "",
          ...(body?.document ? { document: body.document } : {}),
        },
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/crm/patients", async (request, reply) => {
    try {
      await requirePermission("crm.patient.read")(request as AuthedRequest, reply);
      const query = request.query as {
        q?: string;
        status?: string;
        limit?: string;
        cursor?: string;
        format?: string;
      };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const { patients: pacientes, nextCursor } = await searchPatients(contexto(request), {
        ...(query.q ? { query: query.q } : {}),
        ...(query.status ? { status: query.status as PatientStatus } : {}),
        ...(query.limit ? { limit: Number(query.limit) } : {}),
        ...(query.cursor ? { cursor: query.cursor } : {}),
        ...(restrictToOwner ? { restrictToOwner } : {}),
      });

      // exportación filtrada (CLI-12, HU-088): mismo filtro, mismo listado (primera página), otro formato.
      if (query.format === "csv") {
        const ctx = contexto(request);
        await recordAccess(ctx, {
          action: "crm.patient.export",
          entityType: "crm.patient.export",
          entityId: ctx.tenantId,
          detail: { query: request.query as Record<string, unknown> },
        });
        reply
          .header("content-type", "text/csv; charset=utf-8")
          .header("content-disposition", 'attachment; filename="clientes.csv"')
          .send(toCsv(pacientes as unknown as Record<string, unknown>[]));
        return;
      }

      reply.send({ patients: pacientes, nextCursor });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/crm/patients/:id", async (request, reply) => {
    try {
      await requirePermission("crm.patient.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await getPatient(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Línea de tiempo unificada del cliente (CLI-09): turnos, ventas, pagos, comunicaciones,
   * documentos y accesos, ordenados por fecha y paginados en la consulta SQL. */
  app.get("/v1/crm/patients/:id/timeline", async (request, reply) => {
    try {
      await requirePermission("crm.patient.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: string; offset?: string };
      reply.send(
        await patientTimeline(contexto(request), id, {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.offset ? { offset: Number(query.offset) } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Reasignación individual del responsable comercial (CLI-08, HU-087). */
  app.post("/v1/crm/patients/:id/owner", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const body = request.body as { ownerUserId?: string };
      if (!body?.ownerUserId) {
        throw new DomainError("VALIDATION_FAILED", "ownerUserId es obligatorio");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await assignOwner(contexto(request), id, body.ownerUserId, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Reasignación masiva (CLI-08, HU-087): mismo criterio de alcance, aplicado uno por uno. */
  app.post("/v1/crm/patients/owner/bulk", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const body = request.body as { patientIds?: string[]; ownerUserId?: string };
      if (!body?.ownerUserId || !body?.patientIds?.length) {
        throw new DomainError("VALIDATION_FAILED", "patientIds y ownerUserId son obligatorios");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await assignOwnerBulk(
          contexto(request),
          body.patientIds,
          body.ownerUserId,
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Anonimización de datos personales ante pedido de supresión (CLI-17, HU-089). */
  app.post("/v1/crm/patients/:id/anonymize", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await anonymizePatient(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Edición de datos de contacto: solo se valida lo que llega. */
  app.patch("/v1/crm/patients/:id", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = (request.body ?? {}) as {
        fullName?: string;
        email?: string | null;
        phone?: string | null;
        address?: string | null;
      };
      reply.send(await updatePatientContact(contexto(request), id, body));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/crm/patients/:id/status", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { status?: PatientStatus; reason?: string };
      if (!body?.status) throw new DomainError("VALIDATION_FAILED", "status es obligatorio");
      reply.send(await changePatientStatus(contexto(request), id, body.status, body.reason));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Fusión de duplicados (CLI-04): mueve lo movible del secundario al principal. */
  app.post("/v1/crm/patients/:id/merge", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { secondaryPatientId?: string };
      if (!body?.secondaryPatientId) {
        throw new DomainError("VALIDATION_FAILED", "secondaryPatientId es obligatorio");
      }
      reply.send(await mergePatients(contexto(request), id, body.secondaryPatientId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Deshace una fusión puntual, por su id (CLI-04). */
  app.post("/v1/crm/patients/merges/:mergeId/undo", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { mergeId } = request.params as { mergeId: string };
      await undoMergePatients(contexto(request), mergeId);
      reply.send({ mergeId, undone: true });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/crm/patients/:id/consents", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { kind?: ConsentKind; granted?: boolean; source?: string };
      if (!body?.kind || typeof body.granted !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "kind y granted son obligatorios");
      }
      reply.send(await setConsent(contexto(request), id, body.kind, body.granted, body.source));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/crm/patients/:id/contactable", async (request, reply) => {
    try {
      await requirePermission("crm.patient.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { kind?: ConsentKind };
      if (!query.kind) throw new DomainError("VALIDATION_FAILED", "indicá ?kind=");
      reply.send(await canContactPatient(contexto(request), id, query.kind));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/crm/tags", async (request, reply) => {
    try {
      reply.send({ tags: await listTags(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/crm/tags", async (request, reply) => {
    try {
      await requirePermission("crm.tag.write")(request as AuthedRequest, reply);
      const body = request.body as { name?: string; color?: string; clinical?: boolean };
      if (!body?.name) throw new DomainError("VALIDATION_FAILED", "name es obligatorio");
      const resultado = await createTag(contexto(request), {
        name: body.name,
        ...(body.color ? { color: body.color } : {}),
        ...(body.clinical !== undefined ? { clinical: body.clinical } : {}),
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/crm/patients/:id/tags", async (request, reply) => {
    try {
      await requirePermission("crm.patient.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { tagId?: string };
      if (!body?.tagId) throw new DomainError("VALIDATION_FAILED", "tagId es obligatorio");
      reply.send(await assignTag(contexto(request), id, body.tagId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Publica una versión nueva de un consentimiento (POR-05): la anterior queda inactiva, nunca editada. */
  app.post("/v1/crm/consent-documents", async (request, reply) => {
    try {
      await requirePermission("crm.consent_document.write")(request as AuthedRequest, reply);
      const body = request.body as { kind?: string; title?: string; body?: string };
      if (!body?.kind || !body?.title || !body?.body) {
        throw new DomainError("VALIDATION_FAILED", "kind, title y body son obligatorios");
      }
      reply.code(201).send(
        await publishConsentDocument(contexto(request), {
          kind: body.kind,
          title: body.title,
          body: body.body,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/crm/consent-documents", async (request, reply) => {
    try {
      const query = request.query as { kind?: string };
      if (!query.kind) throw new DomainError("VALIDATION_FAILED", "indicá ?kind=");
      reply.send({ versions: await listConsentDocuments(contexto(request), query.kind) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
