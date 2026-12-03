-- 0051 — Check-in y pantalla de llamado (AGE-10, AGE-11, HU-051).
--
-- Cola unificada de sala de espera: con turno o espontáneo. El número de turno es correlativo por
-- sucursal y por día — es lo único que ve la pantalla pública, nunca el nombre del paciente.

CREATE TABLE IF NOT EXISTS scheduling.checkin (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id       uuid        NOT NULL,
  patient_id      uuid        NOT NULL,
  appointment_id  uuid,
  kind            text        NOT NULL DEFAULT 'walk_in' CHECK (kind IN ('appointment', 'walk_in')),
  ticket_number   integer     NOT NULL,
  status          text        NOT NULL DEFAULT 'waiting'
                    CHECK (status IN ('waiting', 'called', 'done', 'left')),
  checked_in_at   timestamptz NOT NULL DEFAULT now(),
  called_at       timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS checkin_branch_queue_idx
  ON scheduling.checkin (tenant_id, branch_id, status, checked_in_at);

ALTER TABLE scheduling.checkin ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.checkin FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.checkin;
CREATE POLICY tenant_isolation ON scheduling.checkin
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.checkin TO aurea_app;
GRANT SELECT ON scheduling.checkin TO aurea_ro;
