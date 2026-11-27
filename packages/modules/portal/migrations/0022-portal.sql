-- 0022 — Portal del paciente.
--
-- El acceso es por **enlace con token**: el paciente no tiene contraseña en el sistema. Se guarda
-- solo el hash; el token en claro se muestra una vez y se envía por correo o WhatsApp.

CREATE SCHEMA IF NOT EXISTS portal;

CREATE TABLE IF NOT EXISTS portal.access_token (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id   uuid        NOT NULL,
  token_hash   text        NOT NULL,
  purpose      text        NOT NULL DEFAULT 'session' CHECK (purpose IN ('session', 'booking', 'payment')),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  used_count   integer     NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT access_token_hash_unique UNIQUE (token_hash)
);

CREATE INDEX IF NOT EXISTS access_token_patient
  ON portal.access_token (tenant_id, patient_id, expires_at DESC);

-- lo que el paciente pidió o hizo desde el portal, para trazabilidad
CREATE TABLE IF NOT EXISTS portal.activity (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id  uuid        NOT NULL,
  action      text        NOT NULL CHECK (action IN ('login', 'view', 'book', 'cancel', 'pay')),
  detail      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

DROP TRIGGER IF EXISTS portal_activity_immutable ON portal.activity;
CREATE TRIGGER portal_activity_immutable BEFORE UPDATE OR DELETE ON portal.activity
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['access_token', 'activity'] LOOP
    EXECUTE format('ALTER TABLE portal.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE portal.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON portal.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON portal.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON portal.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON portal.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA portal TO aurea_app, aurea_ro;
