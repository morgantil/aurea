-- 0025 — Proveedores y compras con costo (INV-07/INV-08, HU-132).
--
-- Relevado en vivo contra SIAP: "compra" no es un documento separado de la recepción, es la
-- recepción misma con proveedor, precio unitario y factura — por eso estos tres campos se agregan
-- al lote que ya existe (HU-126) en lugar de crear una entidad "compra" paralela. "Costo promedio
-- ponderado" tampoco existe en SIAP: el valorizado es por lote, a su propio precio.

CREATE TABLE IF NOT EXISTS inventory.supplier (
  tenant_id   uuid NOT NULL,
  id          uuid NOT NULL DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  address     text,
  phone       text,
  email       text,
  contact     text,
  condition   text,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE inventory.supplier ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.supplier FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON inventory.supplier;
CREATE POLICY tenant_isolation ON inventory.supplier
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.supplier TO aurea_app;
GRANT SELECT ON inventory.supplier TO aurea_ro;

ALTER TABLE inventory.lot ADD COLUMN IF NOT EXISTS supplier_id uuid;
ALTER TABLE inventory.lot ADD COLUMN IF NOT EXISTS unit_cost_minor bigint;
ALTER TABLE inventory.lot ADD COLUMN IF NOT EXISTS invoice_number text;
