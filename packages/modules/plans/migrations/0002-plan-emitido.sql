-- 0002 — Plan emitido a un cliente (PLN-02/03).
--
-- Copia `total_units`/`branch_ids`/`unit_value_minor` de la definición al emitir: si el catálogo
-- cambia después, los planes ya emitidos no cambian con él (mismo criterio que el precio con
-- vigencia de `catalog`). `status` nace siempre en `'active'`; `'expired'`/`'frozen'` quedan
-- reservados para PLN-07/PLN-10, todavía sin construir — ninguna función de esta historia los usa.

CREATE TABLE IF NOT EXISTS plans.plan (
  tenant_id          uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id         uuid        NOT NULL,
  plan_definition_id uuid        NOT NULL,
  total_units        integer     NOT NULL CHECK (total_units > 0),
  branch_ids         uuid[],
  unit_value_minor   bigint      NOT NULL DEFAULT 0 CHECK (unit_value_minor >= 0),
  issued_at          timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz,
  source_type        text        NOT NULL CHECK (source_type IN ('sale', 'manual')),
  source_id          uuid,
  status             text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'frozen')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid,
  version            integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS plan_patient ON plans.plan (tenant_id, patient_id);

ALTER TABLE plans.plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans.plan FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON plans.plan;
CREATE POLICY tenant_isolation ON plans.plan
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON plans.plan TO aurea_app;
GRANT SELECT ON plans.plan TO aurea_ro;
