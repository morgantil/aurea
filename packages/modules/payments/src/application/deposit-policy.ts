/**
 * Política de seña por negocio y por servicio (`COB-03`, `HU-063`).
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";

interface PaymentsContext {
  tenantId: TenantId;
  userId?: UserId;
}

export interface DepositPolicySummary {
  id: string;
  serviceId: string | null;
  amountMinor: string;
  active: boolean;
  createdAt: string;
}

/** Igual criterio que `saveGatewayCredential`: activar una nueva desactiva la anterior del mismo alcance. */
export async function setDepositPolicy(
  context: PaymentsContext,
  input: { amountMinor: bigint; serviceId?: string },
): Promise<{ id: string }> {
  if (input.amountMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el importe de la seña debe ser mayor que cero");
  }

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `UPDATE payments.deposit_policy
          SET active = false, updated_at = now(), version = version + 1
        WHERE active
          AND ((service_id IS NULL AND $1::uuid IS NULL) OR service_id = $1)`,
      [input.serviceId ?? null],
    );

    const id = uuidv7();
    await tx.query(
      `INSERT INTO payments.deposit_policy (tenant_id, id, service_id, amount_minor, created_by)
       VALUES ($1,$2,$3,$4,$5)`,
      [context.tenantId, id, input.serviceId ?? null, input.amountMinor, context.userId ?? null],
    );
    return { id };
  });
}

export async function listDepositPolicies(
  context: PaymentsContext,
): Promise<DepositPolicySummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, service_id, amount_minor, active, created_at
         FROM payments.deposit_policy
        ORDER BY created_at DESC`,
    );
    return rows.map((fila: Record<string, unknown>) => ({
      id: fila.id as string,
      serviceId: (fila.service_id as string | null) ?? null,
      amountMinor: String(fila.amount_minor),
      active: fila.active as boolean,
      createdAt: (fila.created_at as Date).toISOString(),
    }));
  });
}

export async function deactivateDepositPolicy(
  context: PaymentsContext,
  id: string,
): Promise<{ id: string; active: false }> {
  return withTenantTx(context, async (tx) => {
    const { rowCount } = await tx.query(
      "UPDATE payments.deposit_policy SET active = false, updated_at = now(), version = version + 1 WHERE id = $1",
      [id],
    );
    if (!rowCount) throw new DomainError("NOT_FOUND", "la política no existe", { id });
    return { id, active: false as const };
  });
}

/** El importe de seña para ese servicio: la política puntual si existe, si no la general. `null` = no se requiere seña. */
export async function resolveDepositAmount(
  context: PaymentsContext,
  serviceId: string,
): Promise<bigint | null> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT amount_minor
         FROM payments.deposit_policy
        WHERE active AND (service_id = $1 OR service_id IS NULL)
        ORDER BY service_id NULLS LAST
        LIMIT 1`,
      [serviceId],
    );
    const fila = rows[0];
    return fila ? BigInt(fila.amount_minor as string) : null;
  });
}
