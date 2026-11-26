-- 0015 — Comunicación: plantillas, cola de mensajes y bitácora de entrega.
--
-- El mensaje no se envía al crearse: se **encola** con estado y se despacha desde el trabajador.
-- Así un proveedor caído no bloquea una venta, y cada intento queda registrado.

CREATE SCHEMA IF NOT EXISTS comms;

CREATE TABLE IF NOT EXISTS comms.template (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  code       text    NOT NULL,
  channel    text    NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp', 'internal')),
  kind       text    NOT NULL DEFAULT 'transactional' CHECK (kind IN ('transactional', 'marketing', 'clinical')),
  subject    text,
  body       text    NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT template_code_channel_unique UNIQUE (tenant_id, code, channel)
);

CREATE TABLE IF NOT EXISTS comms.message (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  channel       text        NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp', 'internal')),
  kind          text        NOT NULL CHECK (kind IN ('transactional', 'marketing', 'clinical')),
  patient_id    uuid,
  template_code text,
  to_address    text        NOT NULL,
  subject       text,
  body          text        NOT NULL,
  status        text        NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'suppressed', 'cancelled')),
  scheduled_at  timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz,
  attempts      integer     NOT NULL DEFAULT 0,
  last_error    text,
  provider_id   text,
  suppression_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT message_suppressed_reason CHECK (status <> 'suppressed' OR suppression_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS message_queue
  ON comms.message (tenant_id, status, scheduled_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS message_patient
  ON comms.message (tenant_id, patient_id, created_at DESC);

-- bitácora de entrega: de solo inserción
CREATE TABLE IF NOT EXISTS comms.message_event (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  message_id  uuid        NOT NULL,
  event       text        NOT NULL CHECK (event IN ('queued', 'sent', 'delivered', 'bounced', 'failed', 'suppressed', 'opened')),
  detail      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS message_event_message ON comms.message_event (tenant_id, message_id);

DROP TRIGGER IF EXISTS message_event_immutable ON comms.message_event;
CREATE TRIGGER message_event_immutable BEFORE UPDATE OR DELETE ON comms.message_event
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['template', 'message', 'message_event'] LOOP
    EXECUTE format('ALTER TABLE comms.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE comms.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON comms.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON comms.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON comms.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON comms.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA comms TO aurea_app, aurea_ro;
