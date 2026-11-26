-- 0014 — Archivos y adjuntos.
--
-- El binario nunca vive en la base: se guarda en el almacenamiento de objetos y acá queda el
-- registro con su dueño, su tipo y su integridad. Borrar es lógico: la fila queda.

CREATE SCHEMA IF NOT EXISTS documents;

CREATE TABLE IF NOT EXISTS documents.document (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  owner_type    text        NOT NULL CHECK (owner_type IN ('patient', 'record', 'appointment', 'sale', 'supplier', 'tenant')),
  owner_id      uuid        NOT NULL,
  branch_id     uuid,
  filename      text        NOT NULL,
  content_type  text        NOT NULL,
  size_bytes    bigint      NOT NULL CHECK (size_bytes > 0),
  sha256        text        NOT NULL,
  storage_key   text        NOT NULL,
  status        text        NOT NULL DEFAULT 'stored' CHECK (status IN ('stored', 'deleted', 'quarantined')),
  deleted_at    timestamptz,
  deleted_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT document_deleted_reason CHECK (status <> 'deleted' OR deleted_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS document_owner
  ON documents.document (tenant_id, owner_type, owner_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS document_storage_key
  ON documents.document (tenant_id, storage_key);

-- datos de la subida: quién, desde dónde y con qué resultado
CREATE TABLE IF NOT EXISTS documents.upload_log (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  document_id uuid,
  filename    text        NOT NULL,
  content_type text       NOT NULL,
  size_bytes  bigint      NOT NULL,
  accepted    boolean     NOT NULL,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

DROP TRIGGER IF EXISTS upload_log_immutable ON documents.upload_log;
CREATE TRIGGER upload_log_immutable BEFORE UPDATE OR DELETE ON documents.upload_log
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['document', 'upload_log'] LOOP
    EXECUTE format('ALTER TABLE documents.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE documents.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON documents.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON documents.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON documents.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON documents.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA documents TO aurea_app, aurea_ro;
