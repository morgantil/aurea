/**
 * Casos de uso de seguimientos (RET-03) y alertas (RET-04).
 *
 * Las alertas, igual que los segmentos, nunca se guardan: se calculan en el momento contra
 * `engagement.follow_up`, `sales.quote` y `crm.patient`. "Se cierra al registrarse el contacto"
 * (RET-04) sale solo de ahí — no hay nada que cerrar a mano.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  type Alert,
  assertCanClose,
  assertNotClosed,
  assertType,
  type FollowUpType,
} from "../domain/follow-up.ts";
import type { EngagementContext } from "./segment.ts";

const INACTIVIDAD_DIAS = 60;
const PRESUPUESTO_SIN_SEGUIMIENTO_DIAS = 7;

export interface FollowUp {
  id: string;
  patientId: string;
  type: FollowUpType;
  status: "open" | "closed";
  result: string | null;
  responsibleUserId: string;
  occurredAt: string;
  nextStep: string | null;
  nextStepAt: string | null;
  closedAt: string | null;
}

function mapRow(row: Record<string, unknown>): FollowUp {
  return {
    id: row.id as string,
    patientId: row.patient_id as string,
    type: row.type as FollowUpType,
    status: row.status as "open" | "closed",
    result: (row.result as string | null) ?? null,
    responsibleUserId: row.responsible_user_id as string,
    occurredAt: new Date(row.occurred_at as string).toISOString(),
    nextStep: (row.next_step as string | null) ?? null,
    nextStepAt: row.next_step_at ? String(row.next_step_at) : null,
    closedAt: row.closed_at ? new Date(row.closed_at as string).toISOString() : null,
  };
}

export async function createFollowUp(
  context: EngagementContext,
  input: {
    patientId: string;
    type: unknown;
    responsibleUserId: string;
    nextStep?: string;
    nextStepAt?: string;
  },
  restrictToOwner?: string,
): Promise<{ followUpId: string }> {
  assertType(input.type);
  if (!input.patientId) throw new DomainError("VALIDATION_FAILED", "patientId es obligatorio");
  if (!input.responsibleUserId) {
    throw new DomainError("VALIDATION_FAILED", "responsibleUserId es obligatorio");
  }
  await assertPatientInCartera(context, input.patientId, restrictToOwner);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO engagement.follow_up
         (tenant_id, id, patient_id, type, responsible_user_id, next_step, next_step_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        context.tenantId,
        id,
        input.patientId,
        input.type,
        input.responsibleUserId,
        input.nextStep ?? null,
        input.nextStepAt ?? null,
        context.userId ?? null,
      ],
    );
    return { followUpId: id };
  });
}

export async function closeFollowUp(
  context: EngagementContext,
  id: string,
  result: unknown,
  restrictToOwner?: string,
): Promise<{ followUpId: string }> {
  assertCanClose(result);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT status, patient_id FROM engagement.follow_up WHERE id = $1 FOR UPDATE",
      [id],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el seguimiento no existe", { followUpId: id });
    await assertPatientInCartera(context, fila.patient_id, restrictToOwner);
    assertNotClosed(fila.status);

    await tx.query(
      `UPDATE engagement.follow_up
          SET status = 'closed', result = $2, closed_at = now(),
              updated_at = now(), updated_by = $3, version = version + 1
        WHERE id = $1`,
      [id, result, context.userId ?? null],
    );
    return { followUpId: id };
  });
}

/** El historial, consultable por cliente y por responsable (RET-03). */
export async function listFollowUps(
  context: EngagementContext,
  filter: { patientId?: string; responsibleUserId?: string } = {},
  restrictToOwner?: string,
): Promise<FollowUp[]> {
  if (filter.patientId) {
    await assertPatientInCartera(context, filter.patientId, restrictToOwner);
  }
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT f.* FROM engagement.follow_up f JOIN crm.patient p ON p.id = f.patient_id
        WHERE ($1::uuid IS NULL OR f.patient_id = $1)
          AND ($2::uuid IS NULL OR f.responsible_user_id = $2)
          AND ($3::uuid IS NULL OR p.owner_user_id = $3)
        ORDER BY f.occurred_at DESC LIMIT 200`,
      [filter.patientId ?? null, filter.responsibleUserId ?? null, restrictToOwner ?? null],
    );
    return rows.map(mapRow);
  });
}

/**
 * Las tres alertas de RET-04, calculadas en el momento — nunca guardadas, nunca "cerradas" a
 * mano: dejan de aparecer solas apenas se registra el seguimiento que las originó.
 */
export async function listAlerts(
  context: EngagementContext,
  restrictToOwner?: string,
): Promise<Alert[]> {
  return withTenantTx(context, async (tx) => {
    const alertas: Alert[] = [];

    const { rows: inactivos } = await tx.query(
      `SELECT p.id, p.full_name,
              COALESCE(
                greatest(
                  (SELECT max(occurred_at) FROM engagement.follow_up WHERE patient_id = p.id),
                  (SELECT max(starts_at) FROM scheduling.appointment WHERE patient_id = p.id AND status = 'attended')
                ),
                p.created_at
              ) AS ultimo_contacto
         FROM crm.patient p
        WHERE p.status = 'active'
          AND ($2::uuid IS NULL OR p.owner_user_id = $2)
          AND COALESCE(
                greatest(
                  (SELECT max(occurred_at) FROM engagement.follow_up WHERE patient_id = p.id),
                  (SELECT max(starts_at) FROM scheduling.appointment WHERE patient_id = p.id AND status = 'attended')
                ),
                p.created_at
              ) < now() - ($1 || ' days')::interval`,
      [INACTIVIDAD_DIAS, restrictToOwner ?? null],
    );
    for (const fila of inactivos) {
      alertas.push({
        kind: "inactividad",
        patientId: fila.id,
        patientName: fila.full_name,
        detail: `Sin contacto ni atención hace más de ${INACTIVIDAD_DIAS} días`,
        since: new Date(fila.ultimo_contacto).toISOString(),
      });
    }

    const { rows: presupuestos } = await tx.query(
      `SELECT q.id, q.patient_id, p.full_name, q.created_at
         FROM sales.quote q JOIN crm.patient p ON p.id = q.patient_id
        WHERE q.status IN ('draft', 'sent', 'accepted', 'pending_authorization')
          AND ($2::uuid IS NULL OR p.owner_user_id = $2)
          AND q.created_at < now() - ($1 || ' days')::interval
          AND NOT EXISTS (
            SELECT 1 FROM engagement.follow_up f
             WHERE f.patient_id = q.patient_id AND f.occurred_at > q.created_at
          )`,
      [PRESUPUESTO_SIN_SEGUIMIENTO_DIAS, restrictToOwner ?? null],
    );
    for (const fila of presupuestos) {
      alertas.push({
        kind: "presupuesto_sin_seguimiento",
        patientId: fila.patient_id,
        patientName: fila.full_name,
        detail: `Presupuesto ${fila.id} sin ningún seguimiento desde que se creó`,
        since: new Date(fila.created_at).toISOString(),
      });
    }

    const { rows: reclamos } = await tx.query(
      `SELECT f.id, f.patient_id, p.full_name, f.occurred_at
         FROM engagement.follow_up f JOIN crm.patient p ON p.id = f.patient_id
        WHERE f.type = 'complaint' AND f.status = 'open'
          AND ($1::uuid IS NULL OR p.owner_user_id = $1)`,
      [restrictToOwner ?? null],
    );
    for (const fila of reclamos) {
      alertas.push({
        kind: "reclamo_abierto",
        patientId: fila.patient_id,
        patientName: fila.full_name,
        detail: `Reclamo ${fila.id} sin cerrar`,
        since: new Date(fila.occurred_at).toISOString(),
      });
    }

    return alertas;
  });
}
