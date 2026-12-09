/**
 * Rutas de archivos.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { recordAccess } from "@aurea/module-audit";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createDocumentVersion,
  type DocumentsContext,
  deleteDocument,
  getDocument,
  listDocuments,
  listDocumentVersions,
  photoGallery,
  readDocumentByKey,
  setPhotoSharing,
  uploadDocument,
} from "../application/document.ts";

function contexto(request: FastifyRequest): DocumentsContext {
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

export async function documentsRoutes(app: FastifyInstance): Promise<void> {
  // el cuerpo es base64 en JSON: simple y suficiente hasta que exista carga directa al almacenamiento
  app.addContentTypeParser(
    "application/octet-stream",
    { parseAs: "buffer" },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.post("/v1/documents", async (request, reply) => {
    try {
      await requirePermission("documents.document.write")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const body = request.body as {
        ownerType?: "patient" | "record" | "appointment" | "sale" | "supplier" | "tenant";
        ownerId?: string;
        branchId?: string;
        filename?: string;
        contentType?: string;
        content?: string;
        docType?: string;
        professionalId?: string;
        treatmentId?: string;
      };
      if (
        !body?.ownerType ||
        !body?.ownerId ||
        !body?.filename ||
        !body?.contentType ||
        !body?.content
      ) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del archivo");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await uploadDocument(
          contexto(request),
          {
            ownerType: body.ownerType,
            ownerId: body.ownerId,
            ...(body.branchId ? { branchId: body.branchId } : {}),
            filename: body.filename,
            contentType: body.contentType,
            content: body.content,
            ...(body.docType ? { docType: body.docType } : {}),
            ...(body.professionalId ? { professionalId: body.professionalId } : {}),
            ...(body.treatmentId ? { treatmentId: body.treatmentId } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/documents/:id", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const query = request.query as { expires?: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const resultado = await getDocument(
        contexto(request),
        id,
        {
          ...(query.expires ? { expiresSeconds: Number(query.expires) } : {}),
        },
        restrictToOwner,
      );
      // DOC-07: pedir el enlace de descarga es el hecho auditable — la descarga en sí (el
      // enlace firmado) es deliberadamente anónima, sin sesión.
      await recordAccess(contexto(request), {
        action: "documents.document.downloaded",
        entityType: "document",
        entityId: id,
      });
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/documents", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const query = request.query as { ownerType?: string; ownerId?: string; docType?: string };
      if (!query.ownerType || !query.ownerId) {
        throw new DomainError("VALIDATION_FAILED", "ownerType y ownerId son obligatorios");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send({
        documents: await listDocuments(
          contexto(request),
          {
            ownerType: query.ownerType,
            ownerId: query.ownerId,
            ...(query.docType ? { docType: query.docType } : {}),
          },
          restrictToOwner,
        ),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Galería de fotos de un paciente (DOC-03): cronológica, con profesional y tratamiento. */
  app.get("/v1/documents/gallery", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const query = request.query as { patientId?: string };
      if (!query.patientId) throw new DomainError("VALIDATION_FAILED", "patientId es obligatorio");
      reply.send({ photos: await photoGallery(contexto(request), query.patientId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Comparte (o deja de compartir) una foto con el paciente desde el portal (POR-07). */
  app.post("/v1/documents/:id/share", async (request, reply) => {
    try {
      await requirePermission("documents.document.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { shared?: boolean };
      if (body?.shared === undefined) {
        throw new DomainError("VALIDATION_FAILED", "shared es obligatorio");
      }
      reply.send(await setPhotoSharing(contexto(request), id, body.shared));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Enlace firmado de vida corta (DOC-06): sin sesión ni permiso — la firma es la única
   * credencial, y vence. Reemplaza a la vieja `/v1/documents/:id/content`, que servía los bytes
   * directo desde el dominio de la aplicación con el permiso como único control.
   */
  app.get("/v1/documents/content/:key", async (request, reply) => {
    try {
      const { key } = request.params as { key: string };
      const { exp, sig } = request.query as { exp?: string; sig?: string };
      if (!exp || !sig) throw new DomainError("UNAUTHENTICATED", "enlace inválido");
      const { bytes, filename, contentType } = await readDocumentByKey(
        decodeURIComponent(key),
        Number(exp),
        sig,
      );
      reply
        .header("content-type", contentType)
        .header("content-disposition", `attachment; filename="${encodeURIComponent(filename)}"`)
        .header("x-content-type-options", "nosniff")
        .send(Buffer.from(bytes));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Versionado (DOC-05): sube una versión nueva sobre un documento, sin tocar la original. */
  app.post("/v1/documents/:id/versions", async (request, reply) => {
    try {
      await requirePermission("documents.document.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { filename?: string; contentType?: string; content?: string };
      if (!body?.filename || !body?.contentType || !body?.content) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del archivo");
      }
      reply.code(201).send(
        await createDocumentVersion(contexto(request), id, {
          filename: body.filename,
          contentType: body.contentType,
          content: body.content,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/documents/:id/versions", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send({ versions: await listDocumentVersions(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/documents/:id", async (request, reply) => {
    try {
      await requirePermission("documents.document.delete")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await deleteDocument(contexto(request), id, body?.reason ?? "", restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
