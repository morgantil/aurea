-- 0035 — Comisión al derivador, honorarios por categoría y reversa (CMS-02, CMS-04, CMS-06, CMS-07).
--
-- Todo queda dentro del esquema `staff`: el derivador y la categoría profesional son datos de cómo
-- se paga, no de la agenda ni del profesional en sí, así el módulo no toca el esquema de otro.

ALTER TABLE staff.commission_entry
  ADD COLUMN IF NOT EXISTS concept text NOT NULL DEFAULT 'commission',
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reversed_reason text;

ALTER TABLE staff.commission_entry DROP CONSTRAINT IF EXISTS commission_entry_concept_check;
ALTER TABLE staff.commission_entry
  ADD CONSTRAINT commission_entry_concept_check CHECK (concept IN ('commission', 'referral', 'fee'));

-- antes, un turno devengaba comisión una sola vez por profesional; ahora un mismo profesional puede
-- tener hasta tres conceptos distintos del mismo turno (comisión, derivador, honorario)
DROP INDEX IF EXISTS staff.commission_entry_once;
CREATE UNIQUE INDEX commission_entry_once
  ON staff.commission_entry (tenant_id, appointment_id, professional_id, concept);

CREATE TABLE IF NOT EXISTS staff.appointment_referral (
  tenant_id      uuid NOT NULL,
  appointment_id uuid NOT NULL,
  referred_by_id uuid NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  PRIMARY KEY (tenant_id, appointment_id)
);

CREATE TABLE IF NOT EXISTS staff.professional_category (
  tenant_id       uuid NOT NULL,
  professional_id uuid NOT NULL,
  category        text NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  PRIMARY KEY (tenant_id, professional_id)
);

CREATE TABLE IF NOT EXISTS staff.fee_rate (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  category    text        NOT NULL,
  value_minor bigint      NOT NULL CHECK (value_minor >= 0),
  currency    text        NOT NULL DEFAULT 'ARS',
  valid_from  date        NOT NULL DEFAULT current_date,
  valid_to    date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT fee_rate_range CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS fee_rate_lookup ON staff.fee_rate (tenant_id, category, valid_from DESC);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['appointment_referral', 'professional_category', 'fee_rate'] LOOP
    EXECUTE format('ALTER TABLE staff.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE staff.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON staff.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON staff.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON staff.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON staff.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;
