-- 0056 — Unificación de duplicados (CLI-04).
--
-- El secundario no se borra ni se vacía: queda como alias (`alias_of`) del principal, con todas
-- sus referencias movibles reapuntadas. `crm.patient_merge` guarda, por fusión, exactamente qué
-- filas se movieron (tabla + id) para poder deshacerla sin adivinar.

ALTER TABLE crm.patient ADD COLUMN IF NOT EXISTS alias_of uuid;
CREATE INDEX IF NOT EXISTS patient_alias_of_idx ON crm.patient (tenant_id, alias_of)
  WHERE alias_of IS NOT NULL;

CREATE TABLE IF NOT EXISTS crm.patient_merge (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  primary_patient_id   uuid        NOT NULL,
  secondary_patient_id uuid        NOT NULL,
  moved                jsonb       NOT NULL,
  undone_at            timestamptz,
  undone_by            uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS patient_merge_secondary_idx
  ON crm.patient_merge (tenant_id, secondary_patient_id);

ALTER TABLE crm.patient_merge ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.patient_merge FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON crm.patient_merge;
CREATE POLICY tenant_isolation ON crm.patient_merge
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON crm.patient_merge TO aurea_app;
GRANT SELECT ON crm.patient_merge TO aurea_ro;
