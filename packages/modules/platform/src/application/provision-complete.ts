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
import { withPlatformTx, withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId } from "@aurea/kernel";
import { bootstrapAdmin, createUser, seedDefaultRoles } from "@aurea/module-iam";
import { provisionOrg } from "@aurea/module-org";
import { provisionTenant } from "./provision-tenant.ts";
import { tablasDeNegocio } from "./tenant-tables.ts";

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
    const { userId } = await createUser(
      { tenantId, userId: actorId },
      { email: input.adminEmail, fullName: input.adminName, password: clave },
    );
    // sin esto el administrador puede entrar pero no puede hacer nada: es el mismo paso que
    // /v1/iam/users hace para el primer usuario de un negocio (ver `isFirst` en sus rutas).
    await bootstrapAdmin({ tenantId, userId: actorId }, userId);
    await seedDefaultRoles({ tenantId, userId: actorId });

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

/**
 * Cancela un alta que quedó en «Falló»: borra lo que llegó a crearse (entidad legal, sucursal,
 * administrador) y el negocio mismo, para que el subdominio quede libre y se pueda volver a
 * intentar desde cero con «Nuevo centro».
 *
 * Deliberadamente no hay un «reintentar en el lugar»: un alta fallida nunca se trata como «casi
 * lista» — repetirla entera es más simple y más seguro que adivinar qué paso quedó a medias.
 *
 * Las tablas a borrar se descubren por catálogo (igual que la exportación de `HU-037`), así que
 * un módulo nuevo que agregue algo con `tenant_id` entra solo. Algunas (auditoría, eventos, el
 * libro mayor) son de solo inserción a propósito y ni `aurea_app` puede borrar de ahí — en un
 * alta que nunca llegó a activarse no deberían tener ninguna fila de este tenant, así que cada
 * intento fallido se verifica con un `SELECT count(*)`: si de verdad está vacía, no es un error,
 * es la regla cumpliendo su trabajo. Cada tabla corre bajo su propio `SAVEPOINT` para que la
 * que no se puede borrar no eche a perder la transacción entera.
 */
export async function cancelarAlta(tenantId: string): Promise<{ tenantId: string }> {
  const estado = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT status FROM platform.tenant WHERE id = $1", [tenantId]);
    return rows[0]?.status as string | undefined;
  });
  if (!estado) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });
  if (estado !== "failed") {
    throw new DomainError("PRECONDITION_FAILED", "solo se puede cancelar un alta que falló", {
      status: estado,
    });
  }

  const tablas = await withPlatformTx((tx) => tablasDeNegocio(tx));
  await withTenantTx({ tenantId: tenantId as TenantId }, async (tx) => {
    const sinLimpiar: string[] = [];
    for (const { schema, table } of tablas) {
      await tx.query("SAVEPOINT antes_de_la_tabla");
      try {
        // los nombres vienen del catálogo de Postgres, no de quien llama.
        await tx.query(`DELETE FROM ${schema}.${table} WHERE tenant_id = $1`, [tenantId]);
        await tx.query("RELEASE SAVEPOINT antes_de_la_tabla");
      } catch {
        await tx.query("ROLLBACK TO SAVEPOINT antes_de_la_tabla");
        const { rows } = await tx.query(
          `SELECT count(*)::int AS n FROM ${schema}.${table} WHERE tenant_id = $1`,
          [tenantId],
        );
        if (Number(rows[0]?.n ?? 0) > 0) sinLimpiar.push(`${schema}.${table}`);
      }
    }
    if (sinLimpiar.length > 0) {
      throw new DomainError("INTERNAL", `no se pudo limpiar: ${sinLimpiar.join(", ")}`);
    }
  });

  // tenant_route, tenant_module y tenant_provisioning referencian al tenant con ON DELETE CASCADE:
  // no hace falta borrarlos a mano (y tenant_provisioning ni siquiera tiene permiso de DELETE
  // para este rol — a propósito, es un registro de quién recibió una clave, no se edita).
  await withPlatformTx(async (tx) => {
    await tx.query("DELETE FROM platform.tenant WHERE id = $1", [tenantId]);
  });

  return { tenantId };
}
