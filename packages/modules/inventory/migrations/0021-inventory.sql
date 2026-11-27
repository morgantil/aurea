-- 0021 — Inventario.
--
-- El stock no se edita: se mueve. Cada cambio es un movimiento con motivo, y la cantidad actual es
-- la suma de los movimientos. Así siempre se puede explicar por qué hay lo que hay.

CREATE SCHEMA IF NOT EXISTS inventory;

CREATE TABLE IF NOT EXISTS inventory.product (
  tenant_id    uuid    NOT NULL,
  id           uuid    NOT NULL DEFAULT gen_random_uuid(),
  code         text    NOT NULL,
  name         text    NOT NULL,
  unit         text    NOT NULL DEFAULT 'unit' CHECK (unit IN ('unit', 'ml', 'g', 'box', 'session')),
  cost_minor   bigint  NOT NULL DEFAULT 0 CHECK (cost_minor >= 0),
  price_minor  bigint  NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  track_stock  boolean NOT NULL DEFAULT true,
  min_stock    numeric(14,3) NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT product_code_unique UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS inventory.stock (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid    NOT NULL,
  product_id uuid    NOT NULL,
  quantity   numeric(14,3) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT stock_unique UNIQUE (tenant_id, branch_id, product_id)
);

CREATE TABLE IF NOT EXISTS inventory.movement (
  tenant_id   uuid    NOT NULL,
  id          uuid    NOT NULL DEFAULT gen_random_uuid(),
  branch_id   uuid    NOT NULL,
  product_id  uuid    NOT NULL,
  kind        text    NOT NULL CHECK (kind IN ('in', 'out', 'adjust', 'transfer_in', 'transfer_out')),
  quantity    numeric(14,3) NOT NULL CHECK (quantity > 0),
  reason      text,
  reference   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS movement_product ON inventory.movement (tenant_id, product_id, created_at DESC);

-- qué consume cada tratamiento, para descontar al atender
CREATE TABLE IF NOT EXISTS inventory.service_consumption (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  service_id uuid    NOT NULL,
  product_id uuid    NOT NULL,
  quantity   numeric(14,3) NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT consumption_unique UNIQUE (tenant_id, service_id, product_id)
);

DROP TRIGGER IF EXISTS movement_immutable ON inventory.movement;
CREATE TRIGGER movement_immutable BEFORE UPDATE OR DELETE ON inventory.movement
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['product', 'stock', 'movement', 'service_consumption'] LOOP
    EXECUTE format('ALTER TABLE inventory.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE inventory.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON inventory.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON inventory.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON inventory.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA inventory TO aurea_app, aurea_ro;
