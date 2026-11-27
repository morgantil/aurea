-- 0020 — Retención, bloqueo legal y exportación.
--
-- Una historia clínica no se borra por decisión del negocio: se conserva el plazo que fija la ley.
-- Y si hay un reclamo en curso, se **bloquea**: el bloqueo gana sobre cualquier política.

CREATE SCHEMA IF NOT EXISTS retention;

CREATE TABLE IF NOT EXISTS retention.policy (
  tenant_id        uuid    NOT NULL,
  id               uuid    NOT NULL DEFAULT gen_random_uuid(),
  entity           text    NOT NULL CHECK (entity IN ('records', 'documents', 'sales', 'patients', 'messages', 'audit')),
  retention_months integer NOT NULL CHECK (retention_months > 0),
  action           text    NOT NULL DEFAULT 'anonymize' CHECK (action IN ('purge', 'anonymize', 'archive')),
  legal_basis      text    NOT NULL,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid,
  version          integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT policy_entity_unique UNIQUE (tenant_id, entity)
);

-- bloqueo legal: mientras exista, nada de esa persona se borra ni se anonimiza
CREATE TABLE IF NOT EXISTS retention.legal_hold (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id  uuid        NOT NULL,
  reason      text        NOT NULL,
  reference   text,
  placed_by   uuid        NOT NULL,
  placed_at   timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  released_by uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS legal_hold_patient
  ON retention.legal_hold (tenant_id, patient_id) WHERE released_at IS NULL;

-- bitácora de acciones de retención: de solo inserción
CREATE TABLE IF NOT EXISTS retention.action_log (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id  uuid,
  entity      text        NOT NULL,
  action      text        NOT NULL CHECK (action IN ('purge', 'anonymize', 'archive', 'export', 'skip', 'hold')),
  detail      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

DROP TRIGGER IF EXISTS retention_log_immutable ON retention.action_log;
CREATE TRIGGER retention_log_immutable BEFORE UPDATE OR DELETE ON retention.action_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['policy', 'legal_hold', 'action_log'] LOOP
    EXECUTE format('ALTER TABLE retention.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE retention.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON retention.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON retention.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON retention.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON retention.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA retention TO aurea_app, aurea_ro;

-- plazos por defecto, alineados con la práctica en Argentina: historia clínica 10 años desde el
-- último acto médico (Ley 26.529 y sus modificatorias), documentación contable 10 años.
INSERT INTO retention.policy (tenant_id, entity, retention_months, action, legal_basis)
VALUES
  ('00000000-0000-0000-0000-000000000000', 'records', 120, 'anonymize', 'Ley 26.529 art. 14 — historia clínica'),
  ('00000000-0000-0000-0000-000000000000', 'documents', 120, 'purge', 'documentación de respaldo'),
  ('00000000-0000-0000-0000-000000000000', 'sales', 120, 'archive', 'obligación contable'),
  ('00000000-0000-0000-0000-000000000000', 'messages', 24, 'purge', 'minimización de datos')
ON CONFLICT (tenant_id, entity) DO NOTHING;
