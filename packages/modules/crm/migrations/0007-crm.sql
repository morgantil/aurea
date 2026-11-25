-- 0007 — Clientes y personas.
--
-- La persona es la entidad central: todo cuelga de ella. El núcleo la llama `party`; el pack de
-- estética la muestra como "Paciente" mediante el diccionario de terminología.

CREATE SCHEMA IF NOT EXISTS crm;

CREATE TABLE IF NOT EXISTS crm.patient (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  full_name     text        NOT NULL,
  document_type text        NOT NULL DEFAULT 'dni',
  document      text,
  tax_id        text,
  birth_date    date,
  gender        text,
  email         text,
  phone         text,
  phone_alt     text,
  address       text,
  city          text,
  occupation    text,
  -- estado del vínculo comercial y legal; condiciona las acciones disponibles
  status        text        NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'inactive', 'deceased', 'legal', 'do_not_contact')),
  origin        text,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- búsqueda por nombre con trigramas: la caja de búsqueda es lo que más se usa
CREATE INDEX IF NOT EXISTS patient_name_trgm ON crm.patient USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS patient_document_idx ON crm.patient (tenant_id, document);
CREATE INDEX IF NOT EXISTS patient_phone_idx ON crm.patient (tenant_id, phone);
CREATE UNIQUE INDEX IF NOT EXISTS patient_document_unique
  ON crm.patient (tenant_id, document) WHERE document IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm.tag (
  tenant_id   uuid    NOT NULL,
  id          uuid    NOT NULL DEFAULT gen_random_uuid(),
  name        text    NOT NULL,
  color       text    NOT NULL DEFAULT '#0f4c5c',
  clinical    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT tag_name_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS crm.patient_tag (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id uuid        NOT NULL,
  tag_id     uuid        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT patient_tag_unique UNIQUE (tenant_id, patient_id, tag_id)
);

-- consentimiento por tipo de comunicación; sin fila no hay permiso
CREATE TABLE IF NOT EXISTS crm.consent (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id uuid        NOT NULL,
  kind       text        NOT NULL CHECK (kind IN ('transactional', 'marketing', 'clinical', 'whatsapp', 'email')),
  granted    boolean     NOT NULL,
  source     text        NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT consent_unique UNIQUE (tenant_id, patient_id, kind)
);

-- ---------------------------------------------------------------- aislamiento
DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['patient', 'tag', 'patient_tag', 'consent'] LOOP
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE crm.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON crm.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON crm.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON crm.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON crm.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA crm TO aurea_app, aurea_ro;
