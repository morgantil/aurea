-- 0001 — Infraestructura de eventos, idempotencia y tareas.
--
-- No crea tablas de negocio: eso llega con cada módulo. Acá viven las funciones de contexto
-- y las tablas que sostienen el outbox, la idempotencia y el registro de tareas.

CREATE SCHEMA IF NOT EXISTS events;

-- ---------------------------------------------------------------- funciones de contexto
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

-- ---------------------------------------------------------------- outbox
CREATE TABLE IF NOT EXISTS events.outbox_event (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL,
  type            text        NOT NULL,
  payload         jsonb       NOT NULL,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  idempotency_key text,
  processed_at    timestamptz,
  attempts        integer     NOT NULL DEFAULT 0,
  last_error      text,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS outbox_pending_idx
  ON events.outbox_event (occurred_at)
  WHERE processed_at IS NULL;

ALTER TABLE events.outbox_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE events.outbox_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON events.outbox_event;
CREATE POLICY tenant_isolation ON events.outbox_event
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- ---------------------------------------------------------------- inbox (solo inserción)
CREATE TABLE IF NOT EXISTS events.inbox_event (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL,
  consumer    text        NOT NULL,
  event_id    uuid        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT inbox_event_unique UNIQUE (tenant_id, consumer, event_id)
);

ALTER TABLE events.inbox_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE events.inbox_event FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON events.inbox_event;
CREATE POLICY tenant_isolation ON events.inbox_event
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

DROP TRIGGER IF EXISTS inbox_event_immutable ON events.inbox_event;
CREATE TRIGGER inbox_event_immutable BEFORE UPDATE OR DELETE ON events.inbox_event
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- ---------------------------------------------------------------- idempotencia
CREATE TABLE IF NOT EXISTS events.idempotency_key (
  tenant_id           uuid        NOT NULL,
  id                  uuid        NOT NULL,
  key                 text        NOT NULL,
  request_fingerprint text        NOT NULL,
  response_status     integer     NOT NULL,
  response_body       jsonb       NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  updated_by          uuid,
  version             integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT idempotency_key_unique UNIQUE (tenant_id, key)
);

ALTER TABLE events.idempotency_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE events.idempotency_key FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON events.idempotency_key;
CREATE POLICY tenant_isolation ON events.idempotency_key
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- ---------------------------------------------------------------- registro de tareas
CREATE TABLE IF NOT EXISTS events.job_log (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL,
  job         text        NOT NULL,
  status      text        NOT NULL,
  detail      jsonb,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE events.job_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE events.job_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON events.job_log;
CREATE POLICY tenant_isolation ON events.job_log
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- ---------------------------------------------------------------- permisos
GRANT USAGE ON SCHEMA events TO aurea_app, aurea_ro;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA events TO aurea_app;
GRANT SELECT ON ALL TABLES IN SCHEMA events TO aurea_ro;
GRANT EXECUTE ON FUNCTION app_current_tenant(), app_is_platform(), app_branch_ids() TO aurea_app, aurea_ro;
