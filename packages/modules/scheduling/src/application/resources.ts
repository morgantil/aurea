/**
 * Alta y listado de recursos de agenda (AGE-04, HU-049).
 *
 * La tabla existía desde el principio y ya se podía *referenciar* al agendar (`resourceId`/
 * `resourceIds`), pero no había ninguna ruta para darlos de alta ni listarlos — el mismo hueco
 * que ya se había cerrado para profesionales en `HU-025`.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import type { SchedulingContext } from "./appointment.ts";

export type ResourceKind = "room" | "equipment" | "chair";
export const RESOURCE_KINDS: ResourceKind[] = ["room", "equipment", "chair"];

export async function createResource(
  context: SchedulingContext,
  input: { branchId: string; name: string; kind?: ResourceKind },
): Promise<{ resourceId: string }> {
  const nombre = input.name?.trim() ?? "";
  if (!nombre) {
    throw new DomainError("VALIDATION_FAILED", "el recurso necesita un nombre");
  }
  if (!input.branchId) {
    throw new DomainError("VALIDATION_FAILED", "el recurso necesita una sucursal");
  }
  const tipo = input.kind ?? "room";
  if (!RESOURCE_KINDS.includes(tipo)) {
    throw new DomainError("VALIDATION_FAILED", "tipo de recurso inválido", {
      kind: tipo,
      permitidos: RESOURCE_KINDS,
    });
  }

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO scheduling.resource (tenant_id, id, branch_id, name, kind, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [context.tenantId, id, input.branchId, nombre, tipo, context.userId ?? null],
    );
    return { resourceId: id };
  });
}

export async function listResources(context: SchedulingContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, kind, active FROM scheduling.resource
        WHERE branch_id = $1 AND active ORDER BY name`,
      [branchId],
    );
    return rows;
  });
}
