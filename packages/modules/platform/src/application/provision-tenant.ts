/**
 * Caso de uso: dar de alta un negocio.
 *
 * Todo ocurre en una transacción: negocio, ruta y evento. Si algo falla, no queda un negocio
 * a medio crear ni una ruta huérfana apuntando a la nada.
 */

import { publishEvent, type Tx, withPlatformTx } from "@aurea/db";
import { createEvent, DomainError, type DomainEvent, type TenantId, uuidv7 } from "@aurea/kernel";
import { assertSubdomain, hostFor } from "../domain/tenant.ts";

export interface ProvisionTenantInput {
  name: string;
  subdomain: string;
  planId?: string;
  baseDomain?: string;
}

export interface ProvisionTenantResult {
  tenantId: TenantId;
  host: string;
  status: "provisioning";
  event: DomainEvent;
}

export async function reservedSubdomains(tx: Tx): Promise<string[]> {
  const { rows } = await tx.query("SELECT name FROM platform.reserved_subdomain");
  return rows.map((row: { name: string }) => row.name);
}

/**
 * Crea el negocio, reserva el subdominio y emite `platform.tenant.provisioned`.
 *
 * La entidad legal, la sucursal, el administrador y las semillas del pack los crean los
 * consumidores del evento (pasos 0.6, 0.7 y 0.12). Acá solo se deja el contrato.
 */
export async function provisionTenant(input: ProvisionTenantInput): Promise<ProvisionTenantResult> {
  const baseDomain = input.baseDomain ?? process.env.BASE_DOMAIN ?? "aurea.app";
  const host = hostFor(input.subdomain, baseDomain);

  return withPlatformTx(async (tx) => {
    assertSubdomain(input.subdomain, await reservedSubdomains(tx));

    const existing = await tx.query("SELECT 1 FROM platform.tenant_route WHERE host = $1", [host]);
    if ((existing.rowCount ?? 0) > 0) {
      throw new DomainError("CONFLICT", `el subdominio "${input.subdomain}" ya está en uso`, {
        subdomain: input.subdomain,
        host,
      });
    }

    const tenantId = uuidv7() as TenantId;

    await tx.query(
      `INSERT INTO platform.tenant (id, name, status, plan_id)
       VALUES ($1, $2, 'provisioning', $3)`,
      [tenantId, input.name, input.planId ?? null],
    );

    await tx.query(
      `INSERT INTO platform.tenant_route (id, tenant_id, host, kind)
       VALUES ($1, $2, $3, 'subdomain')`,
      [uuidv7(), tenantId, host],
    );

    const event = createEvent({
      type: "platform.tenant.provisioned",
      tenantId,
      payload: { tenantId, name: input.name, subdomain: input.subdomain, host },
    });
    await publishEvent(tx, event);

    return { tenantId, host, status: "provisioning" as const, event };
  });
}
