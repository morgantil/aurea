/**
 * Política de cancelación por negocio y por servicio (AGE-15, HU-091).
 *
 * Mismo criterio que `payments.deposit_policy` (COB-03): una política general o puntual por
 * servicio, activar una nueva desactiva la anterior del mismo alcance, la puntual gana.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";

interface CancellationPolicyContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface CancellationPolicySummary {
  id: string;
  serviceId: string | null;
  minimumNoticeHours: number;
  penaltyMinor: string;
  active: boolean;
  createdAt: string;
}

export async function setCancellationPolicy(
  context: CancellationPolicyContext,
  input: { minimumNoticeHours: number; penaltyMinor: bigint; serviceId?: string },
): Promise<{ id: string }> {
  if (input.minimumNoticeHours < 0) {
    throw new DomainError("VALIDATION_FAILED", "el plazo mínimo no puede ser negativo");
  }
  if (input.penaltyMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "la penalidad debe ser mayor que cero");
  }

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `UPDATE scheduling.cancellation_policy
          SET active = false, updated_at = now(), version = version + 1
        WHERE active
          AND ((service_id IS NULL AND $1::uuid IS NULL) OR service_id = $1)`,
      [input.serviceId ?? null],
    );

    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.cancellation_policy
         (tenant_id, id, service_id, minimum_notice_hours, penalty_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.serviceId ?? null,
        input.minimumNoticeHours,
        input.penaltyMinor,
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

export async function listCancellationPolicies(
  context: CancellationPolicyContext,
): Promise<CancellationPolicySummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, service_id, minimum_notice_hours, penalty_minor, active, created_at
         FROM scheduling.cancellation_policy
        ORDER BY created_at DESC`,
    );
    return rows.map((fila: Record<string, unknown>) => ({
      id: fila.id as string,
      serviceId: (fila.service_id as string | null) ?? null,
      minimumNoticeHours: fila.minimum_notice_hours as number,
      penaltyMinor: String(fila.penalty_minor),
      active: fila.active as boolean,
      createdAt: (fila.created_at as Date).toISOString(),
    }));
  });
}

export async function deactivateCancellationPolicy(
  context: CancellationPolicyContext,
  id: string,
): Promise<{ id: string; active: false }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      "UPDATE scheduling.cancellation_policy SET active = false, updated_at = now(), version = version + 1 WHERE id = $1",
      [id],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la política no existe", { id });
    return { id, active: false as const };
  });
}

/** La política vigente para ese servicio: la puntual si existe, si no la general. `null` = sin política. */
export async function resolveCancellationPolicy(
  context: CancellationPolicyContext,
  serviceId: string,
): Promise<{ minimumNoticeHours: number; penaltyMinor: bigint } | null> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT minimum_notice_hours, penalty_minor
         FROM scheduling.cancellation_policy
        WHERE active AND (service_id = $1 OR service_id IS NULL)
        ORDER BY service_id NULLS LAST
        LIMIT 1`,
      [serviceId],
    );
    const fila = rows[0];
    if (!fila) return null;
    return {
      minimumNoticeHours: fila.minimum_notice_hours as number,
      penaltyMinor: BigInt(fila.penalty_minor as string),
    };
  });
}
