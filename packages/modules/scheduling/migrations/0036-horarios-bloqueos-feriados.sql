-- 0036 — Horarios de atención, bloqueos, feriados y sobrecupo (AGE-06, AGE-18, AGE-19).
--
-- Sin horario configurado, la sucursal está abierta siempre: la ausencia de configuración nunca
-- es una restricción sorpresa (mismo criterio que `billing.assertCanAdd` sin plan).

CREATE TABLE IF NOT EXISTS scheduling.business_hours (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid        NOT NULL,
  -- 0 = domingo .. 6 = sábado, igual que Date#getUTCDay()
  weekday    smallint    NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  opens_at   time        NOT NULL,
  closes_at  time        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT business_hours_range CHECK (closes_at > opens_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS business_hours_branch_day
  ON scheduling.business_hours (tenant_id, branch_id, weekday);

CREATE TABLE IF NOT EXISTS scheduling.holiday (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid        NOT NULL,
  on_date    date        NOT NULL,
  name       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS holiday_branch_date
  ON scheduling.holiday (tenant_id, branch_id, on_date);

-- el bloqueo es flexible: con professional_id bloquea solo a esa persona, con resource_id solo
-- ese recurso, sin ninguno de los dos bloquea toda la sucursal (un cierre extraordinario)
CREATE TABLE IF NOT EXISTS scheduling.block (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id       uuid        NOT NULL,
  professional_id uuid,
  resource_id     uuid,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  reason          text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT block_range CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS block_lookup
  ON scheduling.block (tenant_id, branch_id, starts_at, ends_at);

-- motivo del sobrecupo (AGE-19): se guarda en el turno, no en una tabla aparte
ALTER TABLE scheduling.appointment ADD COLUMN IF NOT EXISTS overbook_reason text;

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['business_hours', 'holiday', 'block'] LOOP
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
