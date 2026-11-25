-- 0010 — Ventas y presupuestos.
--
-- Dos ideas sostienen este esquema:
--  1. el descuento es una **línea negativa con motivo**, no un porcentaje suelto;
--  2. la venta guarda el **precio congelado**: cambiar el catálogo no toca lo ya vendido.

CREATE SCHEMA IF NOT EXISTS sales;

CREATE TABLE IF NOT EXISTS sales.quote (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id    uuid        NOT NULL,
  patient_id   uuid        NOT NULL,
  status       text        NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'sent', 'accepted', 'converted', 'expired', 'cancelled')),
  currency     text        NOT NULL DEFAULT 'ARS',
  valid_until  date,
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS sales.quote_line (
  tenant_id    uuid    NOT NULL,
  id           uuid    NOT NULL DEFAULT gen_random_uuid(),
  quote_id     uuid    NOT NULL,
  kind         text    NOT NULL DEFAULT 'service' CHECK (kind IN ('service', 'product', 'package', 'discount')),
  service_id   uuid,
  description  text    NOT NULL,
  quantity     integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_minor   bigint  NOT NULL,
  -- el descuento es negativo; el resto, positivo
  total_minor  bigint  NOT NULL,
  reason       text,
  sort_order   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT quote_line_discount_reason CHECK (kind <> 'discount' OR reason IS NOT NULL),
  CONSTRAINT quote_line_discount_negative CHECK (kind <> 'discount' OR total_minor < 0)
);

CREATE INDEX IF NOT EXISTS quote_line_quote_idx ON sales.quote_line (tenant_id, quote_id);

CREATE TABLE IF NOT EXISTS sales.sale (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id   uuid        NOT NULL,
  patient_id  uuid        NOT NULL,
  quote_id    uuid,
  status      text        NOT NULL DEFAULT 'open'
                CHECK (status IN ('open', 'cancelled')),
  total_minor bigint      NOT NULL,
  currency    text        NOT NULL DEFAULT 'ARS',
  converted_at timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS sales.sale_line (
  tenant_id   uuid    NOT NULL,
  id          uuid    NOT NULL DEFAULT gen_random_uuid(),
  sale_id     uuid    NOT NULL,
  quote_line_id uuid,
  kind        text    NOT NULL,
  service_id  uuid,
  description text    NOT NULL,
  quantity    integer NOT NULL,
  -- precio congelado al momento de la venta
  unit_minor  bigint  NOT NULL,
  total_minor bigint  NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS sale_line_sale_idx ON sales.sale_line (tenant_id, sale_id);
CREATE INDEX IF NOT EXISTS sale_patient_idx ON sales.sale (tenant_id, patient_id, converted_at DESC);

---- un presupuesto se convierte una sola vez
CREATE UNIQUE INDEX IF NOT EXISTS sale_quote_unique
  ON sales.sale (tenant_id, quote_id) WHERE quote_id IS NOT NULL;

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['quote', 'quote_line', 'sale', 'sale_line'] LOOP
    EXECUTE format('ALTER TABLE sales.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE sales.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON sales.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON sales.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON sales.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON sales.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA sales TO aurea_app, aurea_ro;
