-- 0008 — Catálogo y precios.
--
-- El precio no se edita: se versiona con vigencia. Cambiar el precio de hoy no puede alterar lo
-- que se vendió ayer, y eso solo se sostiene si el precio es un registro con fecha.

CREATE SCHEMA IF NOT EXISTS catalog;

CREATE TABLE IF NOT EXISTS catalog.category (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  name       text    NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT category_name_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS catalog.service (
  tenant_id        uuid    NOT NULL,
  id               uuid    NOT NULL DEFAULT gen_random_uuid(),
  code             text    NOT NULL,
  name             text    NOT NULL,
  category_id      uuid,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0 AND duration_minutes <= 1440),
  description      text,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid,
  version          integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT service_code_unique UNIQUE (tenant_id, code)
);

CREATE INDEX IF NOT EXISTS service_name_trgm ON catalog.service USING gin (name gin_trgm_ops);

-- sucursal en cero significa "precio del negocio": se usa cuando la sucursal no define uno
CREATE TABLE IF NOT EXISTS catalog.service_price (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  service_id   uuid        NOT NULL,
  branch_id    uuid        NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  amount_minor bigint      NOT NULL CHECK (amount_minor >= 0),
  currency     text        NOT NULL DEFAULT 'ARS',
  valid_from   date        NOT NULL DEFAULT current_date,
  valid_to     date,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT service_price_range CHECK (valid_to IS NULL OR valid_to >= valid_from)
);

-- dos precios del mismo servicio y sucursal no pueden pisarse en el tiempo
ALTER TABLE catalog.service_price
  DROP CONSTRAINT IF EXISTS service_price_no_overlap;
ALTER TABLE catalog.service_price
  ADD CONSTRAINT service_price_no_overlap
  EXCLUDE USING gist (
    tenant_id WITH =,
    service_id WITH =,
    branch_id WITH =,
    daterange(valid_from, COALESCE(valid_to, 'infinity'::date), '[]') WITH &&
  );

CREATE INDEX IF NOT EXISTS service_price_lookup
  ON catalog.service_price (tenant_id, service_id, branch_id, valid_from DESC);

CREATE TABLE IF NOT EXISTS catalog.package (
  tenant_id    uuid    NOT NULL,
  id           uuid    NOT NULL DEFAULT gen_random_uuid(),
  code         text    NOT NULL,
  name         text    NOT NULL,
  price_minor  bigint  NOT NULL CHECK (price_minor >= 0),
  currency     text    NOT NULL DEFAULT 'ARS',
  valid_from   date    NOT NULL DEFAULT current_date,
  valid_to     date,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT package_code_unique UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS catalog.package_item (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  package_id uuid    NOT NULL,
  service_id uuid    NOT NULL,
  quantity   integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['category', 'service', 'service_price', 'package', 'package_item'] LOOP
    EXECUTE format('ALTER TABLE catalog.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE catalog.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON catalog.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON catalog.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON catalog.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON catalog.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA catalog TO aurea_app, aurea_ro;
