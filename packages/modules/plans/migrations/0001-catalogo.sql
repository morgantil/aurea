-- 0001 — Catálogo de planes prepagos de sesiones (PLN-01).
--
-- Un plan inactivo no se puede emitir (lo exige `issuePlan`, no esta tabla). `unit_value_minor`
-- solo se usa para calcular la deuda cuando se autoriza un consumo sin saldo (PLN-09) — no es el
-- precio de venta del plan.

CREATE SCHEMA IF NOT EXISTS plans;

CREATE TABLE IF NOT EXISTS plans.plan_definition (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  total_units      integer     NOT NULL CHECK (total_units > 0),
  validity_days    integer     CHECK (validity_days IS NULL OR validity_days > 0),
  branch_ids       uuid[],
  allows_transfer  boolean     NOT NULL DEFAULT false,
  unit_value_minor bigint      NOT NULL DEFAULT 0 CHECK (unit_value_minor >= 0),
  active           boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid,
  version          integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE plans.plan_definition ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans.plan_definition FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON plans.plan_definition;
CREATE POLICY tenant_isolation ON plans.plan_definition
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT USAGE ON SCHEMA plans TO aurea_app, aurea_ro;
GRANT SELECT, INSERT, UPDATE, DELETE ON plans.plan_definition TO aurea_app;
GRANT SELECT ON plans.plan_definition TO aurea_ro;
