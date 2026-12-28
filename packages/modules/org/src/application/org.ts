/**
 * Casos de uso de organización.
 *
 * Siempre dentro de `withTenantTx`: el contexto fija el negocio y RLS hace el resto.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertCanAdd } from "@aurea/module-billing";
import { hasFutureAppointments } from "@aurea/module-scheduling";
import {
  assertBranchInput,
  assertCanDeactivateBranch,
  assertCanDeleteBranch,
  assertHolidayInput,
  assertSettingValue,
  type BranchInput,
  certificateStatus,
  resolveSetting,
  resolveTerminology,
  type ScopeType,
  type SettingRow,
} from "../domain/org.ts";

export interface OrgContext {
  tenantId: TenantId;
  userId: UserId;
}

const WHOLE_TENANT = "00000000-0000-0000-0000-000000000000";

/** Días de aviso previo al vencimiento del certificado fiscal (COB-08) — mismo criterio de
 * valor por defecto que ya usa `inventory.lot.notice_days`. */
const CERTIFICATE_NOTICE_DAYS = 30;

// ---------------------------------------------------------------- entidades legales

export interface LegalEntityInput {
  legalName: string;
  taxId: string;
  taxCondition: string;
  address?: string;
}

export async function createLegalEntity(
  context: OrgContext,
  input: LegalEntityInput,
): Promise<{ id: string }> {
  if (!input.legalName?.trim() || !input.taxId?.trim() || !input.taxCondition?.trim()) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "razón social, identificación fiscal y condición son obligatorios",
    );
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO app.legal_entity (tenant_id, id, legal_name, tax_id, tax_condition, address, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        context.tenantId,
        id,
        input.legalName,
        input.taxId,
        input.taxCondition,
        input.address ?? null,
        context.userId,
      ],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "org.legal_entity.created",
        tenantId: context.tenantId,
        payload: { legalEntityId: id, legalName: input.legalName, taxId: input.taxId },
      }),
    );
    return { id };
  });
}

export async function listLegalEntities(context: OrgContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, legal_name, tax_id, tax_condition, address, active,
              certificate_expires_at::text AS certificate_expires_at
         FROM app.legal_entity ORDER BY legal_name`,
    );
    return rows.map((fila: { certificate_expires_at: string | null }) => ({
      ...fila,
      certificate_status: certificateStatus(fila.certificate_expires_at, CERTIFICATE_NOTICE_DAYS),
    }));
  });
}

/**
 * Configura el vencimiento del certificado fiscal de una entidad legal (COB-08, HU-120).
 * `userId` opcional en el contexto, igual que `nextSequenceValue`: no hace falta un usuario para
 * leer o resolver configuración, solo para las acciones que de verdad lo auditan.
 */
export async function setCertificateExpiry(
  context: { tenantId: TenantId; userId?: UserId },
  legalEntityId: string,
  expiresAt: string,
): Promise<void> {
  return withTenantTx(context, async (tx) => {
    const resultado = await tx.query(
      `UPDATE app.legal_entity
          SET certificate_expires_at = $2::date, updated_at = now(), version = version + 1
        WHERE id = $1`,
      [legalEntityId, expiresAt],
    );
    if (resultado.rowCount === 0) {
      throw new DomainError("NOT_FOUND", "la entidad legal no existe", { legalEntityId });
    }
  });
}

/**
 * Entidad legal y punto de venta de una sucursal, con el estado del certificado ya resuelto —
 * lectura puntual para quien va a emitir un comprobante (`finance.issueFiscalInvoice`, COB-09).
 */
export async function fiscalConfigForBranch(
  context: { tenantId: TenantId; userId?: UserId },
  branchId: string,
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT e.id AS legal_entity_id, e.tax_id, e.tax_condition,
              e.certificate_expires_at::text AS certificate_expires_at, b.fiscal_point
         FROM app.branch b
         JOIN app.legal_entity e ON e.tenant_id = b.tenant_id AND e.id = b.legal_entity_id
        WHERE b.id = $1`,
      [branchId],
    );
    const fila = rows[0];
    if (!fila)
      throw new DomainError("NOT_FOUND", "la sucursal no tiene entidad legal", { branchId });
    return {
      legalEntityId: fila.legal_entity_id as string,
      taxId: fila.tax_id as string,
      taxCondition: fila.tax_condition as string,
      fiscalPoint: fila.fiscal_point as string | null,
      certificateStatus: certificateStatus(fila.certificate_expires_at, CERTIFICATE_NOTICE_DAYS),
    };
  });
}

// ---------------------------------------------------------------- sucursales

export async function createBranch(
  context: OrgContext,
  input: BranchInput & { fiscalPoint?: string },
): Promise<{ id: string }> {
  assertBranchInput(input);
  await assertCanAdd(context, "branches");
  return withTenantTx(context, async (tx) => {
    const entity = await tx.query("SELECT 1 FROM app.legal_entity WHERE id = $1 AND active", [
      input.legalEntityId,
    ]);
    if ((entity.rowCount ?? 0) === 0) {
      throw new DomainError("NOT_FOUND", "la entidad legal no existe o no está vigente", {
        legalEntityId: input.legalEntityId,
      });
    }

    const id = uuidv7();
    await tx.query(
      `INSERT INTO app.branch (tenant_id, id, legal_entity_id, name, address, time_zone, fiscal_point, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        context.tenantId,
        id,
        input.legalEntityId,
        input.name,
        input.address ?? null,
        input.timeZone,
        input.fiscalPoint ?? null,
        context.userId,
      ],
    );
    await tx.query(
      `INSERT INTO app.branch_legal_entity_history (tenant_id, branch_id, legal_entity_id, created_by)
       VALUES ($1, $2, $3, $4)`,
      [context.tenantId, id, input.legalEntityId, context.userId],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "org.branch.created",
        tenantId: context.tenantId,
        payload: { branchId: id, name: input.name, legalEntityId: input.legalEntityId },
      }),
    );
    return { id };
  });
}

export async function listBranches(context: OrgContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT b.id, b.name, b.time_zone, b.fiscal_point, b.active, b.legal_entity_id,
              e.legal_name
         FROM app.branch b
         JOIN app.legal_entity e ON e.tenant_id = b.tenant_id AND e.id = b.legal_entity_id
        ORDER BY b.name`,
    );
    return rows;
  });
}

/**
 * Desactiva una sucursal.
 * Si nunca tuvo datos se puede borrar; con datos, solo desactivar.
 */
export async function deactivateBranch(
  context: OrgContext,
  branchId: string,
  options: { hard?: boolean } = {},
): Promise<{ id: string; active: boolean; deleted: boolean }> {
  // fuera de la transacción de `org`: una sola puerta por módulo, mismo patrón que `portal.book`
  // al llamar a `createAppointment` (nunca anidar la transacción de un módulo dentro de otro).
  if (!options.hard) {
    assertCanDeactivateBranch(await hasFutureAppointments(context, branchId));
  }

  return withTenantTx(context, async (tx) => {
    if (options.hard) {
      const count = await countBranchData(tx, branchId);
      assertCanDeleteBranch(count);
      await tx.query("DELETE FROM app.branch WHERE id = $1", [branchId]);
      return { id: branchId, active: false, deleted: true };
    }

    await tx.query(
      "UPDATE app.branch SET active = false, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [branchId, context.userId],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "org.branch.deactivated",
        tenantId: context.tenantId,
        payload: { branchId },
      }),
    );
    return { id: branchId, active: false, deleted: false };
  });
}

/**
 * Cuenta datos asociados, solo para el borrado físico (`hard`).
 * No cuenta turnos (HU-124): el borrado duro ya está pensado para una sucursal sin uso real; el
 * guardia de turnos futuros vive en `assertCanDeactivateBranch`, antes de llegar acá.
 */
async function countBranchData(tx: Tx, branchId: string): Promise<number> {
  const { rows } = await tx.query(
    `SELECT count(*)::int AS n FROM app.branch_hours WHERE branch_id = $1`,
    [branchId],
  );
  return rows[0]?.n ?? 0;
}

// ---------------------------------------------------------------- configuración

export async function setSetting(
  context: OrgContext,
  input: { key: string; value: unknown; scopeType: ScopeType; scopeId?: string },
): Promise<{ key: string; scopeType: ScopeType }> {
  assertSettingValue(input.key, input.value);
  return withTenantTx(context, async (tx) => {
    const scopeId = input.scopeType === "branch" ? input.scopeId : WHOLE_TENANT;
    if (input.scopeType === "branch" && !scopeId) {
      throw new DomainError("VALIDATION_FAILED", "una configuración de sucursal necesita scopeId");
    }
    await tx.query(
      `INSERT INTO app.setting (tenant_id, id, scope_type, scope_id, key, value, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id, scope_type, scope_id, key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = now(), version = app.setting.version + 1`,
      [
        context.tenantId,
        uuidv7(),
        input.scopeType,
        scopeId,
        input.key,
        JSON.stringify(input.value),
        context.userId,
      ],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "org.setting.changed",
        tenantId: context.tenantId,
        payload: { key: input.key, scopeType: input.scopeType, scopeId },
      }),
    );
    return { key: input.key, scopeType: input.scopeType };
  });
}

async function resolveSettingsPara(
  context: { tenantId: TenantId; userId?: UserId },
  keys: string[],
  branchId?: string,
): Promise<{ key: string; value: unknown; source: string }[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT scope_type, scope_id, key, value FROM app.setting WHERE key = ANY($1::text[])`,
      [keys],
    );
    const settings: SettingRow[] = rows.map(
      (row: { scope_type: ScopeType; scope_id: string; key: string; value: unknown }) => ({
        scopeType: row.scope_type,
        scopeId: row.scope_id,
        key: row.key,
        value: row.value,
      }),
    );

    return keys.map((key) => {
      try {
        return resolveSetting({ key, branchId, rows: settings });
      } catch {
        return { key, value: null, source: "unset" };
      }
    });
  });
}

/** Resuelve una o varias claves en cascada, devolviendo valor y origen. */
export async function resolveSettings(
  context: OrgContext,
  keys: string[],
  branchId?: string,
): Promise<{ key: string; value: unknown; source: string }[]> {
  return resolveSettingsPara(context, keys, branchId);
}

/**
 * Igual que `resolveSettings`, pero para un llamador que conoce el negocio y no a un usuario
 * autenticado (HU-149): el webhook de un proveedor de pagos o el portal del paciente. No hay a
 * quién auditarle la lectura — es eso, una lectura de `app.setting`, no una escritura — así que no
 * exige `userId` como el resto de las operaciones de este módulo.
 */
export async function resolveSettingsAnonimo(
  tenantId: TenantId,
  keys: string[],
  branchId?: string,
): Promise<{ key: string; value: unknown; source: string }[]> {
  return resolveSettingsPara({ tenantId }, keys, branchId);
}

// ---------------------------------------------------------------- terminología

export async function getTerminology(
  context: OrgContext,
  keys: string[],
): Promise<Record<string, string>> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT key, value FROM app.terminology WHERE key = ANY($1::text[])",
      [keys],
    );
    const values: Record<string, string> = {};
    for (const row of rows as { key: string; value: string }[]) values[row.key] = row.value;

    const result: Record<string, string> = {};
    for (const key of keys) {
      try {
        result[key] = resolveTerminology(key, values);
      } catch {
        result[key] = key;
      }
    }
    return result;
  });
}

export async function setTerminology(
  context: OrgContext,
  pairs: Record<string, string>,
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    for (const [key, value] of Object.entries(pairs)) {
      await tx.query(
        `INSERT INTO app.terminology (tenant_id, id, key, value, created_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tenant_id, key)
         DO UPDATE SET value = EXCLUDED.value, updated_at = now(), version = app.terminology.version + 1`,
        [context.tenantId, uuidv7(), key, value, context.userId],
      );
    }
  });
}

// ---------------------------------------------------------------- alta desde plataforma

/**
 * Consumidor de `platform.tenant.provisioned`: crea la entidad legal y la sucursal iniciales.
 *
 * Se llama directamente desde el alta mientras el despachador de outbox no exista (paso 0.11);
 * cuando exista, esto pasa a ser el manejador del evento sin cambiar la lógica.
 */
export async function provisionOrg(
  tenantId: TenantId,
  userId: UserId,
  data: { name: string; taxId?: string },
): Promise<{ legalEntityId: string; branchId: string }> {
  const context: OrgContext = { tenantId, userId };

  const entity = await createLegalEntity(context, {
    legalName: data.name,
    taxId: data.taxId ?? "SIN-DATO",
    taxCondition: "responsable_inscripto",
  });

  const branch = await createBranch(context, {
    name: data.name,
    legalEntityId: entity.id,
    timeZone: "America/Argentina/Buenos_Aires",
  });

  return { legalEntityId: entity.id, branchId: branch.id };
}

// ---------------------------------------------------------------- numeraciones (ORG-09, HU-086)

/**
 * Siguiente número de una secuencia por sucursal y clave, sin huecos ni repeticiones.
 *
 * Un solo `INSERT ... ON CONFLICT DO UPDATE` sirve para el alta y la actualización: la fila nueva
 * arranca en `next_value = 2` para que `RETURNING next_value - 1` entregue `1` la primera vez,
 * exactamente la misma resta que usa la rama de actualización. El `UPDATE` implícito en el
 * `ON CONFLICT` toma el lock de fila, así que dos transacciones concurrentes para la misma clave
 * se serializan ahí — nunca pueden leer el mismo valor.
 */
export async function nextSequenceValue(
  context: { tenantId: TenantId; userId?: UserId },
  input: { branchId?: string; key: string },
): Promise<bigint> {
  const branchId = input.branchId ?? WHOLE_TENANT;
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `INSERT INTO app.sequence (tenant_id, branch_id, key, next_value, created_by, updated_by)
       VALUES ($1, $2, $3, 2, $4, $4)
       ON CONFLICT (tenant_id, branch_id, key)
       DO UPDATE SET next_value = app.sequence.next_value + 1, updated_at = now(), updated_by = $4,
                     version = app.sequence.version + 1
       RETURNING next_value - 1 AS numero`,
      [context.tenantId, branchId, input.key, context.userId ?? null],
    );
    return BigInt(rows[0].numero);
  });
}

// ---------------------------------------------------------------- feriados (ORG-03, HU-102)

/**
 * Feriado del negocio, sin sucursal: se suma al calendario propio de cada sucursal
 * (`scheduling.holiday`), no lo reemplaza. `scheduling` lee esta tabla directamente al resolver
 * si una fecha está bloqueada — ver `conflictContext` en ese módulo.
 */
export async function addHoliday(
  context: OrgContext,
  input: { day: string; name: string; country?: string },
): Promise<{ id: string }> {
  assertHolidayInput(input);
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO app.holiday (tenant_id, id, day, name, country, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [context.tenantId, id, input.day, input.name.trim(), input.country ?? "AR", context.userId],
    );
    return { id };
  });
}

export async function listHolidays(context: OrgContext, year?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, day::text AS day, name, country FROM app.holiday
        WHERE ($1::int IS NULL OR extract(year FROM day) = $1::int)
        ORDER BY day`,
      [year ? Number(year) : null],
    );
    return rows;
  });
}

export async function removeHoliday(context: OrgContext, id: string): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query("DELETE FROM app.holiday WHERE id = $1", [id]);
  });
}
