/**
 * Casos de uso de membresías (RET-07).
 *
 * El nivel actual nunca se guarda en una columna aparte: siempre es la fila más reciente de
 * `engagement.membership_history`, que es de solo inserción. Se recalcula contra el saldo de
 * puntos de fidelización de `RET-06` — no inventa una métrica nueva.
 */
import { type Tx, withTenantTx } from "@aurea/db";
import { uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  assertMinPoints,
  assertTierName,
  type MembershipTier,
  pickTier,
} from "../domain/membership.ts";
import type { EngagementContext } from "./segment.ts";

export interface CreateMembershipTierInput {
  name: string;
  minPoints: number;
  benefits?: string;
}

export async function createMembershipTier(
  context: EngagementContext,
  input: CreateMembershipTierInput,
): Promise<{ tierId: string }> {
  assertTierName(input.name);
  assertMinPoints(input.minPoints);

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO engagement.membership_tier (tenant_id, id, name, min_points, benefits, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.minPoints,
        input.benefits ?? null,
        context.userId ?? null,
      ],
    );
    return { tierId: id };
  });
}

export interface MembershipTierSummary extends MembershipTier {
  benefits: string | null;
  active: boolean;
}

export async function listMembershipTiers(
  context: EngagementContext,
): Promise<MembershipTierSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, min_points, benefits, active
         FROM engagement.membership_tier WHERE active ORDER BY min_points`,
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      name: r.name as string,
      minPoints: r.min_points as number,
      benefits: r.benefits as string | null,
      active: r.active as boolean,
    }));
  });
}

async function saldoDePuntos(tx: Tx, patientId: string): Promise<number> {
  const { rows } = await tx.query(
    "SELECT COALESCE(sum(points), 0)::int AS saldo FROM engagement.loyalty_movement WHERE patient_id = $1",
    [patientId],
  );
  return rows[0].saldo as number;
}

interface FilaHistorial {
  tier_id: string | null;
  tier_name: string | null;
}

async function nivelActual(tx: Tx, patientId: string): Promise<FilaHistorial> {
  const { rows } = await tx.query(
    `SELECT h.new_tier_id AS tier_id, t.name AS tier_name
       FROM engagement.membership_history h
       LEFT JOIN engagement.membership_tier t ON t.id = h.new_tier_id
      WHERE h.patient_id = $1
      ORDER BY h.changed_at DESC LIMIT 1`,
    [patientId],
  );
  return rows[0] ?? { tier_id: null, tier_name: null };
}

export interface MembershipStatus {
  patientId: string;
  balance: number;
  tierId: string | null;
  tierName: string | null;
}

export async function membershipStatus(
  context: EngagementContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<MembershipStatus> {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const balance = await saldoDePuntos(tx, patientId);
    const actual = await nivelActual(tx, patientId);
    return { patientId, balance, tierId: actual.tier_id, tierName: actual.tier_name };
  });
}

/**
 * Recalcula el nivel contra el saldo actual. Solo agrega una fila de historial si el nivel
 * resultante es distinto del actual — un recálculo que no cambia nada no ensucia el historial.
 */
export async function recalculateMembership(
  context: EngagementContext,
  patientId: string,
  restrictToOwner?: string,
): Promise<{ changed: boolean; tierId: string | null; tierName: string | null; balance: number }> {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const balance = await saldoDePuntos(tx, patientId);

    const { rows: nivelesRows } = await tx.query(
      "SELECT id, name, min_points FROM engagement.membership_tier WHERE active",
    );
    const niveles: (MembershipTier & { name: string })[] = nivelesRows.map(
      (r: Record<string, unknown>) => ({
        id: r.id as string,
        name: r.name as string,
        minPoints: r.min_points as number,
      }),
    );
    const elegido = pickTier(niveles, balance);

    const actual = await nivelActual(tx, patientId);
    const tierIdActual = actual.tier_id;
    const tierIdElegido = elegido?.id ?? null;

    if (tierIdElegido === tierIdActual) {
      return { changed: false, tierId: tierIdActual, tierName: actual.tier_name, balance };
    }

    await tx.query(
      `INSERT INTO engagement.membership_history
         (tenant_id, id, patient_id, previous_tier_id, new_tier_id, balance_at_change, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        uuidv7(),
        patientId,
        tierIdActual,
        tierIdElegido,
        balance,
        `recalculado contra un saldo de ${balance} puntos`,
        context.userId ?? null,
      ],
    );

    return { changed: true, tierId: tierIdElegido, tierName: elegido?.name ?? null, balance };
  });
}

export interface MembershipHistoryEntry {
  id: string;
  previousTierId: string | null;
  newTierId: string | null;
  balanceAtChange: number;
  reason: string;
  changedAt: string;
}

export async function membershipHistory(
  context: EngagementContext,
  patientId: string,
  limit = 50,
  restrictToOwner?: string,
): Promise<MembershipHistoryEntry[]> {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, previous_tier_id, new_tier_id, balance_at_change, reason, changed_at
         FROM engagement.membership_history WHERE patient_id = $1
        ORDER BY changed_at ASC LIMIT $2`,
      [patientId, Math.min(limit, 200)],
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      previousTierId: r.previous_tier_id as string | null,
      newTierId: r.new_tier_id as string | null,
      balanceAtChange: r.balance_at_change as number,
      reason: r.reason as string,
      changedAt: new Date(r.changed_at as string).toISOString(),
    }));
  });
}
