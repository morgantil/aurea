/**
 * Módulos por negocio y feature flags.
 *
 * Activar un módulo exige que sus dependencias estén activas. Es la diferencia entre fallar
 * al configurar y fallar en producción un martes a la mañana.
 */

import { publishEvent, withPlatformTx } from "@aurea/db";
import { createEvent, DomainError, uuidv7 } from "@aurea/kernel";
import { assertCanEnable, moduleEntry } from "../domain/tenant.ts";

const WHOLE_TENANT = "00000000-0000-0000-0000-000000000000";

export async function enabledModules(tenantId: string): Promise<string[]> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT DISTINCT module_key FROM platform.tenant_module
        WHERE tenant_id = $1 AND enabled`,
      [tenantId],
    );
    return rows.map((row: { module_key: string }) => row.module_key);
  });
}

/**
 * Activa o desactiva un módulo.
 * Al activar se valida el catálogo y las dependencias; al desactivar, que ningún módulo
 * activo dependa de él.
 */
export async function toggleModule(input: {
  tenantId: string;
  moduleKey: string;
  enabled: boolean;
  branchId?: string;
}): Promise<{ moduleKey: string; enabled: boolean }> {
  const { tenantId, moduleKey, enabled } = input;
  const branchId = input.branchId ?? WHOLE_TENANT;

  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT DISTINCT module_key FROM platform.tenant_module WHERE tenant_id = $1 AND enabled",
      [tenantId],
    );
    const current: string[] = rows.map((row: { module_key: string }) => row.module_key);

    if (enabled) {
      assertCanEnable(moduleKey, current);
    } else {
      const dependents = current.filter(
        (key) => moduleEntry(key)?.dependsOn.includes(moduleKey) ?? false,
      );
      if (dependents.length > 0) {
        throw new DomainError(
          "PRECONDITION_FAILED",
          `no se puede desactivar "${moduleKey}": dependen ${dependents.join(", ")}`,
          { module: moduleKey, dependents },
        );
      }
    }

    await tx.query(
      `INSERT INTO platform.tenant_module (tenant_id, module_key, branch_id, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, module_key, branch_id)
       DO UPDATE SET enabled = EXCLUDED.enabled`,
      [tenantId, moduleKey, branchId, enabled],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "platform.module.toggled",
        tenantId: tenantId as never,
        payload: { tenantId, moduleKey, enabled, branchId },
      }),
    );

    return { moduleKey, enabled };
  });
}

// ---------------------------------------------------------------- flags

export interface FlagContext {
  tenantId?: string;
  userId?: string;
}

export interface FeatureFlagClient {
  isEnabled(feature: string, context?: FlagContext): Promise<boolean>;
}

/**
 * Implementación sobre tablas, compatible con la interfaz de OpenFeature:
 * `isEnabled(feature, context)`.
 *
 * Orden de precedencia: flag del negocio, si no existe, flag global, si no existe, apagado.
 */
export function createFeatureFlags(): FeatureFlagClient {
  return {
    async isEnabled(feature, context) {
      const row = await withPlatformTx(async (tx) => {
        const { rows } = await tx.query(
          `SELECT enabled FROM platform.feature_flag
            WHERE key = $1
              AND (tenant_id = $2 OR tenant_id IS NULL)
            ORDER BY tenant_id NULLS LAST
            LIMIT 1`,
          [feature, context?.tenantId ?? null],
        );
        return rows[0];
      });
      return row?.enabled === true;
    },
  };
}

/**
 * Crea o actualiza un flag (HU-157).
 *
 * `feature_flag_key_tenant_idx` es único por `(key, tenant_id)`: setear un flag que ya existe
 * para ese negocio (o global, si no se manda `tenantId`) lo actualiza en el lugar, no inserta un
 * duplicado — antes de esta historia el `INSERT` sin `ON CONFLICT` reventaba con una violación de
 * unicidad al segundo intento de cambiar el mismo flag.
 */
export async function setFlag(input: {
  key: string;
  enabled: boolean;
  tenantId?: string;
}): Promise<void> {
  await withPlatformTx(async (tx) => {
    await tx.query(
      `INSERT INTO platform.feature_flag (id, key, tenant_id, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (key, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'))
       DO UPDATE SET enabled = EXCLUDED.enabled`,
      [uuidv7(), input.key, input.tenantId ?? null, input.enabled],
    );
  });
}

export interface FeatureFlagRow {
  key: string;
  enabled: boolean;
  tenantId: string | null;
}

/** Lista todos los flags, globales y por negocio (HU-157): lo necesita el panel para mostrarlos. */
export async function listFlags(): Promise<FeatureFlagRow[]> {
  return withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      `SELECT key, enabled, tenant_id FROM platform.feature_flag
        ORDER BY key, tenant_id NULLS FIRST`,
    );
    return rows.map((row: { key: string; enabled: boolean; tenant_id: string | null }) => ({
      key: row.key,
      enabled: row.enabled,
      tenantId: row.tenant_id,
    }));
  });
}
