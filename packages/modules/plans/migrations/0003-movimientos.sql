-- 0003 — Movimientos del plan (PLN-05/06).
--
-- El saldo nunca es una columna: siempre `sum(units)`. `kind` es texto sin `CHECK` a propósito —
-- agregar vencimiento, transferencia o congelamiento (PLN-07/08/10) es código nuevo, no una
-- migración que toque el tipo de columna (condición de diseño: "escalable y abierto a cambios").
-- Las filas son de solo inserción, mismo criterio que `finance.journal_line`.

CREATE TABLE IF NOT EXISTS plans.plan_movement (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  plan_id         uuid        NOT NULL,
  kind            text        NOT NULL,
  units           integer     NOT NULL,
  appointment_id  uuid,
  professional_id uuid,
  reversal_of     uuid,
  reason          text,
  idempotency_key text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS plan_movement_plan ON plans.plan_movement (tenant_id, plan_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS plan_movement_idempotency
  ON plans.plan_movement (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

DROP TRIGGER IF EXISTS plan_movement_immutable ON plans.plan_movement;
CREATE TRIGGER plan_movement_immutable BEFORE UPDATE OR DELETE ON plans.plan_movement
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

ALTER TABLE plans.plan_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans.plan_movement FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON plans.plan_movement;
CREATE POLICY tenant_isolation ON plans.plan_movement
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON plans.plan_movement TO aurea_app;
GRANT SELECT ON plans.plan_movement TO aurea_ro;
