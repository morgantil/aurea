/**
 * Alta completa de un centro, en el momento.
 *
 * Antes el alta dejaba el negocio en «Creando» y dependía de que un worker consumiera un evento para
 * crear la sucursal; y **nadie creaba al administrador**, así que el centro quedaba inutilizable.
 *
 * Ahora el alta hace todo lo que un centro necesita para funcionar:
 *
 * 1. negocio y dirección;
 * 2. entidad legal y sucursal inicial;
 * 3. usuario administrador con una clave temporal que se muestra una sola vez;
 * 4. estado «Activo».
 *
 * Si algo falla, el negocio queda en «Falló» y se devuelve el motivo: es preferible un alta fallida
 * y visible que un centro a medio crear que nadie puede usar.
 */
import { createHash, randomBytes } from "node:crypto";
import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId } from "@aurea/kernel";
import { createUser } from "@aurea/module-iam";
import { provisionOrg } from "@aurea/module-org";
import { provisionTenant } from "./provision-tenant.ts";

export interface AltaCentroInput {
  name: string;
  subdomain: string;
  planId?: string;
  adminEmail: string;
  adminName: string;
  actorId: string;
  baseDomain?: string;
}

export interface AltaCentroResult {
  tenantId: string;
  host: string;
  status: "active";
  admin: { email: string; temporaryPassword: string };
}

/** Clave temporal legible pero que cumple la política: mayúscula, minúscula, número y símbolo. */
export function claveTemporal(): string {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(10);
  const cuerpo = [...bytes].map((byte) => alfabeto[byte % alfabeto.length]).join("");
  return `Aurea-${cuerpo}-9!`;
}

/** El registro de a quién se le entregó una clave temporal no guarda la clave, solo su huella. */
export function huellaClave(clave: string): string {
  return createHash("sha256").update(clave).digest("hex");
}

export async function provisionTenantComplete(input: AltaCentroInput): Promise<AltaCentroResult> {
  const base = await provisionTenant({
    name: input.name,
    subdomain: input.subdomain,
    ...(input.planId ? { planId: input.planId } : {}),
    ...(input.baseDomain ? { baseDomain: input.baseDomain } : {}),
  });

  const tenantId = base.tenantId as TenantId;
  const actorId = input.actorId as UserId;
  const clave = claveTemporal();

  try {
    await provisionOrg(tenantId, actorId, { name: input.name });
    await createUser(
      { tenantId, userId: actorId },
      { email: input.adminEmail, fullName: input.adminName, password: clave },
    );

    await withPlatformTx(async (tx) => {
      await tx.query("UPDATE platform.tenant SET status = 'active' WHERE id = $1", [tenantId]);
      await tx.query(
        `INSERT INTO platform.tenant_provisioning (tenant_id, admin_email, password_sha256, completed_at)
         VALUES ($1, $2, $3, now())`,
        [tenantId, input.adminEmail, huellaClave(clave)],
      );
    });
  } catch (error) {
    await withPlatformTx(async (tx) => {
      await tx.query("UPDATE platform.tenant SET status = 'failed' WHERE id = $1", [tenantId]);
    }).catch(() => undefined);

    throw new DomainError(
      "CONFLICT",
      `el negocio se creó pero no se pudo preparar: ${error instanceof Error ? error.message : String(error)}`,
      { tenantId: base.tenantId },
    );
  }

  return {
    tenantId: base.tenantId,
    host: base.host,
    status: "active",
    admin: { email: input.adminEmail, temporaryPassword: clave },
  };
}
