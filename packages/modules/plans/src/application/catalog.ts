/**
 * Catálogo de planes (PLN-01). Definición tenant-wide, sin alcance de cartera — un plan del
 * catálogo es una definición compartida, igual que un servicio de `catalog`.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import type { PlansContext } from "./plan.ts";

export interface PlanDefinitionInput {
  name: string;
  totalUnits: number;
  validityDays?: number;
  branchIds?: string[];
  allowsTransfer?: boolean;
  unitValueMinor?: bigint;
}

export interface PlanDefinitionSummary {
  id: string;
  name: string;
  totalUnits: number;
  validityDays: number | null;
  branchIds: string[] | null;
  allowsTransfer: boolean;
  unitValueMinor: string;
  active: boolean;
}

function mapDefinition(row: Record<string, unknown>): PlanDefinitionSummary {
  return {
    id: row.id as string,
    name: row.name as string,
    totalUnits: row.total_units as number,
    validityDays: (row.validity_days as number | null) ?? null,
    branchIds: (row.branch_ids as string[] | null) ?? null,
    allowsTransfer: row.allows_transfer as boolean,
    unitValueMinor: String(row.unit_value_minor),
    active: row.active as boolean,
  };
}

function assertDefinitionInput(input: { name?: string; totalUnits?: number }): void {
  if (!input.name?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "el nombre es obligatorio");
  }
  if (
    input.totalUnits === undefined ||
    !Number.isInteger(input.totalUnits) ||
    input.totalUnits <= 0
  ) {
    throw new DomainError("VALIDATION_FAILED", "totalUnits debe ser un entero mayor que cero");
  }
}

export async function createPlanDefinition(
  context: PlansContext,
  input: PlanDefinitionInput,
): Promise<PlanDefinitionSummary> {
  assertDefinitionInput(input);
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    const { rows } = await tx.query(
      `INSERT INTO plans.plan_definition
         (tenant_id, id, name, total_units, validity_days, branch_ids, allows_transfer,
          unit_value_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        context.tenantId,
        id,
        input.name,
        input.totalUnits,
        input.validityDays ?? null,
        input.branchIds ?? null,
        input.allowsTransfer ?? false,
        input.unitValueMinor ?? 0n,
        context.userId ?? null,
      ],
    );
    return mapDefinition(rows[0]);
  });
}

export async function updatePlanDefinition(
  context: PlansContext,
  id: string,
  patch: Partial<PlanDefinitionInput> & { active?: boolean },
): Promise<PlanDefinitionSummary> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT * FROM plans.plan_definition WHERE id = $1 FOR UPDATE",
      [id],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el plan del catálogo no existe", { id });

    const name = patch.name ?? (fila.name as string);
    const totalUnits = patch.totalUnits ?? (fila.total_units as number);
    assertDefinitionInput({ name, totalUnits });

    const validityDays = patch.validityDays !== undefined ? patch.validityDays : fila.validity_days;
    const branchIds = patch.branchIds !== undefined ? patch.branchIds : fila.branch_ids;
    const allowsTransfer = patch.allowsTransfer ?? (fila.allows_transfer as boolean);
    const unitValueMinor = patch.unitValueMinor ?? BigInt(fila.unit_value_minor as string);
    const active = patch.active ?? (fila.active as boolean);

    const { rows: actualizada } = await tx.query(
      `UPDATE plans.plan_definition
          SET name = $2, total_units = $3, validity_days = $4, branch_ids = $5,
              allows_transfer = $6, unit_value_minor = $7, active = $8,
              updated_at = now(), updated_by = $9, version = version + 1
        WHERE id = $1
        RETURNING *`,
      [
        id,
        name,
        totalUnits,
        validityDays,
        branchIds,
        allowsTransfer,
        unitValueMinor,
        active,
        context.userId ?? null,
      ],
    );
    return mapDefinition(actualizada[0]);
  });
}

export async function listPlanDefinitions(context: PlansContext): Promise<PlanDefinitionSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT * FROM plans.plan_definition ORDER BY name");
    return rows.map(mapDefinition);
  });
}
