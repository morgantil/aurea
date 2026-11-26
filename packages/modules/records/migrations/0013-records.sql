-- 0013 — Fichas clínicas.
--
-- Tres garantías legales, no de producto:
--  1. **cada acceso queda registrado** con quién, cuándo y por qué;
--  2. una ficha firmada **no se edita**: se enmienda con una versión nueva;
--  3. el historial es de solo inserción: lo impide la base, no la aplicación.

CREATE SCHEMA IF NOT EXISTS records;

CREATE TABLE IF NOT EXISTS records.template (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  code       text    NOT NULL,
  name       text    NOT NULL,
  specialty  text,
  -- definición de campos: [{ key, label, type, required }]
  fields     jsonb   NOT NULL DEFAULT '[]'::jsonb,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT template_code_unique UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS records.record (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id      uuid        NOT NULL,
  branch_id       uuid        NOT NULL,
  template_id     uuid        NOT NULL,
  professional_id uuid        NOT NULL,
  appointment_id  uuid,
  status          text        NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'signed', 'amended')),
  content         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  version_number  integer     NOT NULL DEFAULT 1,
  signed_at       timestamptz,
  signed_by       uuid,
  supersedes      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT record_signed_has_author CHECK (
    status = 'draft' OR (signed_at IS NOT NULL AND signed_by IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS record_patient ON records.record (tenant_id, patient_id, created_at DESC);

-- versiones: copia inmutable de cada estado firmado
CREATE TABLE IF NOT EXISTS records.record_version (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  record_id      uuid        NOT NULL,
  version_number integer     NOT NULL,
  content        jsonb       NOT NULL,
  status         text        NOT NULL,
  signed_at      timestamptz,
  signed_by      uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT record_version_unique UNIQUE (tenant_id, record_id, version_number)
);

-- auditoría de lectura: quién miró qué, cuándo y con qué justificación
CREATE TABLE IF NOT EXISTS records.access_log (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  record_id   uuid        NOT NULL,
  patient_id  uuid        NOT NULL,
  user_id     uuid        NOT NULL,
  action      text        NOT NULL CHECK (action IN ('view', 'print', 'export')),
  reason      text,
  break_glass boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS access_log_patient ON records.access_log (tenant_id, patient_id, created_at DESC);

DROP TRIGGER IF EXISTS record_version_immutable ON records.record_version;
CREATE TRIGGER record_version_immutable BEFORE UPDATE OR DELETE ON records.record_version
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DROP TRIGGER IF EXISTS access_log_immutable ON records.access_log;
CREATE TRIGGER access_log_immutable BEFORE UPDATE OR DELETE ON records.access_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

-- una ficha firmada no se puede modificar por UPDATE directo
CREATE OR REPLACE FUNCTION records.prevent_signed_edit() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('signed', 'amended') AND NEW.content IS DISTINCT FROM OLD.content THEN
    RAISE EXCEPTION 'la ficha firmada es inmutable: se enmienda con una versión nueva'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS record_signed_guard ON records.record;
CREATE TRIGGER record_signed_guard BEFORE UPDATE ON records.record
  FOR EACH ROW EXECUTE FUNCTION records.prevent_signed_edit();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['template', 'record', 'record_version', 'access_log'] LOOP
    EXECUTE format('ALTER TABLE records.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE records.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON records.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON records.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON records.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON records.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA records TO aurea_app, aurea_ro;
