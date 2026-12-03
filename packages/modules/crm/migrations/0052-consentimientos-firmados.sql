-- 0052 — Consentimientos con firma versionada (POR-05, HU-052).
--
-- Publicar una versión nueva de un `kind` no edita la anterior: la marca `active = false` y crea
-- una fila nueva, mismo patrón que `documents.document`/`records.record`. La firma siempre queda
-- vinculada a la versión exacta que existía al momento de firmar.

CREATE TABLE IF NOT EXISTS crm.consent_document (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  kind           text        NOT NULL,
  version_number integer     NOT NULL DEFAULT 1,
  title          text        NOT NULL,
  body           text        NOT NULL,
  active         boolean     NOT NULL DEFAULT true,
  supersedes_id  uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- una sola versión activa por tipo
CREATE UNIQUE INDEX IF NOT EXISTS consent_document_active_kind
  ON crm.consent_document (tenant_id, kind) WHERE active;

-- de solo inserción: una firma no se edita ni se borra
CREATE TABLE IF NOT EXISTS crm.consent_signature (
  tenant_id          uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id         uuid        NOT NULL,
  consent_document_id uuid       NOT NULL,
  signed_at          timestamptz NOT NULL DEFAULT now(),
  source             text        NOT NULL DEFAULT 'portal',
  ip                 text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid,
  version            integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS consent_signature_patient_doc
  ON crm.consent_signature (tenant_id, patient_id, consent_document_id);

DROP TRIGGER IF EXISTS consent_signature_immutable ON crm.consent_signature;
CREATE TRIGGER consent_signature_immutable BEFORE UPDATE OR DELETE ON crm.consent_signature
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['consent_document', 'consent_signature'] LOOP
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
