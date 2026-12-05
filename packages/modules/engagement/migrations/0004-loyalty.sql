-- 0004 — Puntos de fidelización (RET-06, HU-072).
--
-- El saldo nunca es una columna que se escriba: siempre es la suma de los movimientos. Por eso
-- `loyalty_movement` es de solo inserción — ni la aplicación tiene permiso de `UPDATE` sobre
-- ella, el mismo criterio que ya usa `comms.inbound_message`.

CREATE TABLE IF NOT EXISTS engagement.loyalty_rule (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  concept      text        NOT NULL,
  kind         text        NOT NULL CHECK (kind IN ('earn', 'redeem')),
  points       integer     NOT NULL CHECK (points > 0),
  valid_from   timestamptz,
  valid_until  timestamptz,
  active       boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS engagement.loyalty_movement (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id  uuid        NOT NULL,
  rule_id     uuid        NOT NULL,
  concept     text        NOT NULL,
  points      integer     NOT NULL, -- positivo si acumula, negativo si canjea
  reference   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS loyalty_movement_patient_idx
  ON engagement.loyalty_movement (tenant_id, patient_id, created_at DESC);

ALTER TABLE engagement.loyalty_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.loyalty_rule FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.loyalty_rule;
CREATE POLICY tenant_isolation ON engagement.loyalty_rule
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

ALTER TABLE engagement.loyalty_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.loyalty_movement FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.loyalty_movement;
CREATE POLICY tenant_isolation ON engagement.loyalty_movement
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON engagement.loyalty_rule TO aurea_app;
GRANT SELECT ON engagement.loyalty_rule TO aurea_ro;
-- de solo inserción a propósito: ver nota de arriba.
GRANT SELECT, INSERT ON engagement.loyalty_movement TO aurea_app;
GRANT SELECT ON engagement.loyalty_movement TO aurea_ro;
