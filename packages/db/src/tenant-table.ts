/**
 * Definición de tablas con tenencia.
 *
 * Toda tabla de negocio cumple la misma forma: `tenant_id` primero, clave primaria
 * compuesta, columnas de auditoría y versión. El helper evita que alguien se olvide de una.
 *
 * `tenantPolicySql` devuelve el SQL de la política RLS. La tabla y su política nacen juntas,
 * para que no exista una tabla sin protección.
 */
import {
  type AnyPgColumn,
  integer,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export interface TenantTableOptions {
  /** Nombre del esquema de base de datos. */
  schema: string;
  /** Nombre de la tabla. */
  name: string;
  /** Columnas propias del módulo. */
  columns?: Record<string, AnyPgColumn>;
}

/**
 * Columnas que toda tabla de negocio tiene, en el orden en que se leen en la base.
 * Se exporta para poder verificarlas y para documentar la forma esperada.
 */
export const TENANT_COLUMNS = [
  "tenant_id",
  "id",
  "created_at",
  "created_by",
  "updated_at",
  "updated_by",
  "version",
] as const;

/**
 * Crea una tabla de negocio con las columnas obligatorias y la clave primaria compuesta.
 *
 * Nota técnica: la firma de `pgTable` no admite columnas dinámicas con tipos precisos, así que
 * el resultado se castea. La verificación real de la forma no depende de TypeScript sino de
 * `check-rls` (catálogo de PostgreSQL) y de la suite de aislamiento. Deuda registrada en
 * `docs/pendientes.md`.
 */
// biome-ignore lint/suspicious/noExplicitAny: pgTable no acepta columnas dinámicas con tipos precisos
export function defineTenantTable(options: TenantTableOptions): any {
  const { name, columns = {} } = options;

  const base = {
    tenantId: uuid("tenant_id").notNull(),
    id: uuid("id").notNull().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by"),
    version: integer("version").notNull().default(1),
  };

  const shape = { ...base, ...columns };

  // biome-ignore lint/suspicious/noExplicitAny: idem
  return pgTable(name, shape as any, (table: any) => ({
    pk: primaryKey({ columns: [table.tenantId, table.id], name: `${name}_pkey` }),
  }));
}

/**
 * SQL de la política estándar de aislamiento.
 *
 * Acepta lectura cuando el contexto es el negocio, o cuando la sesión está en modo
 * plataforma (despachador de eventos y tareas de operación).
 */
export function tenantPolicySql(schema: string, name: string, options?: { insertOnly?: boolean }) {
  const table = `"${schema}"."${name}"`;
  const lines = [
    `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`,
    `ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;`,
    `DROP POLICY IF EXISTS tenant_isolation ON ${table};`,
    `CREATE POLICY tenant_isolation ON ${table}`,
    `  USING (tenant_id = app_current_tenant() OR app_is_platform())`,
    `  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());`,
  ];

  if (options?.insertOnly) {
    lines.push(
      `DROP TRIGGER IF EXISTS ${name}_no_update ON ${table};`,
      `CREATE TRIGGER ${name}_no_update BEFORE UPDATE OR DELETE ON ${table}`,
      `  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();`,
    );
  }

  lines.push(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO aurea_app;`,
    `GRANT SELECT ON ${table} TO aurea_ro;`,
  );

  return lines.join("\n");
}

/**
 * SQL de la función de contexto, compartida por todas las políticas.
 * `nullif(..., '')` convierte la ausencia de contexto en cero filas, no en un error.
 */
export const CONTEXT_FUNCTIONS_SQL = `
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('app.tenant_id', true), '')::uuid
  $$;

CREATE OR REPLACE FUNCTION app_is_platform() RETURNS boolean
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(current_setting('app.platform', true), '') = 'on'
  $$;

CREATE OR REPLACE FUNCTION app_branch_ids() RETURNS uuid[]
  LANGUAGE sql STABLE AS $$
    SELECT coalesce(
      string_to_array(nullif(current_setting('app.branch_ids', true), ''), ',')::uuid[],
      ARRAY[]::uuid[]
    )
  $$;

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'tabla de solo inserción: % no admite %', TG_TABLE_NAME, TG_OP;
END;
$$;
`;
