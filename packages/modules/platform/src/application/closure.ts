/**
 * Cierre de cuenta con período de gracia (PLT-11, HU-037).
 *
 * Cerrar nunca es inmediato: pasa a "closing" con una fecha futura. Cancelar antes de esa fecha
 * vuelve a "active". Lo que cumple el cierre de verdad es `finalizeClosures`, pensado para
 * correr periódicamente desde el worker — no desde una request HTTP.
 */
import { withPlatformTx } from "@aurea/db";
import { DomainError } from "@aurea/kernel";
import { assertTransition, type TenantStatus } from "../domain/tenant.ts";
import { clearTenantCache } from "./resolve-tenant.ts";

const DEFAULT_GRACE_DAYS = 30;

export async function requestClosure(
  tenantId: string,
  graceDaysInput?: number,
): Promise<{ tenantId: string; status: "closing"; closesAt: string }> {
  const graceDays = graceDaysInput ?? DEFAULT_GRACE_DAYS;
  if (!Number.isInteger(graceDays) || graceDays < 0) {
    throw new DomainError("VALIDATION_FAILED", "graceDays debe ser un entero igual o mayor a 0");
  }
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT status FROM platform.tenant WHERE id = $1", [tenantId]);
    const current = rows[0]?.status as TenantStatus | undefined;
    if (!current) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });
    assertTransition(current, "closing");

    const { rows: actualizado } = await tx.query(
      `UPDATE platform.tenant
          SET status = 'closing', closure_requested_at = now(),
              closes_at = now() + ($2 || ' days')::interval,
              updated_at = now(), version = version + 1
        WHERE id = $1
        RETURNING closes_at`,
      [tenantId, graceDays],
    );
    clearTenantCache();
    return {
      tenantId,
      status: "closing" as const,
      closesAt: (actualizado[0].closes_at as Date).toISOString(),
    };
  });
}

export async function cancelClosure(
  tenantId: string,
): Promise<{ tenantId: string; status: "active" }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT status FROM platform.tenant WHERE id = $1", [tenantId]);
    const current = rows[0]?.status as TenantStatus | undefined;
    if (!current) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });
    assertTransition(current, "active");

    await tx.query(
      `UPDATE platform.tenant
          SET status = 'active', closure_requested_at = NULL, closes_at = NULL,
              updated_at = now(), version = version + 1
        WHERE id = $1`,
      [tenantId],
    );
    clearTenantCache();
    return { tenantId, status: "active" as const };
  });
}

/**
 * Cumple los cierres cuyo plazo ya pasó. Pensada para un trabajo programado (worker), no para
 * una request: nadie pide "cerrame ya", el plazo se cumple solo.
 */
export async function finalizeClosures(): Promise<{ closed: string[] }> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `UPDATE platform.tenant
          SET status = 'closed', updated_at = now(), version = version + 1
        WHERE status = 'closing' AND closes_at <= now()
        RETURNING id`,
    );
    if (rows.length > 0) clearTenantCache();
    return { closed: rows.map((row: { id: string }) => row.id) };
  });
}
