-- 0025 — Integraciones externas.
--
-- Cada proveedor se guarda como una **conexión** con su estado. Las credenciales no se guardan acá:
-- se referencia un secreto del gestor de secretos. Los eventos entrantes son idempotentes por
-- (proveedor, id de evento), porque los proveedores reintentan.

CREATE SCHEMA IF NOT EXISTS integration;

CREATE TABLE IF NOT EXISTS integration.connection (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  provider       text        NOT NULL,
  kind           text        NOT NULL CHECK (kind IN ('calendar', 'payments', 'messaging', 'fiscal')),
  status         text        NOT NULL DEFAULT 'disconnected'
                   CHECK (status IN ('connected', 'disconnected', 'error')),
  config         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  -- nombre del secreto en el gestor; nunca el secreto en sí
  credentials_ref text,
  last_sync_at   timestamptz,
  last_error     text,
  connected_at   timestamptz,
  disconnected_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT connection_unique UNIQUE (tenant_id, provider)
);

CREATE TABLE IF NOT EXISTS integration.sync_log (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  provider      text        NOT NULL,
  direction     text        NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  operation     text        NOT NULL,
  reference     text,
  ok            boolean     NOT NULL,
  detail        text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS integration.webhook_event (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  provider     text        NOT NULL,
  event_id     text        NOT NULL,
  payload      jsonb       NOT NULL,
  signature_ok boolean     NOT NULL,
  processed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT webhook_event_unique UNIQUE (tenant_id, provider, event_id)
);

DROP TRIGGER IF EXISTS sync_log_immutable ON integration.sync_log;
CREATE TRIGGER sync_log_immutable BEFORE UPDATE OR DELETE ON integration.sync_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DROP TRIGGER IF EXISTS webhook_event_immutable ON integration.webhook_event;
CREATE TRIGGER webhook_event_immutable BEFORE UPDATE OR DELETE ON integration.webhook_event
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['connection', 'sync_log', 'webhook_event'] LOOP
    EXECUTE format('ALTER TABLE integration.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE integration.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON integration.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON integration.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON integration.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON integration.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA integration TO aurea_app, aurea_ro;
