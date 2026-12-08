-- 0066 — Versionado de plantillas de ficha (REG-05).
--
-- `records.template` sigue siendo el estado vigente (lo que lee `startRecord` para una ficha
-- nueva); `records.template_version` es el historial de solo inserción — publicar una versión
-- nueva nunca altera una fila ya escrita.

ALTER TABLE records.template ADD COLUMN IF NOT EXISTS current_version integer NOT NULL DEFAULT 1;
ALTER TABLE records.record ADD COLUMN IF NOT EXISTS template_version integer;

CREATE TABLE IF NOT EXISTS records.template_version (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  template_id    uuid        NOT NULL,
  version_number integer     NOT NULL,
  name           text        NOT NULL,
  specialty      text,
  fields         jsonb       NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT template_version_unique UNIQUE (tenant_id, template_id, version_number)
);

DROP TRIGGER IF EXISTS template_version_immutable ON records.template_version;
CREATE TRIGGER template_version_immutable BEFORE UPDATE OR DELETE ON records.template_version
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

ALTER TABLE records.template_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE records.template_version FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON records.template_version;
CREATE POLICY tenant_isolation ON records.template_version
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON records.template_version TO aurea_app;
GRANT SELECT ON records.template_version TO aurea_ro;

-- plantillas ya creadas antes de esta migración: se les da su versión 1 retroactiva, con los
-- campos que tenían hasta ahora, para que el historial no arranque vacío para ellas.
INSERT INTO records.template_version (tenant_id, template_id, version_number, name, specialty, fields, created_by)
SELECT tenant_id, id, 1, name, specialty, fields, created_by
  FROM records.template
 WHERE NOT EXISTS (
   SELECT 1 FROM records.template_version tv
    WHERE tv.tenant_id = records.template.tenant_id AND tv.template_id = records.template.id
 );
