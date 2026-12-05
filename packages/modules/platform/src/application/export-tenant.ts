/**
 * Exportación completa de los datos de un negocio (PLT-11, HU-037).
 *
 * Las tablas se descubren por catálogo, igual que `tools/ci/check-rls.mjs`: cualquier tabla de
 * negocio con `tenant_id` entra sola, sin tener que mantener una lista a mano que se desactualiza
 * con cada módulo nuevo.
 */
import { withPlatformTx, withTenantTx } from "@aurea/db";
import { DomainError, type TenantId } from "@aurea/kernel";
import { tablasDeNegocio } from "./tenant-tables.ts";

export interface TenantExport {
  tenantId: string;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

export async function exportTenantData(tenantId: string): Promise<TenantExport> {
  const { rows: existe } = await withPlatformTx((tx) =>
    tx.query("SELECT 1 FROM platform.tenant WHERE id = $1", [tenantId]),
  );
  if (!existe[0]) throw new DomainError("NOT_FOUND", "el negocio no existe", { tenantId });

  const tablas = await withPlatformTx((tx) => tablasDeNegocio(tx));

  const tables: Record<string, unknown[]> = {};
  await withTenantTx({ tenantId: tenantId as TenantId }, async (tx) => {
    for (const { schema, table } of tablas) {
      // los nombres vienen del catálogo de Postgres, no de quien llama: no es una concatenación
      // insegura de entrada externa. RLS ya filtra por tenant_id dentro de esta transacción.
      const { rows } = await tx.query(`SELECT * FROM ${schema}.${table}`);
      if (rows.length > 0) tables[`${schema}.${table}`] = rows;
    }
  });

  return { tenantId, exportedAt: new Date().toISOString(), tables };
}
