/**
 * check-rls — verifica el aislamiento en el catálogo de PostgreSQL.
 *
 * Falla si alguna tabla de un esquema de negocio:
 *  - no tiene `tenant_id`,
 *  - no tiene RLS habilitada,
 *  - no tiene RLS forzada,
 *  - no tiene la política estándar,
 *  - no tiene `tenant_id` en la clave primaria.
 *
 * Una tabla sin RLS no es un pendiente: es una fuga esperando ocurrir.
 *
 * El esquema `platform` queda fuera por defecto: la mayoría de sus tablas tienen un `tenant_id`
 * que es solo una referencia a qué negocio describe la fila (a quién pertenece el plan, la
 * factura, el módulo habilitado), no un discriminador de RLS — las administra exclusivamente el
 * rol de plataforma, protegidas por permiso de rol, no por política. Tratarlas como cualquier
 * tabla de negocio sería forzar un modelo que no es el suyo.
 *
 * Pero `platform` también puede alojar, por conveniencia de módulo, una tabla que SÍ es de
 * negocio de verdad —con `tenant_id` como discriminador de RLS real, escrita y leída por
 * cualquier negocio, no solo por el operador— como `platform.error_log` (HU-116: errores por
 * negocio). Esas se declaran una por una en `PLATFORM_TABLAS_DE_NEGOCIO`: no se asume por tener
 * `tenant_id` (eso ya demostró dar falsos positivos acá mismo), se declara a mano cada vez que
 * se agrega una.
 *
 * Uso: node tools/ci/check-rls.mjs
 */
import pg from "pg";

/**
 * Esquemas que no son de negocio: catálogo del sistema, público y plataforma (ver comentario de
 * arriba). Todo lo demás con tablas se verifica: así una migración nueva no puede quedar sin
 * control.
 */
const EXCLUIDOS = new Set(
  (process.env.BUSINESS_SCHEMAS_EXCLUDE ?? "public,platform,information_schema").split(","),
);

/** Tablas de `platform` que SÍ son de negocio real (ver comentario de arriba) y se verifican. */
const PLATFORM_TABLAS_DE_NEGOCIO = new Set(["error_log"]);

async function esquemasDeNegocio(client) {
  const { rows } = await client.query(`
    SELECT n.nspname AS nombre
      FROM pg_namespace n
     WHERE n.nspname NOT LIKE 'pg_%'
       AND n.nspname <> 'information_schema'
       AND EXISTS (SELECT 1 FROM pg_class c WHERE c.relnamespace = n.oid AND c.relkind = 'r')
     ORDER BY 1
  `);
  return rows.map((row) => row.nombre).filter((nombre) => !EXCLUIDOS.has(nombre));
}

const config = {
  host: process.env.POSTGRES_HOST ?? "127.0.0.1",
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  database: process.env.POSTGRES_DB ?? "aurea",
  user: process.env.POSTGRES_USER ?? "aurea_migrator",
  password: process.env.POSTGRES_PASSWORD ?? "dev_migrator_cambiar",
};

const QUERY = `
  SELECT
    n.nspname                      AS schema,
    c.relname                      AS table,
    c.relrowsecurity               AS rls_enabled,
    c.relforcerowsecurity          AS rls_forced,
    EXISTS (
      SELECT 1 FROM pg_attribute a
       WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
    )                              AS has_tenant_id,
    EXISTS (
      SELECT 1 FROM pg_policy p
       WHERE p.polrelid = c.oid AND p.polname = 'tenant_isolation'
    )                              AS has_policy,
    COALESCE((
      SELECT bool_or(a.attname = 'tenant_id')
        FROM pg_index i
        JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
       WHERE i.indrelid = c.oid AND i.indisprimary
    ), false)                      AS pk_has_tenant
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'r'
   AND n.nspname = ANY ($1::text[])
 ORDER BY n.nspname, c.relname
`;

async function main() {
  const client = new pg.Client(config);
  try {
    await client.connect();
  } catch (error) {
    console.error(`check-rls: no se pudo conectar a la base: ${error.message}`);
    process.exit(1);
  }

  const esquemas = await esquemasDeNegocio(client);
  const { rows: filas } = await client.query(QUERY, [[...esquemas, "platform"]]);
  // de `platform` solo se exige lo declarado en PLATFORM_TABLAS_DE_NEGOCIO (ver comentario de
  // arriba) — el resto de ese esquema es administrativo, protegido por rol, no por política.
  const rows = filas.filter(
    (row) => row.schema !== "platform" || PLATFORM_TABLAS_DE_NEGOCIO.has(row.table),
  );
  await client.end();

  if (rows.length === 0) {
    console.log("check-rls: no hay tablas de negocio");
    return;
  }

  const problems = [];
  for (const row of rows) {
    const issues = [];
    if (!row.has_tenant_id) issues.push("sin tenant_id");
    if (!row.rls_enabled) issues.push("RLS deshabilitada");
    if (!row.rls_forced) issues.push("RLS no forzada");
    if (!row.has_policy) issues.push("sin política tenant_isolation");
    if (!row.pk_has_tenant) issues.push("clave primaria sin tenant_id");
    if (issues.length > 0) problems.push(`${row.schema}.${row.table}: ${issues.join(", ")}`);
  }

  if (problems.length > 0) {
    console.error("check-rls: tablas sin aislamiento correcto\n");
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("\nToda tabla de negocio necesita tenant_id, RLS forzada y política estándar.");
    process.exit(1);
  }

  console.log(`check-rls: ${rows.length} tabla(s) con aislamiento correcto`);
}

main().catch((error) => {
  console.error(`check-rls: ${error.message}`);
  process.exit(1);
});
