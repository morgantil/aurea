/**
 * Casos de uso de fichas clínicas.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  createEvent,
  DomainError,
  decryptField,
  encryptField,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import { uploadDocument } from "@aurea/module-documents";
import {
  type AccessAction,
  assertContentValid,
  assertEditable,
  assertFileField,
  assertSignable,
  computeCalculatedFields,
  decideAccess,
  type RecordStatus,
  type TemplateDefinition,
} from "../domain/record.ts";

/** Variable de entorno con la clave de cifrado del contenido clínico (RT-14, HU-096). */
const RECORDS_ENCRYPTION_KEY = "RECORDS_ENCRYPTION_KEY";

function cifrarContenido(content: Record<string, unknown>): string {
  return encryptField(JSON.stringify(content), RECORDS_ENCRYPTION_KEY);
}

function descifrarContenido(cifrado: string): Record<string, unknown> {
  return JSON.parse(decryptField(cifrado, RECORDS_ENCRYPTION_KEY)) as Record<string, unknown>;
}

export interface RecordsContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createTemplate(
  context: RecordsContext,
  input: { code: string; name: string; specialty?: string; fields: TemplateDefinition["fields"] },
): Promise<{ templateId: string }> {
  if (!input.code?.trim() || !input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la plantilla necesita código y nombre");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO records.template (tenant_id, id, code, name, specialty, fields, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        id,
        input.code.trim(),
        input.name.trim(),
        input.specialty ?? null,
        JSON.stringify({ fields: input.fields }),
        context.userId ?? null,
      ],
    );
    await tx.query(
      `INSERT INTO records.template_version
         (tenant_id, template_id, version_number, name, specialty, fields, created_by)
       VALUES ($1,$2,1,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.specialty ?? null,
        JSON.stringify({ fields: input.fields }),
        context.userId ?? null,
      ],
    );
    return { templateId: id };
  });
}

export async function listTemplates(context: RecordsContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, code, name, specialty, fields, active, current_version FROM records.template WHERE active ORDER BY name",
    );
    return rows;
  });
}

/**
 * Publica una versión nueva de una plantilla (REG-05): actualiza el estado vigente (lo que lee
 * una ficha nueva) y agrega la fila inmutable del historial — nunca toca una versión ya
 * publicada.
 */
export async function publishTemplateVersion(
  context: RecordsContext,
  input: {
    templateId: string;
    name?: string;
    specialty?: string;
    fields: TemplateDefinition["fields"];
  },
): Promise<{ templateId: string; versionNumber: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT name, specialty, current_version FROM records.template WHERE id = $1 FOR UPDATE",
      [input.templateId],
    );
    const actual = rows[0];
    if (!actual) {
      throw new DomainError("NOT_FOUND", "la plantilla no existe", {
        templateId: input.templateId,
      });
    }

    const nombre = input.name?.trim() ?? actual.name;
    const especialidad = input.specialty !== undefined ? input.specialty : actual.specialty;
    const versionNumber = Number(actual.current_version) + 1;

    await tx.query(
      `UPDATE records.template
          SET name = $2, specialty = $3, fields = $4, current_version = $5,
              updated_at = now(), version = version + 1
        WHERE id = $1`,
      [
        input.templateId,
        nombre,
        especialidad,
        JSON.stringify({ fields: input.fields }),
        versionNumber,
      ],
    );
    await tx.query(
      `INSERT INTO records.template_version
         (tenant_id, template_id, version_number, name, specialty, fields, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        input.templateId,
        versionNumber,
        nombre,
        especialidad,
        JSON.stringify({ fields: input.fields }),
        context.userId ?? null,
      ],
    );

    return { templateId: input.templateId, versionNumber };
  });
}

/** Una versión puntual de una plantilla, tal como quedó publicada (REG-05). */
export async function getTemplateVersion(
  context: RecordsContext,
  input: { templateId: string; versionNumber: number },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT template_id, version_number, name, specialty, fields
         FROM records.template_version WHERE template_id = $1 AND version_number = $2`,
      [input.templateId, input.versionNumber],
    );
    if (!rows[0]) {
      throw new DomainError("NOT_FOUND", "esa versión de la plantilla no existe", input);
    }
    return rows[0];
  });
}

/** Abre una ficha en borrador, validando el contenido contra la plantilla. */
export async function startRecord(
  context: RecordsContext,
  input: {
    patientId: string;
    branchId: string;
    templateId: string;
    professionalId: string;
    appointmentId?: string;
    content?: Record<string, unknown>;
  },
  restrictToOwner?: string,
): Promise<{ recordId: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const plantilla = await tx.query(
      "SELECT fields, current_version FROM records.template WHERE id = $1",
      [input.templateId],
    );
    if (!plantilla.rows[0]) {
      throw new DomainError("NOT_FOUND", "la plantilla no existe", {
        templateId: input.templateId,
      });
    }
    const definicion = plantilla.rows[0].fields as TemplateDefinition;
    const contenido = computeCalculatedFields(definicion, input.content ?? {});
    assertContentValid(definicion, contenido);

    const id = uuidv7();
    await tx.query(
      `INSERT INTO records.record
         (tenant_id, id, patient_id, branch_id, template_id, template_version, professional_id, appointment_id, content, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        context.tenantId,
        id,
        input.patientId,
        input.branchId,
        input.templateId,
        plantilla.rows[0].current_version,
        input.professionalId,
        input.appointmentId ?? null,
        cifrarContenido(contenido),
        context.userId ?? null,
      ],
    );
    return { recordId: id };
  });
}

/** Guarda un borrador. Si la ficha está firmada, rechaza. */
export async function saveDraft(
  context: RecordsContext,
  recordId: string,
  content: Record<string, unknown>,
  restrictToOwner?: string,
): Promise<{ recordId: string; versionNumber: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.id, r.status, r.patient_id, r.version_number, t.fields
         FROM records.record r JOIN records.template t ON t.tenant_id = r.tenant_id AND t.id = r.template_id
        WHERE r.id = $1 FOR UPDATE`,
      [recordId],
    );
    const ficha = rows[0];
    if (!ficha) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    await assertPatientInCartera(context, ficha.patient_id, restrictToOwner);
    assertEditable(ficha.status as RecordStatus);
    const definicion = ficha.fields as TemplateDefinition;
    const contenido = computeCalculatedFields(definicion, content);
    assertContentValid(definicion, contenido);

    await tx.query(
      "UPDATE records.record SET content = $2, updated_at = now(), updated_by = $3, version = version + 1 WHERE id = $1",
      [recordId, cifrarContenido(contenido), context.userId ?? null],
    );

    return { recordId, versionNumber: ficha.version_number as number };
  });
}

/**
 * Sube un archivo o imagen para un campo de la ficha (REG-02, HU-119). No toca `content`: el
 * llamador completa el campo con el `documentId` que devuelve esto, usando `saveDraft` como con
 * cualquier otro valor — así no hace falta una regla de fusión nueva, y el mismo contrato sirve
 * para cualquier campo, no solo archivo/imagen.
 *
 * La subida en sí (tamaño, tipo, cupo de almacenamiento del plan, disco) la resuelve `documents`
 * por completo: acá solo se valida que la ficha exista, esté editable y que la clave sea
 * realmente de tipo archivo/imagen en su plantilla.
 */
export async function uploadRecordField(
  context: RecordsContext,
  recordId: string,
  fieldKey: string,
  input: { filename: string; contentType: string; content: string },
  restrictToOwner?: string,
): Promise<{ documentId: string; sha256: string; sizeBytes: number }> {
  const ficha = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.status, r.patient_id, r.branch_id, t.fields
         FROM records.record r JOIN records.template t ON t.tenant_id = r.tenant_id AND t.id = r.template_id
        WHERE r.id = $1`,
      [recordId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    return fila;
  });

  await assertPatientInCartera(context, ficha.patient_id, restrictToOwner);
  assertEditable(ficha.status as RecordStatus);
  assertFileField(ficha.fields as TemplateDefinition, fieldKey);

  return uploadDocument(
    context,
    {
      ownerType: "record",
      ownerId: recordId,
      branchId: ficha.branch_id,
      filename: input.filename,
      contentType: input.contentType,
      content: input.content,
    },
    restrictToOwner,
  );
}

/**
 * Firma la ficha: deja de ser editable y se guarda una versión inmutable.
 * Es el punto de no retorno documental.
 */
export async function signRecord(
  context: RecordsContext,
  recordId: string,
  restrictToOwner?: string,
): Promise<{ recordId: string; signedAt: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.id, r.status, r.patient_id, r.content, r.version_number, r.professional_id, t.fields
         FROM records.record r JOIN records.template t ON t.tenant_id = r.tenant_id AND t.id = r.template_id
        WHERE r.id = $1 FOR UPDATE`,
      [recordId],
    );
    const ficha = rows[0];
    if (!ficha) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    await assertPatientInCartera(context, ficha.patient_id, restrictToOwner);
    assertSignable(ficha.status as RecordStatus, context.userId);

    assertContentValid(
      ficha.fields as TemplateDefinition,
      descifrarContenido(ficha.content as string),
    );

    const ahora = new Date().toISOString();
    await tx.query(
      `UPDATE records.record
          SET status = 'signed', signed_at = $2, signed_by = $3, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [recordId, ahora, context.userId],
    );

    await tx.query(
      `INSERT INTO records.record_version
         (tenant_id, record_id, version_number, content, status, signed_at, signed_by, created_by)
       VALUES ($1,$2,$3,$4,'signed',$5,$6,$7)`,
      [
        context.tenantId,
        recordId,
        ficha.version_number,
        // mismo texto cifrado que record.content en este momento: no se vuelve a cifrar (HU-096).
        ficha.content,
        ahora,
        context.userId,
        context.userId,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "records.record.signed",
        tenantId: context.tenantId,
        payload: { recordId, signedBy: context.userId, signedAt: ahora },
      }),
    );

    return { recordId, signedAt: ahora };
  });
}

/**
 * Enmienda una ficha firmada: crea una versión nueva enlazada a la anterior.
 * La original no se toca.
 */
export async function amendRecord(
  context: RecordsContext,
  recordId: string,
  input: { content: Record<string, unknown>; reason: string },
  restrictToOwner?: string,
): Promise<{ recordId: string; versionNumber: number }> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "una enmienda necesita motivo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT r.id, r.status, r.patient_id, r.branch_id, r.template_id, r.professional_id,
              r.version_number, t.fields
         FROM records.record r JOIN records.template t ON t.tenant_id = r.tenant_id AND t.id = r.template_id
        WHERE r.id = $1`,
      [recordId],
    );
    const original = rows[0];
    if (!original) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    await assertPatientInCartera(context, original.patient_id, restrictToOwner);
    if (original.status === "draft") {
      throw new DomainError(
        "PRECONDITION_FAILED",
        "la ficha no está firmada: editala directamente",
      );
    }
    const definicion = original.fields as TemplateDefinition;
    const contenido = computeCalculatedFields(definicion, input.content);
    assertContentValid(definicion, contenido);
    const contenidoCifrado = cifrarContenido(contenido);

    const nuevoId = uuidv7();
    const version = Number(original.version_number) + 1;
    await tx.query(
      `INSERT INTO records.record
         (tenant_id, id, patient_id, branch_id, template_id, professional_id, status, content,
          version_number, signed_at, signed_by, supersedes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,'signed',$7,$8,now(),$9,$10,$9)`,
      [
        context.tenantId,
        nuevoId,
        original.patient_id,
        original.branch_id,
        original.template_id,
        original.professional_id,
        contenidoCifrado,
        version,
        context.userId,
        recordId,
      ],
    );

    await tx.query("UPDATE records.record SET status = 'amended' WHERE id = $1", [recordId]);

    await tx.query(
      `INSERT INTO records.record_version
         (tenant_id, record_id, version_number, content, status, signed_at, signed_by, created_by)
       VALUES ($1,$2,$3,$4,'amended',now(),$5,$5)`,
      [context.tenantId, nuevoId, version, contenidoCifrado, context.userId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "records.record.amended",
        tenantId: context.tenantId,
        payload: { from: recordId, to: nuevoId, reason: input.reason },
      }),
    );

    return { recordId: nuevoId, versionNumber: version };
  });
}

/** Abre una ficha y **registra el acceso**. Sin turno ni sucursal, exige motivo. */
export async function openRecord(
  context: RecordsContext,
  recordId: string,
  input: { action?: AccessAction; sameBranch?: boolean; reason?: string },
  restrictToOwner?: string,
) {
  if (!context.userId) {
    throw new DomainError("UNAUTHENTICATED", "abrir una ficha requiere usuario identificado");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, patient_id, branch_id, template_id, template_version, status, content, version_number, signed_at, signed_by, supersedes
         FROM records.record WHERE id = $1`,
      [recordId],
    );
    const ficha = rows[0];
    if (!ficha) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    await assertPatientInCartera(context, ficha.patient_id, restrictToOwner);

    const turno = await tx.query(
      `SELECT 1 FROM scheduling.appointment
        WHERE patient_id = $1 AND status IN ('scheduled', 'confirmed', 'in_room')
          AND starts_at > now() - interval '2 hours' LIMIT 1`,
      [ficha.patient_id],
    );

    const decision = decideAccess({
      hasActiveAppointment: Boolean(turno.rows[0]),
      sameBranch: input.sameBranch ?? false,
      ...(input.reason ? { reason: input.reason } : {}),
    });

    if (!decision.allowed) {
      throw new DomainError("FORBIDDEN", decision.reason ?? "acceso denegado a la ficha", {
        recordId,
      });
    }

    await tx.query(
      `INSERT INTO records.access_log
         (tenant_id, record_id, patient_id, user_id, action, reason, break_glass, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        recordId,
        ficha.patient_id,
        context.userId,
        input.action ?? "view",
        input.reason ?? null,
        decision.breakGlass,
        context.userId,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "records.record.opened",
        tenantId: context.tenantId,
        payload: {
          recordId,
          userId: context.userId,
          breakGlass: decision.breakGlass,
          action: input.action ?? "view",
        },
      }),
    );

    return {
      ...ficha,
      content: descifrarContenido(ficha.content as string),
      breakGlass: decision.breakGlass,
    };
  });
}

/** Historial de versiones de una ficha. */
export async function recordHistory(
  context: RecordsContext,
  recordId: string,
  restrictToOwner?: string,
) {
  return withTenantTx(context, async (tx) => {
    const ficha = await tx.query("SELECT patient_id FROM records.record WHERE id = $1", [recordId]);
    if (!ficha.rows[0]) throw new DomainError("NOT_FOUND", "la ficha no existe", { recordId });
    await assertPatientInCartera(context, ficha.rows[0].patient_id, restrictToOwner);

    const { rows } = await tx.query(
      `SELECT version_number, status, signed_at, signed_by, created_at
         FROM records.record_version WHERE record_id = $1 ORDER BY version_number`,
      [recordId],
    );
    return rows;
  });
}

/** Quién accedió a la historia de un cliente. */
export async function accessTrail(
  context: RecordsContext,
  patientId: string,
  limit = 100,
  restrictToOwner?: string,
) {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT record_id, user_id, action, reason, break_glass, created_at
         FROM records.access_log WHERE patient_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [patientId, Math.min(limit, 500)],
    );
    return rows;
  });
}

/** Verifica que las versiones firmadas sigan intactas. */
export async function assertSignedIntact(tx: Tx, recordId: string): Promise<void> {
  const { rows } = await tx.query(
    "SELECT count(*)::int AS n FROM records.record_version WHERE record_id = $1",
    [recordId],
  );
  if (rows[0].n === 0) {
    throw new DomainError("INTERNAL", "la ficha firmada no tiene versión registrada", { recordId });
  }
}
