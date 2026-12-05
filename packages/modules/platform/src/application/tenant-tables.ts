/**
 * Descubre las tablas de negocio de un tenant por catálogo (no por una lista a mano que se
 * desactualiza con cada módulo nuevo). Lo usan la exportación (`HU-037`) y la cancelación de un
 * alta fallida (`HU-005.1`): cualquiera que necesite "todo lo que tiene este tenant_id".
 */
import type { Tx } from "@aurea/db";

const ESQUEMAS_EXCLUIDOS = new Set(["public", "platform", "information_schema"]);

export async function tablasDeNegocio(tx: Tx): Promise<Array<{ schema: string; table: string }>> {
  const { rows } = await tx.query(`
    SELECT n.nspname AS schema, c.relname AS table
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r'
       AND n.nspname NOT LIKE 'pg_%'
       AND EXISTS (
         SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
       )
     ORDER BY 1, 2
  `);
  return rows.filter((row) => !ESQUEMAS_EXCLUIDOS.has(row.schema));
}
