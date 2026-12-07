/**
 * Casos de uso de puntos de fidelización (RET-06).
 *
 * El saldo nunca se guarda: siempre es `sum(points)` sobre `engagement.loyalty_movement`, que es
 * de solo inserción (ni esta capa, ni nadie con acceso directo a la base, puede corregirlo a
 * mano — el `UPDATE` ni siquiera está otorgado en la migración).
 */
import { type Tx, withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  assertConcept,
  assertKind,
  assertPoints,
  assertRuleApplicable,
  assertSufficientBalance,
  type LoyaltyRule,
  type LoyaltyRuleKind,
} from "../domain/loyalty.ts";
import type { EngagementContext } from "./segment.ts";

export interface CreateLoyaltyRuleInput {
  concept: string;
  kind: string;
  points: number;
  validFrom?: string;
  validUntil?: string;
}

export async function createLoyaltyRule(
  context: EngagementContext,
  input: CreateLoyaltyRuleInput,
): Promise<{ ruleId: string }> {
  assertConcept(input.concept);
  assertKind(input.kind);
  assertPoints(input.points);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO engagement.loyalty_rule
         (tenant_id, id, concept, kind, points, valid_from, valid_until, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.concept.trim(),
        input.kind,
        input.points,
        input.validFrom ?? null,
        input.validUntil ?? null,
        context.userId ?? null,
      ],
    );
    return { ruleId: id };
  });
}

export interface LoyaltyRuleSummary extends LoyaltyRule {
  concept: string;
}

export async function listLoyaltyRules(context: EngagementContext): Promise<LoyaltyRuleSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, concept, kind, points, active, valid_from, valid_until
         FROM engagement.loyalty_rule ORDER BY created_at DESC`,
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      concept: r.concept as string,
      kind: r.kind as LoyaltyRuleKind,
      points: r.points as number,
      active: r.active as boolean,
      validFrom: r.valid_from ? new Date(r.valid_from as string).toISOString() : null,
      validUntil: r.valid_until ? new Date(r.valid_until as string).toISOString() : null,
    }));
  });
}

async function saldoActual(tx: Tx, patientId: string): Promise<number> {
  const { rows } = await tx.query(
    "SELECT COALESCE(sum(points), 0)::int AS saldo FROM engagement.loyalty_movement WHERE patient_id = $1",
    [patientId],
  );
  return rows[0].saldo as number;
}

/**
 * Aplica una regla a un cliente: rechaza fuera de vigencia, o si es de canje y no hay saldo.
 * Genera un movimiento con signo — positivo si acumula, negativo si canjea.
 */
export async function applyLoyaltyRule(
  context: EngagementContext,
  input: { patientId: string; ruleId: string; reference?: string },
  restrictToOwner?: string,
): Promise<{ movementId: string; points: number; balance: number }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, concept, kind, points, active, valid_from, valid_until
         FROM engagement.loyalty_rule WHERE id = $1`,
      [input.ruleId],
    );
    const fila = rows[0];
    if (!fila) {
      throw new DomainError("NOT_FOUND", "la regla no existe", { ruleId: input.ruleId });
    }
    const regla: LoyaltyRule = {
      id: fila.id,
      kind: fila.kind,
      points: fila.points,
      active: fila.active,
      validFrom: fila.valid_from ? new Date(fila.valid_from).toISOString() : null,
      validUntil: fila.valid_until ? new Date(fila.valid_until).toISOString() : null,
    };
    assertRuleApplicable(regla);

    const saldo = await saldoActual(tx, input.patientId);
    const signo = regla.kind === "earn" ? 1 : -1;
    if (regla.kind === "redeem") {
      assertSufficientBalance(saldo, regla.points);
    }

    const movementId = uuidv7();
    await tx.query(
      `INSERT INTO engagement.loyalty_movement
         (tenant_id, id, patient_id, rule_id, concept, points, reference, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        movementId,
        input.patientId,
        regla.id,
        fila.concept,
        signo * regla.points,
        input.reference ?? null,
        context.userId ?? null,
      ],
    );

    return { movementId, points: signo * regla.points, balance: saldo + signo * regla.points };
  });
}

export async function loyaltyBalance(
  context: EngagementContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<{ patientId: string; balance: number }> {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const balance = await saldoActual(tx, patientId);
    return { patientId, balance };
  });
}

export interface LoyaltyMovement {
  id: string;
  concept: string;
  points: number;
  reference: string | null;
  createdAt: string;
}

export async function loyaltyMovements(
  context: EngagementContext,
  patientId: string,
  limit = 50,
  restrictToOwner?: string,
): Promise<LoyaltyMovement[]> {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, concept, points, reference, created_at
         FROM engagement.loyalty_movement WHERE patient_id = $1
        ORDER BY created_at DESC LIMIT $2`,
      [patientId, Math.min(limit, 200)],
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      concept: r.concept as string,
      points: r.points as number,
      reference: r.reference as string | null,
      createdAt: new Date(r.created_at as string).toISOString(),
    }));
  });
}
