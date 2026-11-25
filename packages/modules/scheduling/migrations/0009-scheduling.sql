-- 0009 — Agenda, recursos y atención.
--
-- La garantía central: **la base impide dos turnos superpuestos** sobre el mismo recurso o el
-- mismo profesional. No depende de que la aplicación lo verifique a tiempo.

CREATE SCHEMA IF NOT EXISTS scheduling;

CREATE TABLE IF NOT EXISTS scheduling.resource (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid    NOT NULL,
  name       text    NOT NULL,
  kind       text    NOT NULL DEFAULT 'room' CHECK (kind IN ('room', 'equipment', 'chair')),
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS scheduling.professional (
  tenant_id   uuid    NOT NULL,
  id          uuid    NOT NULL DEFAULT gen_random_uuid(),
  branch_id   uuid    NOT NULL,
  user_id     uuid,
  full_name   text    NOT NULL,
  specialty   text,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS scheduling.appointment (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id       uuid        NOT NULL,
  patient_id      uuid        NOT NULL,
  service_id      uuid        NOT NULL,
  professional_id uuid        NOT NULL,
  resource_id     uuid,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text        NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'confirmed', 'in_room', 'attended', 'no_show', 'cancelled', 'rescheduled')),
  price_minor     bigint      NOT NULL DEFAULT 0,
  currency        text        NOT NULL DEFAULT 'ARS',
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT appointment_range CHECK (ends_at > starts_at)
);

-- un recurso no puede tener dos turnos vivos en el mismo rango de tiempo
ALTER TABLE scheduling.appointment
  DROP CONSTRAINT IF EXISTS appointment_resource_no_overlap;
ALTER TABLE scheduling.appointment
  ADD CONSTRAINT appointment_resource_no_overlap
  EXCLUDE USING gist (
    tenant_id WITH =,
    resource_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (resource_id IS NOT NULL AND status <> 'cancelled');

-- tampoco un profesional, aunque cambie de gabinete
ALTER TABLE scheduling.appointment
  DROP CONSTRAINT IF EXISTS appointment_professional_no_overlap;
ALTER TABLE scheduling.appointment
  ADD CONSTRAINT appointment_professional_no_overlap
  EXCLUDE USING gist (
    tenant_id WITH =,
    professional_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status <> 'cancelled');

CREATE INDEX IF NOT EXISTS appointment_day_idx
  ON scheduling.appointment (tenant_id, branch_id, starts_at);
CREATE INDEX IF NOT EXISTS appointment_patient_idx
  ON scheduling.appointment (tenant_id, patient_id, starts_at DESC);

CREATE TABLE IF NOT EXISTS scheduling.appointment_status_history (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  appointment_id uuid        NOT NULL,
  from_status    text,
  to_status      text        NOT NULL,
  reason         text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['resource', 'professional', 'appointment', 'appointment_status_history'] LOOP
    EXECUTE format('ALTER TABLE scheduling.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE scheduling.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON scheduling.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON scheduling.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON scheduling.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA scheduling TO aurea_app, aurea_ro;
