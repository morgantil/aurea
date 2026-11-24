/**
 * Repositorio con alcance.
 *
 * El alcance (propio, cartera, sucursal, varias sucursales, negocio) se traduce en
 * condiciones SQL acá, una sola vez. El desarrollador no escribe el filtro a mano, así que
 * no puede olvidarse de uno.
 */
import { DomainError } from "@aurea/kernel";
import type { Tx } from "./pool.ts";

export type Scope =
  | { kind: "self"; column: string; value: string }
  | { kind: "branches"; column: string; values: string[] }
  | { kind: "tenant" }
  | { kind: "none" };

export interface ScopeFilter {
  sql: string;
  params: unknown[];
}

/**
 * Traduce un alcance a una condición SQL con parámetros.
 * Un alcance sin columnas visibles devuelve una condición imposible: cero filas, nunca un error.
 */
export function scopeFilter(scope: Scope): ScopeFilter {
  switch (scope.kind) {
    case "tenant":
      return { sql: "TRUE", params: [] };
    case "self":
      return { sql: `${quoteIdent(scope.column)} = $1`, params: [scope.value] };
    case "branches": {
      if (scope.values.length === 0) return { sql: "FALSE", params: [] };
      const placeholders = scope.values.map((_, index) => `$${index + 1}`).join(", ");
      return {
        sql: `${quoteIdent(scope.column)} = ANY(ARRAY[${placeholders}]::uuid[])`,
        params: scope.values,
      };
    }
    case "none":
      return { sql: "FALSE", params: [] };
    default:
      throw new DomainError("VALIDATION_FAILED", "alcance desconocido");
  }
}

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;

export function quoteIdent(name: string): string {
  if (!IDENT_RE.test(name)) {
    throw new DomainError("VALIDATION_FAILED", `identificador inválido: ${name}`);
  }
  return `"${name}"`;
}

export interface ScopedQueryOptions {
  schema: string;
  table: string;
  columns?: string[];
  scope: Scope;
  orderBy?: string;
  limit?: number;
}

/**
 * Construye una consulta de listado aplicando el alcance.
 *
 * Requiere que la tabla tenga `tenant_id` (lo garantiza RLS) y que el alcance use columnas
 * propias de la tabla, validadas como identificadores seguros.
 */
export function buildScopedSelect(options: ScopedQueryOptions): { sql: string; params: unknown[] } {
  const { schema, table, columns = ["*"], scope, orderBy, limit = 100 } = options;
  const filter = scopeFilter(scope);
  const tableName = `${quoteIdent(schema)}.${quoteIdent(table)}`;
  const columnList = columns
    .map((column) => (column === "*" ? "*" : quoteIdent(column)))
    .join(", ");

  let sql = `SELECT ${columnList} FROM ${tableName}`;
  const params = [...filter.params];

  // el alcance se combina con RLS: nunca la reemplaza
  if (filter.sql !== "TRUE") {
    sql += ` WHERE ${filter.sql}`;
  }
  if (orderBy) {
    sql += ` ORDER BY ${quoteIdent(orderBy)}`;
  }
  sql += ` LIMIT ${Math.max(1, Math.min(limit, 1000))}`;

  return { sql, params };
}

/** Ejecuta la consulta con alcance dentro de una transacción con contexto. */
export async function scopedSelect(
  tx: Tx,
  options: ScopedQueryOptions,
): Promise<Record<string, unknown>[]> {
  const { sql, params } = buildScopedSelect(options);
  const { rows } = await tx.query(sql, params);
  return rows;
}
