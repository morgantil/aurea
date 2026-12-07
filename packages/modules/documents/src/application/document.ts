/**
 * Casos de uso de archivos.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertCanAdd } from "@aurea/module-billing";
import { assertPatientInCartera } from "@aurea/module-crm";
import { canServe, checkUpload, storageKey } from "../domain/document.ts";
import { getStorage, sha256Hex } from "./storage.ts";

export interface DocumentsContext {
  tenantId: TenantId;
  userId?: UserId;
}

const MAX_BASE64 = Math.ceil((25 * 1024 * 1024 * 4) / 3) + 1024;

/**
 * Valida, sube al almacenamiento y registra el intento. Compartido entre `uploadDocument` y
 * `createDocumentVersion`: versionar pasa por los mismos controles que subir por primera vez.
 */
async function prepareUpload(
  context: DocumentsContext,
  input: {
    ownerType: string;
    ownerId: string;
    filename: string;
    contentType: string;
    content: string;
  },
): Promise<{
  documentId: string;
  key: string;
  hash: string;
  bytes: Uint8Array;
  normalizedName: string;
}> {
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

  await withTenantTx(context, (tx) =>
    tx.query(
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
    ),
  );

  return { documentId, key, hash, bytes, normalizedName: chequeo.normalizedName };
}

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
  restrictToOwner?: string,
): Promise<{ documentId: string; sha256: string; sizeBytes: number }> {
  if (input.ownerType === "patient") {
    await assertPatientInCartera(context, input.ownerId, restrictToOwner);
  }
  const subida = await prepareUpload(context, input);

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO documents.document
         (tenant_id, id, owner_type, owner_id, branch_id, filename, content_type, size_bytes, sha256, storage_key,
          doc_type, professional_id, treatment_id, root_document_id, version_number, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$2,1,$14)`,
      [
        context.tenantId,
        subida.documentId,
        input.ownerType,
        input.ownerId,
        input.branchId ?? null,
        subida.normalizedName,
        input.contentType,
        subida.bytes.byteLength,
        subida.hash,
        subida.key,
        input.docType ?? null,
        input.professionalId ?? null,
        input.treatmentId ?? null,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "documents.document.uploaded",
        tenantId: context.tenantId,
        payload: {
          documentId: subida.documentId,
          ownerType: input.ownerType,
          ownerId: input.ownerId,
          contentType: input.contentType,
          sizeBytes: subida.bytes.byteLength,
        },
      }),
    );

    return {
      documentId: subida.documentId,
      sha256: subida.hash,
      sizeBytes: subida.bytes.byteLength,
    };
  });
}

/**
 * Sube una versión nueva sobre un documento existente (DOC-05): la original nunca se toca, la
 * versión nueva es su propia fila, hereda dueño/tipo/profesional/tratamiento del original.
 */
export async function createDocumentVersion(
  context: DocumentsContext,
  documentId: string,
  input: { filename: string; contentType: string; content: string },
): Promise<{ documentId: string; versionNumber: number }> {
  const original = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT owner_type, owner_id, branch_id, doc_type, professional_id, treatment_id,
              root_document_id, version_number
         FROM documents.document WHERE id = $1`,
      [documentId],
    );
    if (!rows[0]) throw new DomainError("NOT_FOUND", "el archivo no existe", { documentId });
    return rows[0];
  });

  const subida = await prepareUpload(context, {
    ownerType: original.owner_type,
    ownerId: original.owner_id,
    filename: input.filename,
    contentType: input.contentType,
    content: input.content,
  });

  const { rows: siguiente } = await withTenantTx(context, (tx) =>
    tx.query(
      `SELECT coalesce(max(version_number), 0) + 1 AS n
         FROM documents.document WHERE root_document_id = $1`,
      [original.root_document_id],
    ),
  );
  const versionNumber = Number(siguiente[0].n);

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO documents.document
         (tenant_id, id, owner_type, owner_id, branch_id, filename, content_type, size_bytes, sha256, storage_key,
          doc_type, professional_id, treatment_id, root_document_id, supersedes_id, version_number, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        context.tenantId,
        subida.documentId,
        original.owner_type,
        original.owner_id,
        original.branch_id,
        subida.normalizedName,
        input.contentType,
        subida.bytes.byteLength,
        subida.hash,
        subida.key,
        original.doc_type,
        original.professional_id,
        original.treatment_id,
        original.root_document_id,
        documentId,
        versionNumber,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "documents.document.versioned",
        tenantId: context.tenantId,
        payload: { documentId: subida.documentId, supersedes: documentId, versionNumber },
      }),
    );

    return { documentId: subida.documentId, versionNumber };
  });
}

/** Todas las versiones de un documento (DOC-05), en orden, sin importar desde cuál se pida. */
export async function listDocumentVersions(context: DocumentsContext, documentId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows: raiz } = await tx.query(
      "SELECT root_document_id FROM documents.document WHERE id = $1",
      [documentId],
    );
    if (!raiz[0]) throw new DomainError("NOT_FOUND", "el archivo no existe", { documentId });

    const { rows } = await tx.query(
      `SELECT id, version_number, filename, created_at, created_by
         FROM documents.document
        WHERE root_document_id = $1 AND status = 'stored'
        ORDER BY version_number ASC`,
      [raiz[0].root_document_id],
    );
    return rows;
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
  restrictToOwner?: string,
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
    if (fila.owner_type === "patient") {
      await assertPatientInCartera(context, fila.owner_id, restrictToOwner);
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
  restrictToOwner?: string,
) {
  if (input.ownerType === "patient") {
    await assertPatientInCartera(context, input.ownerId, restrictToOwner);
  }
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
 *
 * Cada foto aparece una sola vez, con el contenido de su versión más reciente (`HU-048`): sin
 * este filtro, anotar una foto (`createDocumentVersion`) la duplicaría en la grilla, porque cada
 * versión es su propia fila. El orden cronológico usa la fecha de la versión original (la raíz),
 * no la de la última anotación, para que anotar no la haga "saltar" en la línea de tiempo.
 */
export async function photoGallery(context: DocumentsContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT d.id, d.filename, d.doc_type, d.root_document_id, d.version_number,
              d.shared_with_patient,
              raiz.created_at AS created_at,
              pr.full_name AS professional_name,
              s.name AS treatment_name
         FROM documents.document d
         JOIN documents.document raiz ON raiz.tenant_id = d.tenant_id AND raiz.id = d.root_document_id
         LEFT JOIN scheduling.professional pr ON pr.tenant_id = d.tenant_id AND pr.id = d.professional_id
         LEFT JOIN catalog.service s ON s.tenant_id = d.tenant_id AND s.id = d.treatment_id
        WHERE d.owner_type = 'patient' AND d.owner_id = $1 AND d.status = 'stored'
          AND d.doc_type LIKE 'foto_%'
          AND d.version_number = (
            SELECT max(d2.version_number) FROM documents.document d2
             WHERE d2.root_document_id = d.root_document_id AND d2.status = 'stored'
          )
        ORDER BY raiz.created_at ASC`,
      [patientId],
    );
    return rows;
  });
}

/** Marca o quita una foto de "compartida con el paciente" (POR-07): decisión explícita del negocio. */
export async function setPhotoSharing(
  context: DocumentsContext,
  documentId: string,
  shared: boolean,
): Promise<{ documentId: string; sharedWithPatient: boolean }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE documents.document
          SET shared_with_patient = $2, updated_at = now(), version = version + 1
        WHERE id = $1 AND status = 'stored'`,
      [documentId, shared],
    );
    if (!rowCount) {
      throw new DomainError("NOT_FOUND", "el documento no existe", { documentId });
    }
    return { documentId, sharedWithPatient: shared };
  });
}

/** Fotos que el negocio decidió compartir con el paciente (POR-07): lo que ve desde el portal. */
export async function sharedPhotoGallery(context: DocumentsContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT d.id, d.doc_type, raiz.created_at AS created_at
         FROM documents.document d
         JOIN documents.document raiz ON raiz.tenant_id = d.tenant_id AND raiz.id = d.root_document_id
        WHERE d.owner_type = 'patient' AND d.owner_id = $1 AND d.status = 'stored'
          AND d.doc_type LIKE 'foto_%' AND d.shared_with_patient
          AND d.version_number = (
            SELECT max(d2.version_number) FROM documents.document d2
             WHERE d2.root_document_id = d.root_document_id AND d2.status = 'stored'
          )
        ORDER BY raiz.created_at ASC`,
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
  restrictToOwner?: string,
): Promise<{ documentId: string; status: "deleted" }> {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "eliminar un archivo necesita un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT storage_key, status, owner_type, owner_id FROM documents.document WHERE id = $1",
      [documentId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el archivo no existe", { documentId });
    if (fila.owner_type === "patient") {
      await assertPatientInCartera(context, fila.owner_id, restrictToOwner);
    }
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

/**
 * Documentos cargados directo a un paciente, aún guardados, para el barrido de retención: el
 * módulo de `retention` decide elegibilidad (plazo, bloqueo legal, turno próximo) y, si corresponde
 * purgar, llama a `deleteDocument` — el borrado lógico de siempre, no uno nuevo para este caso.
 */
export async function patientOwnedDocuments(
  context: DocumentsContext,
): Promise<{ id: string; patientId: string; lastActivity: string }[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, owner_id AS patient_id, created_at::date::text AS last_activity
         FROM documents.document
        WHERE owner_type = 'patient' AND status = 'stored'`,
    );
    return rows.map((row: { id: string; patient_id: string; last_activity: string }) => ({
      id: row.id,
      patientId: row.patient_id,
      lastActivity: row.last_activity,
    }));
  });
}
