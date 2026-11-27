-- 0019 — Comisiones y liquidación de profesionales.
--
-- La comisión se devenga sobre el **turno atendido**, no sobre la venta: un profesional cobra por
-- lo que hizo, aunque la venta se cobre después o nunca. La regla tiene vigencia, como el precio.

CREATE SCHEMA IF NOT EXISTS staff;

CREATE TABLE IF NOT EXISTS staff.commission_rule (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid        NOT NULL,
  scope           text        NOT NULL DEFAULT 'all' CHECK (scope IN ('all', 'service', 'category')),
  service_id      uuid,
  category_id     uuid,
  kind            text        NOT NULL CHECK (kind IN ('percent', 'fixed')),
  -- porcentaje en puntos básicos (3000 = 30 %) o importe fijo en centavos
  value           bigint      NOT NULL CHECK (value >= 0),
  valid_from      date        NOT NULL DEFAULT current_date,
  valid_to        date,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT rule_scope_target CHECK (
    (scope = 'all') OR (scope = 'service' AND service_id IS NOT NULL) OR (scope = 'category' AND category_id IS NOT NULL)
  ),
  CONSTRAINT rule_percent_range CHECK (kind <> 'percent' OR value <= 10000),
  CONSTRAINT rule_range CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

CREATE INDEX IF NOT EXISTS rule_lookup ON staff.commission_rule (tenant_id, professional_id, valid_from DESC);

CREATE TABLE IF NOT EXISTS staff.commission_entry (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid        NOT NULL,
  appointment_id  uuid        NOT NULL,
  rule_id         uuid,
  base_minor      bigint      NOT NULL CHECK (base_minor >= 0),
  amount_minor    bigint      NOT NULL CHECK (amount_minor >= 0),
  currency        text        NOT NULL DEFAULT 'ARS',
  earned_on       date        NOT NULL,
  status          text        NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued', 'settled', 'reversed')),
  settlement_id   uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- un turno devenga comisión una sola vez
CREATE UNIQUE INDEX IF NOT EXISTS commission_entry_once
  ON staff.commission_entry (tenant_id, appointment_id, professional_id);

CREATE INDEX IF NOT EXISTS commission_entry_pending
  ON staff.commission_entry (tenant_id, professional_id, earned_on) WHERE status = 'accrued';

CREATE TABLE IF NOT EXISTS staff.settlement (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid        NOT NULL,
  period_start    date        NOT NULL,
  period_end      date        NOT NULL,
  total_minor     bigint      NOT NULL,
  currency        text        NOT NULL DEFAULT 'ARS',
  status          text        NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'paid', 'void')),
  detail          jsonb       NOT NULL DEFAULT '[]'::jsonb,
  paid_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT settlement_period CHECK (period_end >= period_start)
);

-- una liquidación por profesional y período
CREATE UNIQUE INDEX IF NOT EXISTS settlement_period_unique
  ON staff.settlement (tenant_id, professional_id, period_start, period_end) WHERE status <> 'void';

DROP TRIGGER IF EXISTS settlement_immutable ON staff.settlement;
CREATE TRIGGER settlement_immutable BEFORE UPDATE OR DELETE ON staff.settlement
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['commission_rule', 'commission_entry', 'settlement'] LOOP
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

GRANT USAGE ON SCHEMA staff TO aurea_app, aurea_ro;
