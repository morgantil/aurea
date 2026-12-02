-- 0048 — Fichaje del personal (RRH-05, HU-044).
--
-- Primera tabla real del módulo hr. Corregir un fichaje nunca lo borra ni le cambia la hora:
-- queda "superseded", y la corrección es una fila nueva enlazada por corrects_id — mismo patrón
-- que records.record (enmiendas) y documents.document (versiones).

CREATE SCHEMA IF NOT EXISTS hr;

CREATE TABLE IF NOT EXISTS hr.time_entry (
  tenant_id          uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id    uuid        NOT NULL,
  kind               text        NOT NULL CHECK (kind IN ('check_in', 'check_out')),
  recorded_at        timestamptz NOT NULL,
  status             text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded')),
  corrects_id        uuid,
  correction_reason  text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT time_entry_correction_reason CHECK (corrects_id IS NULL OR correction_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS time_entry_professional_idx
  ON hr.time_entry (tenant_id, professional_id, recorded_at DESC);

ALTER TABLE hr.time_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE hr.time_entry FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hr.time_entry;
CREATE POLICY tenant_isolation ON hr.time_entry
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON hr.time_entry TO aurea_app;
GRANT SELECT ON hr.time_entry TO aurea_ro;
GRANT USAGE ON SCHEMA hr TO aurea_app, aurea_ro;
