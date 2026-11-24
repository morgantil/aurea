-- 0005 — Auditoría y soporte.
--
-- La bitácora es de solo inserción: si se puede editar, no sirve como prueba. Responde
-- "¿quién accedió a la ficha de este paciente?" en minutos, no en días.

CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE IF NOT EXISTS audit.log (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  actor_user_id   uuid,
  -- quién opera cuando hay impersonación: el soporte, no el usuario
  impersonated_by uuid,
  action          text        NOT NULL,
  entity_type     text,
  entity_id       uuid,
  outcome         text        NOT NULL DEFAULT 'success'
                    CHECK (outcome IN ('success', 'denied', 'failed')),
  detail          jsonb,
  ip              text,
  user_agent      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit.log (tenant_id, entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_actor_idx ON audit.log (tenant_id, actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit.log (tenant_id, created_at DESC);

ALTER TABLE audit.log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit.log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON audit.log;
CREATE POLICY tenant_isolation ON audit.log
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- inmutable: ni el dueño de la tabla puede modificar una línea
DROP TRIGGER IF EXISTS audit_log_immutable ON audit.log;
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit.log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

GRANT USAGE ON SCHEMA audit TO aurea_app, aurea_ro;
GRANT SELECT, INSERT ON audit.log TO aurea_app;
GRANT SELECT ON audit.log TO aurea_ro;

-- ---------------------------------------------------------------- soporte
CREATE TABLE IF NOT EXISTS audit.support_session (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  operator_id  uuid        NOT NULL,
  user_id      uuid        NOT NULL,
  reason       text        NOT NULL,
  consent      boolean     NOT NULL DEFAULT false,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS support_session_active_idx
  ON audit.support_session (tenant_id, operator_id)
  WHERE revoked_at IS NULL;

ALTER TABLE audit.support_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit.support_session FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON audit.support_session;
CREATE POLICY tenant_isolation ON audit.support_session
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON audit.support_session TO aurea_app;
GRANT SELECT ON audit.support_session TO aurea_ro;

-- ---------------------------------------------------------------- cuotas
CREATE TABLE IF NOT EXISTS audit.quota (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  key        text    NOT NULL,
  limit_value bigint NOT NULL,
  used_value bigint  NOT NULL DEFAULT 0,
  period     text    NOT NULL DEFAULT 'month',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT quota_unique UNIQUE (tenant_id, key, period)
);

ALTER TABLE audit.quota ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit.quota FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON audit.quota;
CREATE POLICY tenant_isolation ON audit.quota
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON audit.quota TO aurea_app;
GRANT SELECT ON audit.quota TO aurea_ro;
