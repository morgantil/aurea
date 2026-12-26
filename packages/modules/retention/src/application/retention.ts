/**
 * Casos de uso de retención.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import {
  createEvent,
  DomainError,
  decryptField,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { purgeAuditLogBefore } from "@aurea/module-audit";
import { patientMessages, purgeMessage } from "@aurea/module-comms";
import { deleteDocument, patientOwnedDocuments } from "@aurea/module-documents";
import {
  anonymizePatient,
  assertHoldReason,
  assertPolicy,
  assertReleasable,
  eligibility,
  type HoldRow,
  type Policy,
  type RetentionAction,
  type RetentionEntity,
  retentionCutoff,
} from "../domain/retention.ts";

export interface RetentionContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function listPolicies(context: RetentionContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, entity, retention_months, action, legal_basis, active
         FROM retention.policy
        WHERE active
          AND (tenant_id = app_current_tenant() OR tenant_id = '00000000-0000-0000-0000-000000000000')
        ORDER BY entity`,
    );
    return rows;
  });
}

export async function upsertPolicy(context: RetentionContext, policy: Policy) {
  assertPolicy(policy);
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO retention.policy AS p (tenant_id, entity, retention_months, action, legal_basis, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (tenant_id, entity)
       DO UPDATE SET retention_months = EXCLUDED.retention_months, action = EXCLUDED.action,
                     legal_basis = EXCLUDED.legal_basis, updated_at = now(), version = p.version + 1`,
      [
        context.tenantId,
        policy.entity,
        policy.retentionMonths,
        policy.action,
        policy.legalBasis,
        context.userId ?? null,
      ],
    );
    return { entity: policy.entity };
  });
}

export async function placeHold(
  context: RetentionContext,
  input: { patientId: string; reason: string; reference?: string },
) {
  assertHoldReason(input.reason);
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO retention.legal_hold (tenant_id, id, patient_id, reason, reference, placed_by, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        id,
        input.patientId,
        input.reason,
        input.reference ?? null,
        context.userId ?? null,
        context.userId ?? null,
      ],
    );
    await tx.query(
      `INSERT INTO retention.action_log (tenant_id, patient_id, entity, action, detail, created_by)
       VALUES ($1,$2,'patients','hold',$3,$4)`,
      [context.tenantId, input.patientId, input.reason, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "retention.hold.placed",
        tenantId: context.tenantId,
        payload: { holdId: id, patientId: input.patientId, reason: input.reason },
      }),
    );
    return { holdId: id };
  });
}

export async function releaseHold(context: RetentionContext, holdId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, released_at FROM retention.legal_hold WHERE id = $1",
      [holdId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el bloqueo no existe", { holdId });
    assertReleasable({ releasedAt: fila.released_at });

    await tx.query(
      `UPDATE retention.legal_hold
          SET released_at = now(), released_by = $2, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [holdId, context.userId ?? null],
    );
    return { holdId, released: true };
  });
}

export async function activeHolds(context: RetentionContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, reason, reference, placed_at
         FROM retention.legal_hold WHERE patient_id = $1 AND released_at IS NULL`,
      [patientId],
    );
    return rows;
  });
}

/** Bloqueos vigentes y turnos futuros de un grupo de pacientes, en un solo viaje a la base. */
async function holdsAndFutureFor(
  context: RetentionContext,
  patientIds: string[],
): Promise<{ holdsByPatient: Map<string, HoldRow[]>; conTurnoFuturo: Set<string> }> {
  return withTenantTx(context, async (tx) => {
    const holds = await tx.query(
      "SELECT patient_id, reason, placed_at, released_at FROM retention.legal_hold WHERE patient_id = ANY($1)",
      [patientIds],
    );
    const futuros = await tx.query(
      `SELECT DISTINCT patient_id FROM scheduling.appointment
        WHERE patient_id = ANY($1) AND starts_at > now() AND status IN ('scheduled','confirmed')`,
      [patientIds],
    );

    const holdsByPatient = new Map<string, HoldRow[]>();
    for (const hold of holds.rows as {
      patient_id: string;
      reason: string;
      placed_at: string;
      released_at: string | null;
    }[]) {
      const lista = holdsByPatient.get(hold.patient_id) ?? [];
      lista.push({ reason: hold.reason, placedAt: hold.placed_at, releasedAt: hold.released_at });
      holdsByPatient.set(hold.patient_id, lista);
    }

    return {
      holdsByPatient,
      conTurnoFuturo: new Set(futuros.rows.map((row: { patient_id: string }) => row.patient_id)),
    };
  });
}

/**
 * Informe de vencimientos: qué se podría tratar hoy, sin tocar nada.
 * Es la vista que se revisa antes de ejecutar cualquier purga.
 */
export async function expiryReport(context: RetentionContext, today?: string) {
  const hoy = today ?? new Date().toISOString().slice(0, 10);

  const filas: {
    entity: string;
    patientId: string | null;
    itemId?: string;
    lastActivity: string;
    action: string;
    eligible: boolean;
    reason?: string;
  }[] = [];

  // si el negocio fijó su propia política para una entidad, esa gana sobre el plazo de fábrica
  // (fila global, tenant_id cero) — nunca se evalúan las dos para la misma entidad
  const { rows: politicas } = await withTenantTx(context, (tx) =>
    tx.query(
      `SELECT DISTINCT ON (entity) entity, retention_months, action
         FROM retention.policy
        WHERE active
        ORDER BY entity, (tenant_id <> '00000000-0000-0000-0000-000000000000') DESC`,
    ),
  );

  for (const politica of politicas) {
    const entidad = politica.entity as RetentionEntity;
    const accion = politica.action as RetentionAction;
    const plazo = Number(politica.retention_months);

    if (entidad === "patients") {
      const { rows } = await withTenantTx(context, (tx) =>
        tx.query(
          `SELECT p.id, GREATEST(
                    COALESCE((SELECT max(starts_at) FROM scheduling.appointment WHERE patient_id = p.id), p.created_at),
                    p.created_at
                  )::date::text AS last_activity
             FROM crm.patient p
            WHERE p.status <> 'deceased'
              -- ya se le aplicó esta política antes: no vuelve a aparecer como elegible en cada
              -- corrida solo porque sigue "vencido" — tratarlo una vez es tratarlo
              AND NOT EXISTS (
                SELECT 1 FROM retention.action_log al
                 WHERE al.patient_id = p.id AND al.entity = 'patients' AND al.action = $1
              )`,
          [politica.action],
        ),
      );
      if (rows.length === 0) continue;

      const { holdsByPatient, conTurnoFuturo } = await holdsAndFutureFor(
        context,
        rows.map((fila: { id: string }) => fila.id),
      );
      for (const fila of rows as { id: string; last_activity: string }[]) {
        const decision = eligibility({
          policy: { entity: entidad, retentionMonths: plazo, action: accion, legalBasis: "" },
          lastActivity: fila.last_activity,
          today: hoy,
          holds: holdsByPatient.get(fila.id) ?? [],
          hasOpenAppointment: conTurnoFuturo.has(fila.id),
        });
        filas.push({
          entity: entidad,
          patientId: fila.id,
          itemId: fila.id,
          lastActivity: fila.last_activity,
          action: politica.action,
          eligible: decision.allowed,
          ...(decision.reason ? { reason: decision.reason } : {}),
        });
      }
    } else if (entidad === "documents" || entidad === "messages") {
      // solo lo cargado/enviado directo a un paciente — ver Supuestos de HU-047
      const candidatos =
        entidad === "documents"
          ? await patientOwnedDocuments(context)
          : await patientMessages(context);
      if (candidatos.length === 0) continue;

      const { holdsByPatient, conTurnoFuturo } = await holdsAndFutureFor(
        context,
        candidatos.map((candidato) => candidato.patientId),
      );
      for (const candidato of candidatos) {
        const decision = eligibility({
          policy: { entity: entidad, retentionMonths: plazo, action: accion, legalBasis: "" },
          lastActivity: candidato.lastActivity,
          today: hoy,
          holds: holdsByPatient.get(candidato.patientId) ?? [],
          hasOpenAppointment: conTurnoFuturo.has(candidato.patientId),
        });
        filas.push({
          entity: entidad,
          patientId: candidato.patientId,
          itemId: candidato.id,
          lastActivity: candidato.lastActivity,
          action: politica.action,
          eligible: decision.allowed,
          ...(decision.reason ? { reason: decision.reason } : {}),
        });
      }
    }
    // sales, records y audit: fuera de alcance de HU-047, ver Supuestos
  }

  return { asOf: hoy, items: filas, eligible: filas.filter((fila) => fila.eligible).length };
}

/**
 * Anonimiza un cliente cumpliendo las reglas. No borra: reemplaza los datos identificatorios y
 * conserva el historial clínico, que sigue siendo obligación de guarda.
 */
export async function anonymizePatientData(
  context: RetentionContext,
  patientId: string,
  today?: string,
) {
  const hoy = today ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, full_name, document, email, phone, address, created_at::text AS created_at FROM crm.patient WHERE id = $1 FOR UPDATE",
      [patientId],
    );
    const paciente = rows[0];
    if (!paciente) throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });

    const politica = await tx.query(
      "SELECT retention_months, action FROM retention.policy WHERE entity = 'patients' AND active",
    );
    const plazo = Number(politica.rows[0]?.retention_months ?? 120);

    const holds = await tx.query(
      "SELECT reason, placed_at, released_at FROM retention.legal_hold WHERE patient_id = $1",
      [patientId],
    );
    const futuro = await tx.query(
      `SELECT 1 FROM scheduling.appointment
        WHERE patient_id = $1 AND starts_at > now() AND status IN ('scheduled','confirmed') LIMIT 1`,
      [patientId],
    );

    const ultima = await tx.query(
      `SELECT GREATEST(COALESCE(max(starts_at), $1::timestamptz), $1::timestamptz)::date::text AS last_activity
         FROM scheduling.appointment WHERE patient_id = $2`,
      [paciente.created_at, patientId],
    );

    const decision = eligibility({
      policy: {
        entity: "patients",
        retentionMonths: plazo,
        action: "anonymize",
        legalBasis: "",
      },
      lastActivity: ultima.rows[0].last_activity,
      today: hoy,
      holds: holds.rows.map(
        (hold: { reason: string; placed_at: string; released_at: string | null }) => ({
          reason: hold.reason,
          placedAt: hold.placed_at,
          releasedAt: hold.released_at,
        }),
      ),
      hasOpenAppointment: Boolean(futuro.rows[0]),
    });

    if (!decision.allowed) {
      await tx.query(
        `INSERT INTO retention.action_log (tenant_id, patient_id, entity, action, detail, created_by)
         VALUES ($1,$2,'patients','skip',$3,$4)`,
        [context.tenantId, patientId, decision.reason ?? null, context.userId ?? null],
      );
      throw new DomainError("PRECONDITION_FAILED", decision.reason ?? "no se puede anonimizar", {
        patientId,
      });
    }

    const anonimo = anonymizePatient({
      id: paciente.id,
      fullName: paciente.full_name,
      document: paciente.document,
      email: paciente.email,
      phone: paciente.phone,
      address: paciente.address,
    });

    await tx.query(
      `UPDATE crm.patient
          SET full_name = $2, document = NULL, email = NULL, phone = NULL, address = NULL,
              status = 'inactive', updated_at = now(), version = version + 1
        WHERE id = $1`,
      [patientId, anonimo.fullName],
    );

    await tx.query(
      `INSERT INTO retention.action_log (tenant_id, patient_id, entity, action, detail, created_by)
       VALUES ($1,$2,'patients','anonymize',$3,$4)`,
      [context.tenantId, patientId, `plazo ${plazo} meses`, context.userId ?? null],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "retention.patient.anonymized",
        tenantId: context.tenantId,
        payload: { patientId },
      }),
    );

    return { patientId, anonymized: true };
  });
}

/** Exporta todo lo que el negocio tiene de una persona: es un derecho del titular. */
export async function exportPatient(context: RetentionContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const paciente = await tx.query(
      `SELECT id, full_name, document, birth_date::text AS birth_date, email, phone, address,
              status, created_at
         FROM crm.patient WHERE id = $1`,
      [patientId],
    );
    if (!paciente.rows[0])
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId });

    const turnos = await tx.query(
      `SELECT starts_at, ends_at, status FROM scheduling.appointment WHERE patient_id = $1 ORDER BY starts_at`,
      [patientId],
    );
    const ventas = await tx.query(
      `SELECT id, total_minor, converted_at FROM sales.sale WHERE patient_id = $1 ORDER BY converted_at`,
      [patientId],
    );
    const pagos = await tx.query(
      `SELECT method, amount_minor, created_at FROM finance.payment WHERE patient_id = $1 ORDER BY created_at`,
      [patientId],
    );
    const fichas = await tx.query(
      `SELECT id, status, signed_at, content FROM records.record WHERE patient_id = $1 ORDER BY created_at`,
      [patientId],
    );

    await tx.query(
      `INSERT INTO retention.action_log (tenant_id, patient_id, entity, action, detail, created_by)
       VALUES ($1,$2,'patients','export',$3,$4)`,
      [context.tenantId, patientId, "exportación solicitada", context.userId ?? null],
    );

    return {
      exportedAt: new Date().toISOString(),
      patient: paciente.rows[0],
      appointments: turnos.rows,
      sales: ventas.rows.map((row: { total_minor: string }) => ({
        ...row,
        totalMinor: String(row.total_minor),
      })),
      payments: pagos.rows.map((row: { amount_minor: string }) => ({
        ...row,
        amountMinor: String(row.amount_minor),
      })),
      // el contenido se guarda cifrado (RT-14, HU-096): se descifra para que el export sea legible.
      records: fichas.rows.map((row: { content: string }) => ({
        ...row,
        content: JSON.parse(decryptField(row.content, "RECORDS_ENCRYPTION_KEY")),
      })),
    };
  });
}

/** Bitácora de retención. */
export async function retentionLog(context: RetentionContext, limit = 100) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT patient_id, entity, action, detail, created_at
         FROM retention.action_log ORDER BY created_at DESC LIMIT $1`,
      [Math.min(limit, 500)],
    );
    return rows;
  });
}

/**
 * Ejecución programada (pensada para el worker, no para una request): recorre las políticas
 * activas, encuentra lo elegible con `expiryReport` y lo trata — `patients` se anonimiza,
 * `documents` y `messages` se purgan (ver Supuestos de `HU-038` y `HU-047`). No reemplaza al botón
 * manual — lo complementa, para el negocio que nunca entra a tocarlo.
 */
export async function sweepRetention(context: RetentionContext): Promise<{
  eligible: number;
  anonymized: string[];
  purgedDocuments: string[];
  purgedMessages: string[];
  failed: { entity: string; itemId: string; reason: string }[];
}> {
  const reporte = await expiryReport(context);
  const elegibles = reporte.items.filter((item) => item.eligible);

  const anonymized: string[] = [];
  const purgedDocuments: string[] = [];
  const purgedMessages: string[] = [];
  const failed: { entity: string; itemId: string; reason: string }[] = [];

  for (const item of elegibles) {
    const itemId = item.itemId ?? item.patientId ?? "";
    try {
      if (item.entity === "patients" && item.action === "anonymize" && item.patientId) {
        await anonymizePatientData(context, item.patientId);
        anonymized.push(item.patientId);
      } else if (item.entity === "documents" && item.action === "purge" && item.itemId) {
        await deleteDocument(
          context,
          item.itemId,
          `retención programada: plazo vencido (última actividad ${item.lastActivity})`,
        );
        purgedDocuments.push(item.itemId);
      } else if (item.entity === "messages" && item.action === "purge" && item.itemId) {
        await purgeMessage(context, item.itemId);
        purgedMessages.push(item.itemId);
      } else {
        throw new DomainError(
          "PRECONDITION_FAILED",
          `la acción "${item.action}" para "${item.entity}" todavía no está implementada`,
        );
      }
    } catch (error) {
      failed.push({
        entity: item.entity,
        itemId,
        reason: error instanceof DomainError ? error.message : String(error),
      });
    }
  }

  return { eligible: elegibles.length, anonymized, purgedDocuments, purgedMessages, failed };
}

/**
 * Purga programada de la propia bitácora (AUD-07).
 *
 * Va aparte de `sweepRetention`: ese recorre registro por registro con su propia última
 * actividad, bloqueos y turnos futuros, pensado para datos de un cliente puntual. La bitácora no
 * tiene nada de eso — es un corte por fecha sobre toda la tabla del negocio — así que acá se
 * calcula directo el corte (`retentionCutoff`) y se delega el borrado a `purgeAuditLogBefore`,
 * que es quien sabe dejar la constancia encadenada antes de borrar. Sin política activa para
 * `audit`, no hace nada: no hay plazo legal de fábrica para la propia bitácora, lo fija cada
 * negocio con `upsertPolicy`.
 */
export async function sweepAuditRetention(
  context: RetentionContext,
  today?: string,
): Promise<{ applied: boolean; purged: number; cutoff?: string }> {
  const hoy = today ?? new Date().toISOString().slice(0, 10);

  const { rows } = await withTenantTx(context, (tx) =>
    tx.query(
      `SELECT retention_months
         FROM retention.policy
        WHERE entity = 'audit' AND active
          AND (tenant_id = app_current_tenant() OR tenant_id = '00000000-0000-0000-0000-000000000000')
        ORDER BY (tenant_id <> '00000000-0000-0000-0000-000000000000') DESC
        LIMIT 1`,
    ),
  );
  const politica = rows[0];
  if (!politica) return { applied: false, purged: 0 };

  const cutoff = retentionCutoff(hoy, Number(politica.retention_months));
  const resultado = await purgeAuditLogBefore(context, cutoff);

  if (resultado.purged > 0) {
    await withTenantTx(context, (tx) =>
      tx.query(
        `INSERT INTO retention.action_log (tenant_id, entity, action, detail, created_by)
         VALUES ($1, 'audit', 'purge', $2, $3)`,
        [context.tenantId, `corte ${cutoff}: ${resultado.purged} filas`, context.userId ?? null],
      ),
    );
  }

  return { applied: true, purged: resultado.purged, cutoff };
}
