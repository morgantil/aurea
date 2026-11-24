import { DomainError } from "@aurea/kernel";
import { describe, expect, it } from "vitest";
import { buildScopedSelect, quoteIdent, scopeFilter } from "./scoped-repository.ts";
import { defineTenantTable, tenantPolicySql } from "./tenant-table.ts";

describe("alcance", () => {
  it("traduce cada tipo de alcance a SQL con parámetros", () => {
    expect(scopeFilter({ kind: "tenant" })).toEqual({ sql: "TRUE", params: [] });
    expect(scopeFilter({ kind: "none" })).toEqual({ sql: "FALSE", params: [] });
    expect(scopeFilter({ kind: "self", column: "owner_id", value: "u1" })).toEqual({
      sql: '"owner_id" = $1',
      params: ["u1"],
    });
    expect(scopeFilter({ kind: "branches", column: "branch_id", values: ["a", "b"] })).toEqual({
      sql: '"branch_id" = ANY(ARRAY[$1, $2]::uuid[])',
      params: ["a", "b"],
    });
    expect(scopeFilter({ kind: "branches", column: "branch_id", values: [] })).toEqual({
      sql: "FALSE",
      params: [],
    });
  });

  it("rechaza identificadores que no son seguros", () => {
    expect(quoteIdent("full_name")).toBe('"full_name"');
    expect(() => quoteIdent("name; DROP TABLE")).toThrow(DomainError);
    expect(() => quoteIdent("Name")).toThrow(DomainError);
  });

  it("compone la consulta con alcance y límite acotado", () => {
    const { sql, params } = buildScopedSelect({
      schema: "app",
      table: "patient",
      columns: ["id", "full_name"],
      scope: { kind: "self", column: "owner_id", value: "u1" },
      orderBy: "full_name",
      limit: 5000,
    });
    expect(sql).toBe(
      'SELECT "id", "full_name" FROM "app"."patient" WHERE "owner_id" = $1 ORDER BY "full_name" LIMIT 1000',
    );
    expect(params).toEqual(["u1"]);
  });

  it("sin alcance de sucursales no devuelve nada en lugar de todo", () => {
    const { sql } = buildScopedSelect({
      schema: "app",
      table: "patient",
      scope: { kind: "branches", column: "branch_id", values: [] },
    });
    expect(sql).toContain("WHERE FALSE");
  });
});

describe("tablas con tenencia", () => {
  it("agrega las columnas obligatorias y la clave compuesta", () => {
    const table = defineTenantTable({ schema: "app", name: "patient" });
    const columns = Object.keys(table);
    expect(columns).toContain("tenantId");
    expect(columns).toContain("id");
    expect(columns).toContain("createdAt");
    expect(columns).toContain("createdBy");
    expect(columns).toContain("updatedAt");
    expect(columns).toContain("updatedBy");
    expect(columns).toContain("version");
  });

  it("genera la política estándar de aislamiento", () => {
    const sql = tenantPolicySql("app", "patient");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("CREATE POLICY tenant_isolation");
    expect(sql).toContain("app_current_tenant()");
    expect(sql).not.toContain("forbid_mutation");
  });

  it("agrega el disparador de inmutabilidad en tablas de solo inserción", () => {
    const sql = tenantPolicySql("events", "inbox_event", { insertOnly: true });
    expect(sql).toContain("forbid_mutation()");
    expect(sql).toContain("BEFORE UPDATE OR DELETE");
  });
});
