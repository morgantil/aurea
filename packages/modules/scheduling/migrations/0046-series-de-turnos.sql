-- 0046 — Series y recurrencias de turnos (AGE-12, HU-041).
--
-- La serie es solo el patrón que generó las ocurrencias; cada ocurrencia sigue siendo una fila
-- normal de scheduling.appointment, con las mismas garantías de no-superposición de siempre.

CREATE TABLE IF NOT EXISTS scheduling.appointment_series (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id        uuid        NOT NULL,
  patient_id       uuid        NOT NULL,
  service_id       uuid        NOT NULL,
  professional_id  uuid        NOT NULL,
  resource_id      uuid,
  interval_weeks   integer     NOT NULL CHECK (interval_weeks > 0),
  occurrences      integer     NOT NULL CHECK (occurrences > 0),
  duration_minutes integer     NOT NULL CHECK (duration_minutes > 0),
  first_starts_at  timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE scheduling.appointment
  ADD COLUMN IF NOT EXISTS series_id uuid,
  ADD COLUMN IF NOT EXISTS series_index integer;

CREATE INDEX IF NOT EXISTS appointment_series_idx
  ON scheduling.appointment (tenant_id, series_id) WHERE series_id IS NOT NULL;

ALTER TABLE scheduling.appointment_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.appointment_series FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.appointment_series;
CREATE POLICY tenant_isolation ON scheduling.appointment_series
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.appointment_series TO aurea_app;
GRANT SELECT ON scheduling.appointment_series TO aurea_ro;
