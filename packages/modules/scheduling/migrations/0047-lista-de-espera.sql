-- 0047 — Lista de espera (AGE-13, HU-042).

CREATE TABLE IF NOT EXISTS scheduling.waitlist_entry (
  tenant_id          uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id          uuid        NOT NULL,
  patient_id         uuid        NOT NULL,
  service_id         uuid        NOT NULL,
  -- preferencia, no filtro obligatorio: nulo = cualquier profesional disponible esa franja
  professional_id    uuid,
  -- 0 = domingo .. 6 = sábado, igual que el resto de la agenda
  preferred_weekdays smallint[]  NOT NULL CHECK (array_length(preferred_weekdays, 1) > 0),
  preferred_from     time        NOT NULL,
  preferred_to       time        NOT NULL,
  status             text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  version            integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT waitlist_entry_range CHECK (preferred_to > preferred_from)
);

CREATE INDEX IF NOT EXISTS waitlist_entry_branch_idx
  ON scheduling.waitlist_entry (tenant_id, branch_id) WHERE status = 'open';

ALTER TABLE scheduling.waitlist_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.waitlist_entry FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.waitlist_entry;
CREATE POLICY tenant_isolation ON scheduling.waitlist_entry
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.waitlist_entry TO aurea_app;
GRANT SELECT ON scheduling.waitlist_entry TO aurea_ro;
