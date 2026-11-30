/**
 * Rutas de archivos.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type DocumentsContext,
  deleteDocument,
  getDocument,
  listDocuments,
  readDocumentContent,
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
      const body = request.body as {
        ownerType?: "patient" | "record" | "appointment" | "sale" | "supplier" | "tenant";
        ownerId?: string;
        branchId?: string;
        filename?: string;
        contentType?: string;
        content?: string;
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
      reply.code(201).send(
        await uploadDocument(contexto(request), {
          ownerType: body.ownerType,
          ownerId: body.ownerId,
          ...(body.branchId ? { branchId: body.branchId } : {}),
          filename: body.filename,
          contentType: body.contentType,
          content: body.content,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/documents/:id", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { expires?: string };
      reply.send(
        await getDocument(contexto(request), id, {
          ...(query.expires ? { expiresSeconds: Number(query.expires) } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/documents", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const query = request.query as { ownerType?: string; ownerId?: string };
      if (!query.ownerType || !query.ownerId) {
        throw new DomainError("VALIDATION_FAILED", "ownerType y ownerId son obligatorios");
      }
      reply.send({
        documents: await listDocuments(contexto(request), {
          ownerType: query.ownerType,
          ownerId: query.ownerId,
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Descarga directa, con el mismo control de acceso. */
  app.get("/v1/documents/:id/content", async (request, reply) => {
    try {
      await requirePermission("documents.document.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const { bytes, filename, contentType } = await readDocumentContent(contexto(request), id);
      reply
        .header("content-type", contentType)
        .header("content-disposition", `attachment; filename="${encodeURIComponent(filename)}"`)
        .header("x-content-type-options", "nosniff")
        .send(Buffer.from(bytes));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/documents/:id", async (request, reply) => {
    try {
      await requirePermission("documents.document.delete")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      reply.send(await deleteDocument(contexto(request), id, body?.reason ?? ""));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
