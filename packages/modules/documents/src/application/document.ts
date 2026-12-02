/**
 * Casos de uso de archivos.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertCanAdd } from "@aurea/module-billing";
import { canServe, checkUpload, storageKey } from "../domain/document.ts";
import { getStorage, sha256Hex } from "./storage.ts";

export interface DocumentsContext {
  tenantId: TenantId;
  userId?: UserId;
}

const MAX_BASE64 = Math.ceil((25 * 1024 * 1024 * 4) / 3) + 1024;

export async function uploadDocument(
  context: DocumentsContext,
  input: {
    ownerType: "patient" | "record" | "appointment" | "sale" | "supplier" | "tenant";
    ownerId: string;
    branchId?: string;
    filename: string;
    contentType: string;
    content: string;
    docType?: string;
    professionalId?: string;
    treatmentId?: string;
  },
): Promise<{ documentId: string; sha256: string; sizeBytes: number }> {
  if (input.content.length > MAX_BASE64) {
    throw new DomainError("VALIDATION_FAILED", "el archivo supera el tamaño máximo");
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(Buffer.from(input.content, "base64"));
  } catch {
    throw new DomainError("VALIDATION_FAILED", "el contenido no es base64 válido");
  }

  const chequeo = checkUpload({
    filename: input.filename,
    contentType: input.contentType,
    sizeBytes: bytes.byteLength,
  });

  if (!chequeo.ok || !chequeo.normalizedName || !chequeo.extension) {
    // la subida rechazada también queda registrada: sirve para detectar intentos
    await registrarIntento(context, {
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: bytes.byteLength,
      accepted: false,
      reason: chequeo.reason ?? "rechazado",
    });
    throw new DomainError("VALIDATION_FAILED", chequeo.reason ?? "archivo no aceptado");
  }

  await assertCanAdd(context, "storage_mb", Math.ceil(bytes.byteLength / (1024 * 1024)));

  const documentId = uuidv7();
  const key = storageKey({
    tenantId: context.tenantId,
    ownerType: input.ownerType,
    ownerId: input.ownerId,
    documentId,
    extension: chequeo.extension,
  });
  const hash = sha256Hex(bytes);

  await getStorage().put(key, bytes, input.contentType);

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO documents.document
         (tenant_id, id, owner_type, owner_id, branch_id, filename, content_type, size_bytes, sha256, storage_key,
          doc_type, professional_id, treatment_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        context.tenantId,
        documentId,
        input.ownerType,
        input.ownerId,
        input.branchId ?? null,
        chequeo.normalizedName,
        input.contentType,
        bytes.byteLength,
        hash,
        key,
        input.docType ?? null,
        input.professionalId ?? null,
        input.treatmentId ?? null,
        context.userId ?? null,
      ],
    );

    await tx.query(
      `INSERT INTO documents.upload_log
         (tenant_id, document_id, filename, content_type, size_bytes, accepted, created_by)
       VALUES ($1,$2,$3,$4,$5,true,$6)`,
      [
        context.tenantId,
        documentId,
        chequeo.normalizedName,
        input.contentType,
        bytes.byteLength,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "documents.document.uploaded",
        tenantId: context.tenantId,
        payload: {
          documentId,
          ownerType: input.ownerType,
          ownerId: input.ownerId,
          contentType: input.contentType,
          sizeBytes: bytes.byteLength,
        },
      }),
    );

    return { documentId, sha256: hash, sizeBytes: bytes.byteLength };
  });
}

async function registrarIntento(
  context: DocumentsContext,
  input: {
    filename: string;
    contentType: string;
    sizeBytes: number;
    accepted: boolean;
    reason: string;
  },
): Promise<void> {
  try {
    await withTenantTx(context, async (tx) => {
      await tx.query(
        `INSERT INTO documents.upload_log
           (tenant_id, filename, content_type, size_bytes, accepted, reason, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          context.tenantId,
          input.filename.slice(0, 200),
          input.contentType.slice(0, 200),
          input.sizeBytes,
          input.accepted,
          input.reason,
          context.userId ?? null,
        ],
      );
    });
  } catch {
    // si ni siquiera se puede registrar el rechazo, no se rompe la respuesta al usuario
  }
}

/** Metadatos del archivo con un enlace firmado para descargarlo. */
export async function getDocument(
  context: DocumentsContext,
  documentId: string,
  options: { expiresSeconds?: number } = {},
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, owner_type, owner_id, branch_id, filename, content_type, size_bytes, sha256, storage_key, status, created_at
         FROM documents.document WHERE id = $1`,
      [documentId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el archivo no existe", { documentId });
    if (!canServe(fila.status)) {
      throw new DomainError("NOT_FOUND", "el archivo no está disponible", { status: fila.status });
    }

    const url = await getStorage().signedUrl(fila.storage_key, options.expiresSeconds ?? 300);
    return {
      ...fila,
      sizeBytes: String(fila.size_bytes),
      url,
    };
  });
}

/** Lista los archivos de un dueño (por ejemplo, todos los de una ficha), opcionalmente por tipo (DOC-02). */
export async function listDocuments(
  context: DocumentsContext,
  input: { ownerType: string; ownerId: string; docType?: string },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, filename, content_type, size_bytes, sha256, doc_type, created_at
         FROM documents.document
        WHERE owner_type = $1 AND owner_id = $2 AND status = 'stored'
          AND ($3::text IS NULL OR doc_type = $3)
        ORDER BY created_at DESC`,
      [input.ownerType, input.ownerId, input.docType ?? null],
    );
    return rows.map((row: { size_bytes: string }) => ({
      ...row,
      sizeBytes: String(row.size_bytes),
    }));
  });
}

/**
 * Galería de fotos de un paciente (DOC-03): solo documentos de tipo "foto_*", ordenados
 * cronológicamente, con el nombre del profesional y del tratamiento resueltos para mostrar.
 */
export async function photoGallery(context: DocumentsContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT d.id, d.filename, d.doc_type, d.created_at,
              pr.full_name AS professional_name,
              s.name AS treatment_name
         FROM documents.document d
         LEFT JOIN scheduling.professional pr ON pr.tenant_id = d.tenant_id AND pr.id = d.professional_id
         LEFT JOIN catalog.service s ON s.tenant_id = d.tenant_id AND s.id = d.treatment_id
        WHERE d.owner_type = 'patient' AND d.owner_id = $1 AND d.status = 'stored'
          AND d.doc_type LIKE 'foto_%'
        ORDER BY d.created_at ASC`,
      [patientId],
    );
    return rows;
  });
}

/** Descarga el contenido. Solo con firma válida. */
/**
 * Sirve un archivo por su enlace firmado (DOC-06): sin sesión, la firma es la única credencial.
 * El `tenantId` viaja adentro de la propia clave (`storageKey`), así que no hace falta `x-tenant-id`
 * — es justamente el punto de un enlace que se abre en una pestaña nueva, sin cabeceras de sesión.
 */
export async function readDocumentByKey(
  key: string,
  exp: number,
  sig: string,
): Promise<{ bytes: Uint8Array; filename: string; contentType: string }> {
  if (!getStorage().verify(key, exp, sig)) {
    throw new DomainError("UNAUTHENTICATED", "el enlace venció o no es válido");
  }
  const tenantId = key.split("/")[0];
  if (!tenantId) throw new DomainError("UNAUTHENTICATED", "el enlace venció o no es válido");

  return withTenantTx({ tenantId: tenantId as TenantId }, async (tx) => {
    const { rows } = await tx.query(
      "SELECT filename, content_type, status FROM documents.document WHERE storage_key = $1",
      [key],
    );
    const fila = rows[0];
    if (!fila || !canServe(fila.status)) {
      throw new DomainError("NOT_FOUND", "el archivo no está disponible");
    }

    const bytes = await getStorage().get(key);
    return { bytes, filename: fila.filename, contentType: fila.content_type };
  });
}

/**
 * Borra un archivo: marca la fila y elimina el binario.
 * La fila se conserva para poder auditar qué existió.
 */
export async function deleteDocument(
  context: DocumentsContext,
  documentId: string,
  reason: string,
): Promise<{ documentId: string; status: "deleted" }> {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "eliminar un archivo necesita un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT storage_key, status FROM documents.document WHERE id = $1",
      [documentId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el archivo no existe", { documentId });
    if (fila.status === "deleted") return { documentId, status: "deleted" as const };

    await tx.query(
      `UPDATE documents.document
          SET status = 'deleted', deleted_at = now(), deleted_reason = $2, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [documentId, reason],
    );

    await getStorage().remove(fila.storage_key);

    await publishEvent(
      tx,
      createEvent({
        type: "documents.document.deleted",
        tenantId: context.tenantId,
        payload: { documentId, reason },
      }),
    );

    return { documentId, status: "deleted" as const };
  });
}
