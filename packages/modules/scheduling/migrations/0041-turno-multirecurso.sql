-- 0041 — Turno que reserva varios recursos a la vez (AGE-04, HU-002).
--
-- `scheduling.appointment.resource_id` solo admite uno. Esta tabla es la lista completa de
-- recursos que ocupa un turno; la garantía de no superposición vive acá, en la base, igual que ya
-- vivía en `appointment` para el recurso único.

CREATE TABLE IF NOT EXISTS scheduling.appointment_resource (
  tenant_id      uuid        NOT NULL,
  appointment_id uuid        NOT NULL,
  resource_id    uuid        NOT NULL,
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  status         text        NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, appointment_id, resource_id),
  CONSTRAINT appointment_resource_range CHECK (ends_at > starts_at)
);

-- nombre distinto del de `scheduling.appointment` (`appointment_resource_no_overlap`): el índice
-- que respalda un EXCLUDE se nombra por esquema, no por tabla, y los dos nombres chocaban.
ALTER TABLE scheduling.appointment_resource
  DROP CONSTRAINT IF EXISTS appointment_resource_resource_no_overlap;
ALTER TABLE scheduling.appointment_resource
  ADD CONSTRAINT appointment_resource_resource_no_overlap
  EXCLUDE USING gist (
    tenant_id WITH =,
    resource_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status <> 'cancelled');

CREATE INDEX IF NOT EXISTS appointment_resource_appointment_idx
  ON scheduling.appointment_resource (tenant_id, appointment_id);

-- se completa con lo que ya había en `appointment.resource_id`, para que el turno existente quede
-- igual de protegido por la tabla nueva y no solo por la restricción vieja de una sola columna.
INSERT INTO scheduling.appointment_resource (tenant_id, appointment_id, resource_id, starts_at, ends_at, status)
SELECT tenant_id, id, resource_id, starts_at, ends_at, status
  FROM scheduling.appointment
 WHERE resource_id IS NOT NULL
ON CONFLICT (tenant_id, appointment_id, resource_id) DO NOTHING;

-- mantiene la tabla nueva al día con cualquier cambio de horario o estado del turno (cancelar,
-- reprogramar el estado, etc.) sin depender de que cada caso de uso se acuerde de hacerlo él mismo.
CREATE OR REPLACE FUNCTION scheduling.sync_appointment_resource() RETURNS trigger AS $$
BEGIN
  UPDATE scheduling.appointment_resource
     SET starts_at = NEW.starts_at, ends_at = NEW.ends_at, status = NEW.status
   WHERE tenant_id = NEW.tenant_id AND appointment_id = NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS appointment_resource_sync ON scheduling.appointment;
CREATE TRIGGER appointment_resource_sync
  AFTER UPDATE OF starts_at, ends_at, status ON scheduling.appointment
  FOR EACH ROW EXECUTE FUNCTION scheduling.sync_appointment_resource();

ALTER TABLE scheduling.appointment_resource ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.appointment_resource FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.appointment_resource;
CREATE POLICY tenant_isolation ON scheduling.appointment_resource
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.appointment_resource TO aurea_app;
GRANT SELECT ON scheduling.appointment_resource TO aurea_ro;
