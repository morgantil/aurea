/**
 * Casos de uso de clientes.
 *
 * El alta **no bloquea por duplicados**: devuelve las coincidencias y deja que la persona decida.
 * Un sistema que impide registrar dos "Juan Pérez" es un sistema que la recepcionista esquiva.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  createEvent,
  DomainError,
  decodeCursor,
  encodeCursor,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import { assertCanAdd } from "@aurea/module-billing";
import {
  assertMergeable,
  assertPatientContactUpdate,
  assertPatientInput,
  type ConsentKind,
  canBook,
  canContact,
  findDuplicates,
  normalizeDocument,
  normalizeEmail,
  normalizePhone,
  type PatientContactUpdate,
  type PatientInput,
  type PatientStatus,
} from "../domain/patient.ts";

export interface CrmContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface CreatePatientResult {
  patientId: string;
  duplicates: { id: string; motivo: string; confianza: string }[];
}

export async function createPatient(
  context: CrmContext,
  input: PatientInput,
): Promise<CreatePatientResult> {
  assertPatientInput(input);
  await assertCanAdd(context, "patients");

  const documento = normalizeDocument(input.document);
  const telefono = normalizePhone(input.phone);
  const correo = normalizeEmail(input.email);

  return withTenantTx(context, async (tx) => {
    // candidatos para detectar duplicados: se acota por documento, teléfono o nombre
    const { rows: candidatos } = await tx.query(
      `SELECT id, full_name, document, phone, email
         FROM crm.patient
        WHERE ($1::text IS NOT NULL AND document = $1)
           OR ($2::text IS NOT NULL AND phone = $2)
           OR ($3::text IS NOT NULL AND lower(full_name) LIKE '%' || lower($3) || '%')
        LIMIT 20`,
      [documento ?? null, telefono ?? null, input.fullName.split(" ")[0] ?? null],
    );

    const duplicates = findDuplicates(
      {
        fullName: input.fullName,
        ...(documento ? { document: documento } : {}),
        ...(telefono ? { phone: telefono } : {}),
        ...(correo ? { email: correo } : {}),
      },
      candidatos.map(
        (row: {
          id: string;
          full_name: string;
          document: string | null;
          phone: string | null;
          email: string | null;
        }) => ({
          id: row.id,
          fullName: row.full_name,
          document: row.document,
          phone: row.phone,
          email: row.email,
        }),
      ),
    );

    // el documento es único: si ya existe, es un conflicto real, no una advertencia
    if (documento) {
      const existente = candidatos.find(
        (row: { document: string | null }) => row.document === documento,
      );
      if (existente) {
        throw new DomainError("CONFLICT", "ya existe un cliente con ese documento", {
          patientId: existente.id,
        });
      }
    }

    const patientId = uuidv7();
    await tx.query(
      `INSERT INTO crm.patient
         (tenant_id, id, full_name, document_type, document, birth_date, email, phone, status, origin, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        context.tenantId,
        patientId,
        input.fullName.trim(),
        input.documentType ?? "dni",
        documento ?? null,
        input.birthDate ?? null,
        correo ?? null,
        telefono ?? null,
        input.status ?? "active",
        null,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "crm.patient.created",
        tenantId: context.tenantId,
        payload: { patientId, fullName: input.fullName, duplicates: duplicates.length },
      }),
    );

    return { patientId, duplicates };
  });
}

export interface SearchInput {
  query?: string;
  status?: PatientStatus;
  limit?: number;
  /** Alcance "cartera" (CLI-08, HU-087): solo clientes cuyo responsable es este usuario. */
  restrictToOwner?: string;
  /** Página siguiente (RT-10): el cursor que devolvió la página anterior, nunca un `offset`. */
  cursor?: string;
}

interface PatientCursor {
  [key: string]: string;
  n: string; // full_name de la última fila de la página anterior
  i: string; // id, desempate de `n` repetido
}

/**
 * Búsqueda por nombre, documento o teléfono (RT-10). Paginada por cursor, no por `offset`: con
 * 50.000 clientes, pedir la página 500 por `offset` igual recorre las primeras 499 páginas antes
 * de descartarlas — el cursor retoma directo desde `(full_name, id)` con el índice de `ORDER BY`.
 */
export async function searchPatients(
  context: CrmContext,
  input: SearchInput = {},
): Promise<{ patients: unknown[]; nextCursor: string | null }> {
  const limite = Math.min(Math.max(input.limit ?? 20, 1), 100);
  const texto = input.query?.trim() ?? "";
  const desde = input.cursor ? decodeCursor<PatientCursor>(input.cursor) : null;

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, full_name, document, phone, email, status, created_at
         FROM crm.patient
        WHERE alias_of IS NULL
          AND ($1::text = '' OR full_name ILIKE '%' || $1 || '%' OR document LIKE '%' || $1 || '%' OR phone LIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR status = $2)
          AND ($4::uuid IS NULL OR owner_user_id = $4)
          AND ($5::text IS NULL OR (full_name, id) > ($5, $6::uuid))
        ORDER BY full_name, id
        LIMIT $3`,
      [
        texto,
        input.status ?? null,
        limite,
        input.restrictToOwner ?? null,
        desde?.n ?? null,
        desde?.i ?? null,
      ],
    );

    const ultima = rows.at(-1) as { full_name: string; id: string } | undefined;
    const nextCursor =
      rows.length === limite && ultima ? encodeCursor({ n: ultima.full_name, i: ultima.id }) : null;

    return { patients: rows, nextCursor };
  });
}

/**
 * Exige que el cliente sea del responsable indicado, o no exista ningún `restrictToOwner`
 * (alcance de tenant/sucursal). Pensada para que otros módulos (`sales`, `documents`, ...)
 * hagan cumplir su propio alcance `"cartera"` sin reimplementar el chequeo (HU-087/HU-093).
 */
export async function assertPatientInCartera(
  context: CrmContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<void> {
  if (!restrictToOwner) return;
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT owner_user_id FROM crm.patient WHERE id = $1", [
      patientId,
    ]);
    const fila = rows[0];
    if (!fila || fila.owner_user_id !== restrictToOwner) {
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    }
  });
}

/**
 * Identificación fiscal del cliente (COB-09, HU-120) — función mínima y dedicada, aparte de
 * `getPatient`, para no tocar una forma de respuesta ya usada en otros lados. `null` (sin
 * `tax_id` configurado) se factura igual, como consumidor final.
 */
export async function patientTaxId(context: CrmContext, patientId: string): Promise<string | null> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT tax_id FROM crm.patient WHERE id = $1", [patientId]);
    if (!rows[0]) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    return rows[0].tax_id ?? null;
  });
}

export async function getPatient(context: CrmContext, patientId: string, restrictToOwner?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, full_name, document_type, document, birth_date, email, phone, address, city,
              occupation, status, notes, created_at, version, owner_user_id, alias_of
         FROM crm.patient WHERE id = $1`,
      [patientId],
    );
    const paciente = rows[0];
    if (!paciente || (restrictToOwner && paciente.owner_user_id !== restrictToOwner)) {
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    }

    const { rows: etiquetas } = await tx.query(
      `SELECT t.id, t.name, t.color, t.clinical
         FROM crm.patient_tag pt JOIN crm.tag t ON t.tenant_id = pt.tenant_id AND t.id = pt.tag_id
        WHERE pt.patient_id = $1`,
      [patientId],
    );
    const { rows: consentimientos } = await tx.query(
      "SELECT kind, granted, source FROM crm.consent WHERE patient_id = $1",
      [patientId],
    );

    return { ...paciente, tags: etiquetas, consents: consentimientos };
  });
}

/**
 * Reasigna el responsable comercial de un cliente (CLI-08, HU-087).
 *
 * Con alcance de cartera, `restrictToOwner` exige que el cliente ya sea del que reasigna — no
 * delata que el cliente existe si es de otro responsable (mismo `NOT_FOUND` que `getPatient`).
 */
export async function assignOwner(
  context: CrmContext,
  patientId: string,
  ownerUserId: string,
  restrictToOwner?: string,
): Promise<{ patientId: string; ownerUserId: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT owner_user_id FROM crm.patient WHERE id = $1", [
      patientId,
    ]);
    const fila = rows[0];
    if (!fila || (restrictToOwner && fila.owner_user_id !== restrictToOwner)) {
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    }
    const anterior: string | null = fila.owner_user_id;

    await tx.query(
      "UPDATE crm.patient SET owner_user_id = $2, updated_at = now(), updated_by = $3, version = version + 1 WHERE id = $1",
      [patientId, ownerUserId, context.userId ?? null],
    );
    await record(tx, context, {
      action: "crm.patient.owner_changed",
      entityType: "crm.patient",
      entityId: patientId,
      detail: { before: anterior, after: ownerUserId },
    });
    return { patientId, ownerUserId };
  });
}

/** Reasignación masiva (CLI-08, HU-087): mismo criterio de alcance que la individual, por cada id. */
export async function assignOwnerBulk(
  context: CrmContext,
  patientIds: string[],
  ownerUserId: string,
  restrictToOwner?: string,
): Promise<{ updated: number }> {
  let updated = 0;
  for (const patientId of patientIds) {
    await assignOwner(context, patientId, ownerUserId, restrictToOwner);
    updated += 1;
  }
  return { updated };
}

/**
 * Anonimiza los datos personales de un cliente (CLI-17, HU-089): no borra la fila ni toca
 * ninguna otra tabla, conservando la historia económica. `document = NULL` (no un valor fijo)
 * para no chocar con `patient_document_unique` si se anonimiza más de un cliente.
 *
 * La bitácora registra que pasó, nunca los valores borrados — guardarlos ahí sería reconstruir
 * lo que se pidió eliminar.
 */
export async function anonymizePatient(
  context: CrmContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<{ patientId: string; anonymizedAt: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT owner_user_id FROM crm.patient WHERE id = $1", [
      patientId,
    ]);
    const fila = rows[0];
    if (!fila || (restrictToOwner && fila.owner_user_id !== restrictToOwner)) {
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    }

    const { rows: actualizado } = await tx.query(
      `UPDATE crm.patient
          SET full_name = 'Cliente anonimizado', document = NULL, tax_id = NULL,
              birth_date = NULL, gender = NULL, email = NULL, phone = NULL, phone_alt = NULL,
              address = NULL, city = NULL, occupation = NULL, notes = NULL,
              anonymized_at = now(), updated_at = now(), updated_by = $2, version = version + 1
        WHERE id = $1
        RETURNING anonymized_at`,
      [patientId, context.userId ?? null],
    );

    await record(tx, context, {
      action: "crm.patient.anonymized",
      entityType: "crm.patient",
      entityId: patientId,
      detail: { anonymizedAt: actualizado[0].anonymized_at },
    });
    return { patientId, anonymizedAt: actualizado[0].anonymized_at };
  });
}

/** Cambia el estado del cliente y deja el motivo en el evento. */
export async function changePatientStatus(
  context: CrmContext,
  patientId: string,
  status: PatientStatus,
  reason?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [patientId]);
    const actual = rows[0]?.status as PatientStatus | undefined;
    if (!actual) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
    if (actual === status) return { patientId, status };

    await tx.query(
      "UPDATE crm.patient SET status = $2, updated_at = now(), updated_by = $3, version = version + 1 WHERE id = $1",
      [patientId, status, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "crm.patient.status_changed",
        tenantId: context.tenantId,
        payload: { patientId, from: actual, to: status, reason: reason ?? null },
      }),
    );
    return { patientId, status };
  });
}

/** Registra o revoca un consentimiento. Sin fila no hay permiso. */
export async function setConsent(
  context: CrmContext,
  patientId: string,
  kind: ConsentKind,
  granted: boolean,
  source = "system",
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT granted FROM crm.consent WHERE tenant_id = $1 AND patient_id = $2 AND kind = $3",
      [context.tenantId, patientId, kind],
    );
    const anterior: boolean | null = rows[0] ? rows[0].granted : null;

    await tx.query(
      `INSERT INTO crm.consent (tenant_id, patient_id, kind, granted, source, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, patient_id, kind)
       DO UPDATE SET granted = EXCLUDED.granted, source = EXCLUDED.source, updated_at = now(),
                     version = crm.consent.version + 1`,
      [context.tenantId, patientId, kind, granted, source, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "crm.consent.changed",
        tenantId: context.tenantId,
        payload: { patientId, kind, granted },
      }),
    );
    await record(tx, context, {
      action: "crm.consent.changed",
      entityType: "crm.patient",
      entityId: patientId,
      detail: { kind, before: anterior, after: granted, source },
    });
    return { patientId, kind, granted };
  });
}

/** Responde si se puede contactar al cliente por un canal, con el motivo cuando no. */
export async function canContactPatient(
  context: CrmContext,
  patientId: string,
  kind: ConsentKind,
): Promise<{ allowed: boolean; reason?: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [patientId]);
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });

    const { rows: consentimientos } = await tx.query(
      "SELECT kind, granted FROM crm.consent WHERE patient_id = $1",
      [patientId],
    );
    const mapa: Record<string, boolean> = {};
    for (const c of consentimientos) mapa[c.kind] = c.granted;

    return canContact(fila.status as PatientStatus, mapa, kind);
  });
}

// ---------------------------------------------------------------- etiquetas

export async function createTag(
  context: CrmContext,
  input: { name: string; color?: string; clinical?: boolean },
) {
  if (!input.name?.trim())
    throw new DomainError("VALIDATION_FAILED", "la etiqueta necesita un nombre");
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO crm.tag (tenant_id, id, name, color, clinical, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.color ?? "#0f4c5c",
        input.clinical ?? false,
        context.userId ?? null,
      ],
    );
    return { tagId: id };
  });
}

export async function listTags(context: CrmContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT id, name, color, clinical FROM crm.tag ORDER BY name");
    return rows;
  });
}

export async function assignTag(context: CrmContext, patientId: string, tagId: string) {
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO crm.patient_tag (tenant_id, patient_id, tag_id, created_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, patient_id, tag_id) DO NOTHING`,
      [context.tenantId, patientId, tagId, context.userId ?? null],
    );
    return { patientId, tagId };
  });
}

/** ¿Se le puede agendar un turno? Un cliente fallecido o en legales no debería. */
export async function assertCanBook(tx: Tx, patientId: string): Promise<void> {
  const { rows } = await tx.query("SELECT status FROM crm.patient WHERE id = $1", [patientId]);
  const fila = rows[0];
  if (!fila) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });
  if (!canBook(fila.status as PatientStatus)) {
    throw new DomainError("PRECONDITION_FAILED", "el cliente no admite turnos nuevos", {
      patientId,
      status: fila.status,
    });
  }
}

/**
 * Edición de los datos de contacto.
 *
 * Un teléfono mal cargado obligaba a crear un paciente duplicado; esto lo evita. La versión sube
 * para que un cambio concurrente no pise al otro en silencio.
 */
export async function updatePatientContact(
  context: CrmContext,
  patientId: string,
  input: PatientContactUpdate,
) {
  assertPatientContactUpdate(input);
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE crm.patient
          SET full_name = COALESCE($2, full_name),
              email = CASE WHEN $3::text IS NULL THEN email ELSE NULLIF($3, '') END,
              phone = CASE WHEN $4::text IS NULL THEN phone ELSE NULLIF($4, '') END,
              address = CASE WHEN $5::text IS NULL THEN address ELSE NULLIF($5, '') END,
              updated_at = now(),
              version = version + 1
        WHERE id = $1
        RETURNING id, full_name, email, phone, address, version`,
      [
        patientId,
        input.fullName?.trim() ?? null,
        input.email === undefined ? null : input.email,
        input.phone === undefined ? null : input.phone,
        input.address === undefined ? null : input.address,
      ],
    );
    const actualizado = rows[0];
    if (!actualizado) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });

    await publishEvent(
      tx,
      createEvent({
        type: "crm.patient.updated",
        tenantId: context.tenantId as TenantId,
        payload: { patientId, version: String(actualizado.version) },
      }),
    );

    return actualizado;
  });
}

export interface TimelinePage {
  events: { kind: string; occurredAt: string; summary: string }[];
}

/**
 * Línea de tiempo unificada del cliente (CLI-09): turnos, ventas, pagos, comunicaciones,
 * documentos y accesos al portal, en una sola lista ordenada por fecha. La paginación ocurre en
 * la consulta SQL (LIMIT/OFFSET), no sobre una lista completa traída a memoria.
 */
export async function patientTimeline(
  context: CrmContext,
  patientId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<TimelinePage> {
  const limit = Math.min(options.limit ?? 20, 100);
  const offset = Math.max(options.offset ?? 0, 0);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH eventos AS (
         SELECT 'turno' AS kind, a.starts_at AS occurred_at,
                'Turno · ' || a.status AS summary
           FROM scheduling.appointment a
          WHERE a.patient_id = $1
         UNION ALL
         SELECT 'venta', s.converted_at,
                'Venta · ' || s.status || ' · ' || s.total_minor::text
           FROM sales.sale s
          WHERE s.patient_id = $1
         UNION ALL
         SELECT 'pago', p.created_at,
                'Pago · ' || p.method || ' · ' || p.amount_minor::text
           FROM finance.payment p
          WHERE p.patient_id = $1
         UNION ALL
         SELECT 'comunicacion', coalesce(m.sent_at, m.created_at),
                'Comunicación · ' || m.channel || coalesce(' · ' || m.subject, '')
           FROM comms.message m
          WHERE m.patient_id = $1
         UNION ALL
         SELECT 'documento', d.created_at,
                'Documento · ' || d.filename
           FROM documents.document d
          WHERE d.owner_type = 'patient' AND d.owner_id = $1
         UNION ALL
         SELECT 'acceso', pa.created_at,
                'Acceso al portal'
           FROM portal.activity pa
          WHERE pa.patient_id = $1 AND pa.action = 'login'
       )
       SELECT kind, occurred_at, summary
         FROM eventos
        ORDER BY occurred_at DESC
        LIMIT $2 OFFSET $3`,
      [patientId, limit, offset],
    );

    const events = rows.map((row: { kind: string; occurred_at: string; summary: string }) => ({
      kind: row.kind,
      occurredAt: new Date(row.occurred_at).toISOString(),
      summary: row.summary,
    }));

    return { events };
  });
}

/**
 * Tablas con una referencia movible a `crm.patient.id` (CLI-04).
 *
 * `unique` marca las que tienen una restricción `UNIQUE` que incluye `patient_id`: ahí, si el
 * principal ya tiene una fila equivalente (mismo `tag_id`/`kind`), la del secundario no se mueve
 * — se queda donde está, en vez de perderse o chocar contra la restricción. No se toca
 * `updated_at`/`version`: no todas estas tablas los tienen (p. ej. `scheduling.appointment_series`),
 * y esto es una corrección de datos, no una edición de negocio.
 */
const MOVABLE_REFERENCES: { table: string; unique?: string[] }[] = [
  { table: "scheduling.appointment" },
  { table: "scheduling.appointment_series" },
  { table: "scheduling.checkin" },
  { table: "scheduling.waitlist_entry" },
  { table: "sales.sale" },
  { table: "sales.quote" },
  { table: "records.record" },
  { table: "records.access_log" },
  { table: "crm.patient_tag", unique: ["tag_id"] },
  { table: "crm.consent", unique: ["kind"] },
];

export interface MergeResult {
  mergeId: string;
  primaryPatientId: string;
  secondaryPatientId: string;
  moved: Record<string, number>;
}

/**
 * Fusiona dos clientes (CLI-04): mueve lo movible del secundario al principal y deja al
 * secundario como alias (`alias_of`). No borra nada — lo que no se puede mover sin chocar contra
 * una restricción `UNIQUE` se queda en el secundario, que sigue existiendo y es consultable por su
 * propio id, así que ninguna referencia se pierde. Queda auditada (`record`) y puede deshacerse
 * por registro (`undoMergePatients`), porque `moved` guarda exactamente qué filas se tocaron.
 */
export async function mergePatients(
  context: CrmContext,
  primaryPatientId: string,
  secondaryPatientId: string,
): Promise<MergeResult> {
  return withTenantTx(context, async (tx) => {
    const { rows: pacientes } = await tx.query(
      "SELECT id, alias_of FROM crm.patient WHERE id = ANY($1) FOR UPDATE",
      [[primaryPatientId, secondaryPatientId]],
    );
    const principal = pacientes.find((row: { id: string }) => row.id === primaryPatientId);
    const secundario = pacientes.find((row: { id: string }) => row.id === secondaryPatientId);
    if (!principal) {
      throw new DomainError("NOT_FOUND", "el cliente principal no existe", {
        patientId: primaryPatientId,
      });
    }
    if (!secundario) {
      throw new DomainError("NOT_FOUND", "el cliente secundario no existe", {
        patientId: secondaryPatientId,
      });
    }
    assertMergeable({
      primaryId: primaryPatientId,
      secondaryId: secondaryPatientId,
      primaryAliasOf: principal.alias_of,
      secondaryAliasOf: secundario.alias_of,
    });

    const moved: Record<string, number> = {};
    const movedRows: { table: string; ids: string[] }[] = [];

    for (const referencia of MOVABLE_REFERENCES) {
      const guardaColision = referencia.unique
        ? `AND NOT EXISTS (
             SELECT 1 FROM ${referencia.table} t2
              WHERE t2.tenant_id = t1.tenant_id AND t2.patient_id = $2
                AND ${referencia.unique.map((columna) => `t2.${columna} = t1.${columna}`).join(" AND ")}
           )`
        : "";
      const { rows: movidas } = await tx.query(
        `UPDATE ${referencia.table} t1 SET patient_id = $2
           WHERE t1.tenant_id = $1 AND t1.patient_id = $3 ${guardaColision}
           RETURNING t1.id`,
        [context.tenantId, primaryPatientId, secondaryPatientId],
      );
      const ids = movidas.map((row: { id: string }) => row.id);
      moved[referencia.table] = ids.length;
      if (ids.length > 0) movedRows.push({ table: referencia.table, ids });
    }

    const { rows: documentos } = await tx.query(
      `UPDATE documents.document SET owner_id = $2
         WHERE tenant_id = $1 AND owner_type = 'patient' AND owner_id = $3
         RETURNING id`,
      [context.tenantId, primaryPatientId, secondaryPatientId],
    );
    const idsDocumentos = documentos.map((row: { id: string }) => row.id);
    moved["documents.document"] = idsDocumentos.length;
    if (idsDocumentos.length > 0) {
      movedRows.push({ table: "documents.document", ids: idsDocumentos });
    }

    await tx.query(
      "UPDATE crm.patient SET alias_of = $2, updated_at = now(), updated_by = $3, version = version + 1 WHERE id = $1",
      [secondaryPatientId, primaryPatientId, context.userId ?? null],
    );

    const mergeId = uuidv7();
    await tx.query(
      `INSERT INTO crm.patient_merge
         (tenant_id, id, primary_patient_id, secondary_patient_id, moved, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        context.tenantId,
        mergeId,
        primaryPatientId,
        secondaryPatientId,
        JSON.stringify(movedRows),
        context.userId ?? null,
      ],
    );

    await record(tx, context, {
      action: "crm.patient.merged",
      entityType: "crm.patient",
      entityId: primaryPatientId,
      detail: { mergeId, primaryPatientId, secondaryPatientId, moved },
    });

    return { mergeId, primaryPatientId, secondaryPatientId, moved };
  });
}

/**
 * Deshace una fusión puntual (CLI-04: "puede deshacerse por registro"): usa el `moved` guardado
 * en su momento para devolver exactamente esas filas al secundario, nunca "todo lo que hoy
 * apunta al principal" (que podría incluir cosas que le pertenecen de verdad, cargadas después de
 * la fusión). No reaparecen las filas que no se movieron porque ya chocaban: esas nunca se
 * tocaron.
 */
export async function undoMergePatients(context: CrmContext, mergeId: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT primary_patient_id, secondary_patient_id, moved, undone_at
         FROM crm.patient_merge WHERE id = $1 FOR UPDATE`,
      [mergeId],
    );
    const fusion = rows[0];
    if (!fusion) throw new DomainError("NOT_FOUND", "la fusión no existe", { mergeId });
    if (fusion.undone_at) {
      throw new DomainError("CONFLICT", "esta fusión ya fue deshecha", { mergeId });
    }

    const movedRows = fusion.moved as { table: string; ids: string[] }[];
    for (const { table, ids } of movedRows) {
      if (ids.length === 0) continue;
      const columna = table === "documents.document" ? "owner_id" : "patient_id";
      await tx.query(`UPDATE ${table} SET ${columna} = $2 WHERE tenant_id = $1 AND id = ANY($3)`, [
        context.tenantId,
        fusion.secondary_patient_id,
        ids,
      ]);
    }

    await tx.query(
      "UPDATE crm.patient SET alias_of = NULL, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [fusion.secondary_patient_id, context.userId ?? null],
    );
    await tx.query(
      "UPDATE crm.patient_merge SET undone_at = now(), undone_by = $2, updated_at = now(), version = version + 1 WHERE id = $1",
      [mergeId, context.userId ?? null],
    );

    await record(tx, context, {
      action: "crm.patient.merge_undone",
      entityType: "crm.patient",
      entityId: fusion.primary_patient_id,
      detail: { mergeId, secondaryPatientId: fusion.secondary_patient_id },
    });
  });
}
