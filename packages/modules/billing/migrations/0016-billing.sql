-- 0016 — Suscripciones, límites por plan y facturación del SaaS.
--
-- `platform.plan_limit` es global (no lleva tenant): pertenece al catálogo de planes y se protege
-- por rol. `billing.*` es de negocio y lleva aislamiento por tenant.

CREATE SCHEMA IF NOT EXISTS billing;

CREATE TABLE IF NOT EXISTS platform.plan_limit (
  plan_code  text    NOT NULL,
  metric     text    NOT NULL CHECK (metric IN ('seats', 'branches', 'patients', 'storage_mb', 'messages_month', 'documents')),
  -- nulo significa sin límite
  limit_value bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_code, metric)
);

CREATE TABLE IF NOT EXISTS billing.subscription (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  plan_code            text        NOT NULL,
  status               text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'cancelled', 'trial')),
  price_minor          bigint      NOT NULL DEFAULT 0,
  currency             text        NOT NULL DEFAULT 'ARS',
  seats                integer     NOT NULL DEFAULT 1 CHECK (seats >= 1),
  current_period_start date        NOT NULL DEFAULT current_date,
  current_period_end   date        NOT NULL,
  trial_ends_at        timestamptz,
  cancelled_at         timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT subscription_period CHECK (current_period_end > current_period_start)
);

-- una sola suscripción viva por negocio
CREATE UNIQUE INDEX IF NOT EXISTS subscription_one_active
  ON billing.subscription (tenant_id) WHERE status IN ('active', 'past_due', 'trial');

CREATE TABLE IF NOT EXISTS billing.invoice (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  number         text        NOT NULL,
  period_start   date        NOT NULL,
  period_end     date        NOT NULL,
  subtotal_minor bigint      NOT NULL,
  credit_minor   bigint      NOT NULL DEFAULT 0,
  total_minor    bigint      NOT NULL,
  currency       text        NOT NULL DEFAULT 'ARS',
  status         text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'paid', 'void')),
  detail         jsonb       NOT NULL DEFAULT '[]'::jsonb,
  issued_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT invoice_number_unique UNIQUE (tenant_id, number)
);

DROP TRIGGER IF EXISTS invoice_immutable ON billing.invoice;
CREATE TRIGGER invoice_immutable BEFORE UPDATE OR DELETE ON billing.invoice
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['subscription', 'invoice'] LOOP
    EXECUTE format('ALTER TABLE billing.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE billing.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON billing.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON billing.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON billing.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON billing.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA billing TO aurea_app, aurea_ro;

-- límites de los planes que existen hoy
INSERT INTO platform.plan_limit (plan_code, metric, limit_value) VALUES
  ('esencial', 'seats', 3),
  ('esencial', 'branches', 1),
  ('esencial', 'patients', 500),
  ('esencial', 'storage_mb', 2048),
  ('esencial', 'messages_month', 500),
  ('profesional', 'seats', 10),
  ('profesional', 'branches', 3),
  ('profesional', 'patients', 5000),
  ('profesional', 'storage_mb', 20480),
  ('profesional', 'messages_month', 5000),
  ('estudio', 'seats', NULL),
  ('estudio', 'branches', NULL),
  ('estudio', 'patients', NULL),
  ('estudio', 'storage_mb', 102400),
  ('estudio', 'messages_month', NULL)
ON CONFLICT (plan_code, metric) DO NOTHING;
