-- 0062 — Automatizaciones por evento (COM-03, HU-092).
--
-- Regla compuesta por evento, condición y acción. La condición es deliberadamente simple (un
-- campo del payload del evento debe igualar un valor) — no una expresión arbitraria: no hay hoy
-- un segundo caso de uso que pida más que eso (regla de AGENTS.md, "no abstraer sin un segundo
-- caso de uso"). Sin condición, la regla aplica a todo evento de ese tipo.

CREATE TABLE IF NOT EXISTS comms.automation_rule (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  name             text        NOT NULL,
  event_type       text        NOT NULL,
  condition_field  text,
  condition_equals text,
  channel          text        NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp', 'internal')),
  template_code    text        NOT NULL,
  active           boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid,
  version          integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT automation_rule_condition_shape
    CHECK ((condition_field IS NULL) = (condition_equals IS NULL))
);

CREATE INDEX IF NOT EXISTS automation_rule_lookup
  ON comms.automation_rule (tenant_id, event_type, active);

ALTER TABLE comms.automation_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE comms.automation_rule FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON comms.automation_rule;
CREATE POLICY tenant_isolation ON comms.automation_rule
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON comms.automation_rule TO aurea_app;
GRANT SELECT ON comms.automation_rule TO aurea_ro;
