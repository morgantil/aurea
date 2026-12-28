/**
 * Planes emitidos a un cliente: alta, detalle, movimientos, consumo y reversa (PLN-02 a 06, 09).
 *
 * El consumo es una acción explícita del staff, no automática: un cliente puede tener más de un
 * plan activo y no hay forma de adivinar solo cuál corresponde descontar cuando un turno pasa a
 * `attended`. Quien atiende elige el plan y confirma el consumo.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import { enqueueMessage } from "@aurea/module-comms";
import { assertPatientInCartera } from "@aurea/module-crm";
import { chargePenalty } from "@aurea/module-finance";
import {
  assertBranchAllowed,
  assertDefinitionActive,
  assertNotExpired,
  assertReversalReason,
  assertSufficientBalance,
  balanceFromMovements,
  type MovementUnits,
} from "../domain/plan.ts";

export interface PlansContext {
  tenantId: TenantId;
  userId?: UserId;
  /**
   * Moneda del negocio (HU-149): `plans.plan` no tiene columna de moneda propia (PLN-02 nunca la
   * necesitó hasta ahora, porque todo lo que mueve son unidades, no importes) y la única vez que
   * hace falta un importe es acá, al cargar la penalidad de un consumo sin saldo. La resuelve la
   * interfaz igual que el resto de los módulos (`monedaDelTenant(request.headers)`); si no llega
   * (por ejemplo, un test que arma el contexto a mano), se asume "ARS", mismo criterio documentado
   * en `monedaDelTenant`.
   */
  currency?: string;
}

export interface IssuePlanInput {
  patientId: string;
  planDefinitionId: string;
  sourceType: "sale" | "manual";
  sourceId?: string;
  unitsOverride?: number;
}

export interface PlanSummary {
  id: string;
  patientId: string;
  planDefinitionId: string;
  totalUnits: number;
  consumedUnits: number;
  availableUnits: number;
  branchIds: string[] | null;
  unitValueMinor: string;
  issuedAt: string;
  expiresAt: string | null;
  sourceType: string;
  sourceId: string | null;
  status: string;
}

export interface PlanMovement {
  id: string;
  kind: string;
  units: number;
  appointmentId: string | null;
  professionalId: string | null;
  reversalOf: string | null;
  reason: string | null;
  createdAt: string;
  createdBy: string | null;
}

function mapPlanRow(plan: Record<string, unknown>, availableUnits: number): PlanSummary {
  const totalUnits = plan.total_units as number;
  return {
    id: plan.id as string,
    patientId: plan.patient_id as string,
    planDefinitionId: plan.plan_definition_id as string,
    totalUnits,
    consumedUnits: totalUnits - availableUnits,
    availableUnits,
    branchIds: (plan.branch_ids as string[] | null) ?? null,
    unitValueMinor: String(plan.unit_value_minor),
    issuedAt: plan.issued_at as string,
    expiresAt: (plan.expires_at as string | null) ?? null,
    sourceType: plan.source_type as string,
    sourceId: (plan.source_id as string | null) ?? null,
    status: plan.status as string,
  };
}

function mapMovementRow(row: Record<string, unknown>): PlanMovement {
  return {
    id: row.id as string,
    kind: row.kind as string,
    units: row.units as number,
    appointmentId: (row.appointment_id as string | null) ?? null,
    professionalId: (row.professional_id as string | null) ?? null,
    reversalOf: (row.reversal_of as string | null) ?? null,
    reason: (row.reason as string | null) ?? null,
    createdAt: row.created_at as string,
    createdBy: (row.created_by as string | null) ?? null,
  };
}

/** Emisión de un plan a un cliente, por venta o por asignación manual (PLN-02). */
export async function issuePlan(
  context: PlansContext,
  input: IssuePlanInput,
  restrictToOwner?: string,
): Promise<PlanSummary> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);

  return withTenantTx(context, async (tx) => {
    const { rows: definicionRows } = await tx.query(
      "SELECT * FROM plans.plan_definition WHERE id = $1",
      [input.planDefinitionId],
    );
    const definicion = definicionRows[0];
    if (!definicion) {
      throw new DomainError("NOT_FOUND", "el plan del catálogo no existe", {
        planDefinitionId: input.planDefinitionId,
      });
    }
    assertDefinitionActive(definicion.active as boolean);

    const totalUnits = input.unitsOverride ?? (definicion.total_units as number);
    const validityDays = definicion.validity_days as number | null;
    const issuedAt = new Date();
    const expiresAt = validityDays
      ? new Date(issuedAt.getTime() + validityDays * 24 * 60 * 60 * 1000)
      : null;

    const id = uuidv7();
    const { rows } = await tx.query(
      `INSERT INTO plans.plan
         (tenant_id, id, patient_id, plan_definition_id, total_units, branch_ids,
          unit_value_minor, issued_at, expires_at, source_type, source_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        context.tenantId,
        id,
        input.patientId,
        input.planDefinitionId,
        totalUnits,
        definicion.branch_ids,
        definicion.unit_value_minor,
        issuedAt.toISOString(),
        expiresAt ? expiresAt.toISOString() : null,
        input.sourceType,
        input.sourceId ?? null,
        context.userId ?? null,
      ],
    );
    const plan = rows[0];

    await tx.query(
      `INSERT INTO plans.plan_movement (tenant_id, id, plan_id, kind, units, reason, created_by)
       VALUES ($1,$2,$3,'grant',$4,$5,$6)`,
      [context.tenantId, uuidv7(), id, totalUnits, "alta del plan", context.userId ?? null],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "plans.plan.issued",
        tenantId: context.tenantId,
        payload: { planId: id, patientId: input.patientId, totalUnits },
      }),
    );

    return mapPlanRow(plan, totalUnits);
  });
}

export async function planDetail(
  context: PlansContext,
  planId: string,
  restrictToOwner?: string,
): Promise<PlanSummary> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT * FROM plans.plan WHERE id = $1", [planId]);
    const plan = rows[0];
    if (!plan) throw new DomainError("NOT_FOUND", "el plan no existe", { planId });
    await assertPatientInCartera(context, plan.patient_id as string, restrictToOwner);

    const { rows: movimientos } = await tx.query(
      "SELECT units FROM plans.plan_movement WHERE plan_id = $1",
      [planId],
    );
    const availableUnits = balanceFromMovements(movimientos as MovementUnits[]);
    return mapPlanRow(plan, availableUnits);
  });
}

export async function listPlansForPatient(
  context: PlansContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<PlanSummary[]> {
  await assertPatientInCartera(context, patientId, restrictToOwner);

  return withTenantTx(context, async (tx) => {
    const { rows: planes } = await tx.query(
      "SELECT * FROM plans.plan WHERE patient_id = $1 ORDER BY issued_at DESC",
      [patientId],
    );
    const resultado: PlanSummary[] = [];
    for (const plan of planes) {
      const { rows: movimientos } = await tx.query(
        "SELECT units FROM plans.plan_movement WHERE plan_id = $1",
        [plan.id],
      );
      resultado.push(mapPlanRow(plan, balanceFromMovements(movimientos as MovementUnits[])));
    }
    return resultado;
  });
}

export async function planMovements(
  context: PlansContext,
  planId: string,
  options: { limit?: number; asOf?: string } = {},
  restrictToOwner?: string,
): Promise<PlanMovement[]> {
  return withTenantTx(context, async (tx) => {
    const { rows: planRows } = await tx.query("SELECT patient_id FROM plans.plan WHERE id = $1", [
      planId,
    ]);
    const plan = planRows[0];
    if (!plan) throw new DomainError("NOT_FOUND", "el plan no existe", { planId });
    await assertPatientInCartera(context, plan.patient_id as string, restrictToOwner);

    const { rows } = await tx.query(
      `SELECT * FROM plans.plan_movement
        WHERE plan_id = $1 AND ($2::timestamptz IS NULL OR created_at <= $2)
        ORDER BY created_at DESC, id DESC
        LIMIT $3`,
      [planId, options.asOf ?? null, Math.min(options.limit ?? 50, 200)],
    );
    return rows.map(mapMovementRow);
  });
}

/** Reconstruye el saldo de un plan en cualquier fecha pasada (PLN-05). */
export async function planBalanceAsOf(
  context: PlansContext,
  planId: string,
  asOf?: string,
  restrictToOwner?: string,
): Promise<number> {
  const movimientos = await planMovements(
    context,
    planId,
    { limit: 1000, ...(asOf ? { asOf } : {}) },
    restrictToOwner,
  );
  return balanceFromMovements(movimientos);
}

export interface ConsumeSessionInput {
  appointmentId: string;
  allowDebt?: boolean;
}

export interface ConsumeSessionResult {
  movementId: string;
  availableUnits: number;
  debtChargedMinor?: string;
}

/** Consumo de una sesión, vinculado al turno y al profesional que atendió (PLN-04/06/09). */
export async function consumeSession(
  context: PlansContext,
  planId: string,
  input: ConsumeSessionInput,
  restrictToOwner?: string,
): Promise<ConsumeSessionResult> {
  const resultado = await withTenantTx(context, async (tx) => {
    const { rows: planRows } = await tx.query("SELECT * FROM plans.plan WHERE id = $1 FOR UPDATE", [
      planId,
    ]);
    const plan = planRows[0];
    if (!plan) throw new DomainError("NOT_FOUND", "el plan no existe", { planId });
    await assertPatientInCartera(context, plan.patient_id as string, restrictToOwner);

    const idempotencyKey = `appointment:${input.appointmentId}`;
    const previo = await tx.query("SELECT id FROM plans.plan_movement WHERE idempotency_key = $1", [
      idempotencyKey,
    ]);
    if (previo.rows[0]) {
      const { rows: movimientos } = await tx.query(
        "SELECT units FROM plans.plan_movement WHERE plan_id = $1",
        [planId],
      );
      return {
        movementId: previo.rows[0].id as string,
        availableUnits: balanceFromMovements(movimientos as MovementUnits[]),
        duplicated: true,
        debt: false,
        patientId: plan.patient_id as string,
        unitValueMinor: 0n,
      };
    }

    const { rows: turnoRows } = await tx.query(
      "SELECT patient_id, professional_id, branch_id FROM scheduling.appointment WHERE id = $1",
      [input.appointmentId],
    );
    const turno = turnoRows[0];
    if (!turno) {
      throw new DomainError("NOT_FOUND", "el turno no existe", {
        appointmentId: input.appointmentId,
      });
    }
    if (turno.patient_id !== plan.patient_id) {
      throw new DomainError("VALIDATION_FAILED", "el turno no es de este cliente", {
        appointmentId: input.appointmentId,
      });
    }

    assertNotExpired(plan.expires_at as string | null);
    assertBranchAllowed(plan.branch_ids as string[] | null, turno.branch_id as string);

    const { rows: movimientosPrevios } = await tx.query(
      "SELECT units FROM plans.plan_movement WHERE plan_id = $1",
      [planId],
    );
    const saldo = balanceFromMovements(movimientosPrevios as MovementUnits[]);
    const allowDebt = Boolean(input.allowDebt);
    assertSufficientBalance(saldo, allowDebt);

    const movementId = uuidv7();
    await tx.query(
      `INSERT INTO plans.plan_movement
         (tenant_id, id, plan_id, kind, units, appointment_id, professional_id, idempotency_key, created_by)
       VALUES ($1,$2,$3,'consumption',-1,$4,$5,$6,$7)`,
      [
        context.tenantId,
        movementId,
        planId,
        input.appointmentId,
        turno.professional_id,
        idempotencyKey,
        context.userId ?? null,
      ],
    );

    const debt = saldo <= 0;
    await publishEvent(
      tx,
      createEvent({
        type: "plans.plan.consumed",
        tenantId: context.tenantId,
        payload: { planId, movementId, appointmentId: input.appointmentId, debt },
      }),
    );

    return {
      movementId,
      availableUnits: saldo - 1,
      duplicated: false,
      debt,
      patientId: plan.patient_id as string,
      unitValueMinor: BigInt(plan.unit_value_minor as string),
    };
  });

  if (resultado.duplicated || !resultado.debt) {
    return { movementId: resultado.movementId, availableUnits: resultado.availableUnits };
  }

  await chargePenalty(context, {
    sourceType: "plans.consumption_override",
    sourceId: resultado.movementId,
    patientId: resultado.patientId,
    amountMinor: resultado.unitValueMinor,
    currency: context.currency ?? "ARS",
    memo: "Consumo de plan sin saldo disponible (excepción autorizada)",
  });

  return {
    movementId: resultado.movementId,
    availableUnits: resultado.availableUnits,
    debtChargedMinor: resultado.unitValueMinor.toString(),
  };
}

/** Reversa de un consumo: un movimiento nuevo, el original queda intacto (PLN-05). */
export async function reverseConsumption(
  context: PlansContext,
  planId: string,
  movementId: string,
  input: { reason: string },
  restrictToOwner?: string,
): Promise<{ reversalId: string; availableUnits: number }> {
  assertReversalReason(input.reason);

  return withTenantTx(context, async (tx) => {
    const { rows: planRows } = await tx.query("SELECT * FROM plans.plan WHERE id = $1 FOR UPDATE", [
      planId,
    ]);
    const plan = planRows[0];
    if (!plan) throw new DomainError("NOT_FOUND", "el plan no existe", { planId });
    await assertPatientInCartera(context, plan.patient_id as string, restrictToOwner);

    const { rows: movRows } = await tx.query(
      "SELECT * FROM plans.plan_movement WHERE id = $1 AND plan_id = $2",
      [movementId, planId],
    );
    const movimiento = movRows[0];
    if (!movimiento) {
      throw new DomainError("NOT_FOUND", "el movimiento no existe", { movementId });
    }
    if (movimiento.kind !== "consumption") {
      throw new DomainError("VALIDATION_FAILED", "solo se puede revertir un consumo", {
        movementId,
      });
    }

    const yaRevertido = await tx.query(
      "SELECT id FROM plans.plan_movement WHERE reversal_of = $1",
      [movementId],
    );
    if (yaRevertido.rows[0]) {
      throw new DomainError("CONFLICT", "este consumo ya fue revertido", { movementId });
    }

    const reversalId = uuidv7();
    await tx.query(
      `INSERT INTO plans.plan_movement
         (tenant_id, id, plan_id, kind, units, reversal_of, reason, created_by)
       VALUES ($1,$2,$3,'reversal',$4,$5,$6,$7)`,
      [
        context.tenantId,
        reversalId,
        planId,
        -(movimiento.units as number),
        movementId,
        input.reason,
        context.userId ?? null,
      ],
    );

    const { rows: movimientos } = await tx.query(
      "SELECT units FROM plans.plan_movement WHERE plan_id = $1",
      [planId],
    );
    const availableUnits = balanceFromMovements(movimientos as MovementUnits[]);

    await publishEvent(
      tx,
      createEvent({
        type: "plans.plan.reversed",
        tenantId: context.tenantId,
        payload: { planId, movementId, reversalId, reason: input.reason },
      }),
    );

    return { reversalId, availableUnits };
  });
}

const EXPIRY_NOTICE_DAYS_BEFORE = 7;

/**
 * Vence por fecha los planes activos cuyo plazo ya pasó (PLN-07): el bloqueo de consumo
 * (`assertNotExpired`, por fecha) ya existía desde antes; lo que faltaba era el registro
 * explícito — `status` pasa a `'expired'` (reservado para esto desde `0002-plan-emitido.sql`),
 * con evento y bitácora — en vez de que la fecha vencida quede como el único rastro.
 */
export async function expirePlans(
  context: PlansContext,
): Promise<{ planId: string; patientId: string }[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE plans.plan
          SET status = 'expired', updated_at = now(), version = version + 1
        WHERE status = 'active' AND expires_at IS NOT NULL AND expires_at < now()
        RETURNING id, patient_id`,
    );
    for (const fila of rows) {
      await publishEvent(
        tx,
        createEvent({
          type: "plans.plan.expired",
          tenantId: context.tenantId,
          payload: { planId: fila.id, patientId: fila.patient_id },
        }),
      );
      await record(tx, context, {
        action: "plans.plan.expired",
        entityType: "plans.plan",
        entityId: fila.id,
        detail: { after: { status: "expired" } },
      });
    }
    return rows.map((fila: Record<string, unknown>) => ({
      planId: fila.id as string,
      patientId: fila.patient_id as string,
    }));
  });
}

/**
 * Aviso previo al vencimiento (PLN-07): un mensaje transaccional, una sola vez por plan
 * (`expiry_notice_sent_at`), solo si todavía quedan unidades sin consumir — un plan ya agotado
 * no necesita aviso de que además va a vencer.
 */
export async function sendExpiryNotices(
  context: PlansContext,
  daysBefore: number = EXPIRY_NOTICE_DAYS_BEFORE,
): Promise<{ planId: string; patientId: string; messageId: string }[]> {
  const candidatos = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.id, p.patient_id, p.expires_at,
              COALESCE((SELECT sum(m.units) FROM plans.plan_movement m WHERE m.plan_id = p.id), 0)
                AS available
         FROM plans.plan p
        WHERE p.status = 'active'
          AND p.expires_at IS NOT NULL
          AND p.expiry_notice_sent_at IS NULL
          AND p.expires_at <= now() + ($1 || ' days')::interval
          AND COALESCE((SELECT sum(m.units) FROM plans.plan_movement m WHERE m.plan_id = p.id), 0) > 0`,
      [daysBefore],
    );
    return rows as { id: string; patient_id: string; expires_at: string; available: number }[];
  });

  const resultado: { planId: string; patientId: string; messageId: string }[] = [];
  for (const plan of candidatos) {
    const vencimiento = new Date(plan.expires_at).toLocaleDateString("es-AR");
    const { messageId } = await enqueueMessage(context, {
      patientId: plan.patient_id,
      channel: "email",
      kind: "transactional",
      subject: "Tu plan está por vencer",
      body: `Tu plan vence el ${vencimiento} y todavía te quedan ${plan.available} sesión(es) sin usar.`,
    });
    await withTenantTx(context, async (tx) => {
      await tx.query("UPDATE plans.plan SET expiry_notice_sent_at = now() WHERE id = $1", [
        plan.id,
      ]);
    });
    resultado.push({ planId: plan.id, patientId: plan.patient_id, messageId });
  }
  return resultado;
}
