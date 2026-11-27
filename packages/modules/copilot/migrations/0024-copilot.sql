-- 0024 — Copiloto.
--
-- El asistente **consulta datos del negocio**, no inventa. Cada pregunta y cada respuesta quedan
-- registradas, y el modelo nunca recibe más información que la necesaria para responder.

CREATE SCHEMA IF NOT EXISTS copilot;

CREATE TABLE IF NOT EXISTS copilot.conversation (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  title      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS copilot.message (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid        NOT NULL,
  role            text        NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content         text        NOT NULL,
  -- qué consulta resolvió la respuesta y con qué datos
  intent          text,
  data_refs       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  model           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS copilot_message_conversation
  ON copilot.message (tenant_id, conversation_id, created_at);

DROP TRIGGER IF EXISTS copilot_message_immutable ON copilot.message;
CREATE TRIGGER copilot_message_immutable BEFORE UPDATE OR DELETE ON copilot.message
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['conversation', 'message'] LOOP
    EXECUTE format('ALTER TABLE copilot.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE copilot.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON copilot.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON copilot.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON copilot.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON copilot.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA copilot TO aurea_app, aurea_ro;
