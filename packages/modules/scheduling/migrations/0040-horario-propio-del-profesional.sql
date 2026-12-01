-- 0040 — Horario propio del profesional, con excepciones por fecha (RRH-03).
--
-- Orden de resolución, de más específico a más general: excepción de la fecha puntual > plantilla
-- propia del profesional para ese día de semana > plantilla de la sucursal > sin restricción.

ALTER TABLE scheduling.business_hours ADD COLUMN IF NOT EXISTS professional_id uuid;

-- la restricción de unicidad original (un horario por sucursal y día) solo vale para las filas
-- "de sucursal" (sin profesional); las propias de un profesional se identifican por su propio id
DROP INDEX IF EXISTS scheduling.business_hours_branch_day;
CREATE UNIQUE INDEX IF NOT EXISTS business_hours_branch_day
  ON scheduling.business_hours (tenant_id, branch_id, weekday) WHERE professional_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS business_hours_professional_day
  ON scheduling.business_hours (tenant_id, professional_id, weekday) WHERE professional_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS scheduling.schedule_exception (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid        NOT NULL,
  on_date         date        NOT NULL,
  opens_at        time,
  closes_at       time,
  closed          boolean     NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT schedule_exception_shape CHECK (
    (closed AND opens_at IS NULL AND closes_at IS NULL) OR
    (NOT closed AND opens_at IS NOT NULL AND closes_at IS NOT NULL AND closes_at > opens_at)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS schedule_exception_professional_date
  ON scheduling.schedule_exception (tenant_id, professional_id, on_date);

ALTER TABLE scheduling.schedule_exception ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.schedule_exception FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.schedule_exception;
CREATE POLICY tenant_isolation ON scheduling.schedule_exception
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.schedule_exception TO aurea_app;
GRANT SELECT ON scheduling.schedule_exception TO aurea_ro;
