-- 0049 — Objetivos comerciales (RRH-06, HU-045).
--
-- Solo la meta; el avance se calcula en la consulta desde staff.commission_entry, nunca se guarda
-- un número cargado a mano.

CREATE TABLE IF NOT EXISTS staff.sales_target (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid        NOT NULL,
  period_start    date        NOT NULL,
  period_end      date        NOT NULL,
  target_minor    bigint      NOT NULL CHECK (target_minor > 0),
  currency        text        NOT NULL DEFAULT 'ARS',
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT sales_target_range CHECK (period_end >= period_start)
);

CREATE INDEX IF NOT EXISTS sales_target_professional_idx
  ON staff.sales_target (tenant_id, professional_id, period_start DESC);

ALTER TABLE staff.sales_target ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.sales_target FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staff.sales_target;
CREATE POLICY tenant_isolation ON staff.sales_target
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON staff.sales_target TO aurea_app;
GRANT SELECT ON staff.sales_target TO aurea_ro;
