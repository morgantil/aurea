/**
 * Resolución del negocio por host.
 *
 * Cada solicitud trae un host; de ahí sale el negocio. Un negocio suspendido o cerrado no
 * atiende: se rechaza antes de tocar cualquier dato suyo.
 */

import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId } from "@aurea/kernel";
import { acceptsRequests, isWritable, type TenantStatus } from "../domain/tenant.ts";

export interface ResolvedTenant {
  tenantId: TenantId;
  name: string;
  status: TenantStatus;
  writable: boolean;
}

const CACHE_TTL_MS = 30_000;
const cache = new Map<string, { value: ResolvedTenant; expiresAt: number }>();

export function clearTenantCache(): void {
  cache.clear();
}

/**
 * Devuelve el negocio del host, o lanza:
 * - `NOT_FOUND` si el host no está registrado,
 * - `FORBIDDEN` si el negocio está suspendido o cerrado.
 */
export async function resolveTenantByHost(host: string): Promise<ResolvedTenant> {
  const cached = cache.get(host);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const row = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT t.id, t.name, t.status
         FROM platform.tenant_route r
         JOIN platform.tenant t ON t.id = r.tenant_id
        WHERE r.host = $1`,
      [host],
    );
    return rows[0];
  });

  if (!row) {
    throw new DomainError("NOT_FOUND", `no hay negocio para el host ${host}`, { host });
  }

  const status = row.status as TenantStatus;
  if (!acceptsRequests(status)) {
    throw new DomainError("FORBIDDEN", `el negocio está ${status}`, { host, status });
  }

  const value: ResolvedTenant = {
    tenantId: row.id as TenantId,
    name: row.name,
    status,
    writable: isWritable(status),
  };

  cache.set(host, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/** Cambia el estado del negocio validando la transición. */
export async function changeTenantStatus(tenantId: string, next: TenantStatus): Promise<void> {
  const { assertTransition } = await import("../domain/tenant.ts");
  await withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT status FROM platform.tenant WHERE id = $1", [tenantId]);
    const current = rows[0]?.status as TenantStatus | undefined;
    if (!current) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });
    assertTransition(current, next);
    await tx.query(
      "UPDATE platform.tenant SET status = $2, updated_at = now(), version = version + 1 WHERE id = $1",
      [tenantId, next],
    );
  });
  clearTenantCache();
}

/**
 * Negocios que aceptan trabajo (RET, HU-038): recorridos uno por uno desde el worker para una
 * tarea programada que necesita scopearse por tenant, como `withTenantTx` exige.
 */
export async function listActiveTenantIds(): Promise<string[]> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT id FROM platform.tenant WHERE status IN ('active', 'read_only', 'closing')",
    );
    return rows.map((row: { id: string }) => row.id);
  });
}
