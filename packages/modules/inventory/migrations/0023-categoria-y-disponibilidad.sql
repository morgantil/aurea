-- 0023 — Categoría y disponibilidad por sucursal de un producto (CAT-02).
--
-- `inventory.product` ya es el "producto vendible" que pide el requisito: nombre, unidad, costo
-- y precio. Faltaba la categoría (apunta a `catalog.category` por id, sin FK real entre
-- esquemas — mismo criterio que `scheduling.appointment.service_id` hacia `catalog.service`) y
-- la disponibilidad por sucursal, mismo patrón que `catalog.service_branch` (CAT-09, HU-103).

ALTER TABLE inventory.product ADD COLUMN IF NOT EXISTS category_id uuid;

CREATE TABLE IF NOT EXISTS inventory.product_branch (
  tenant_id  uuid NOT NULL,
  product_id uuid NOT NULL,
  branch_id  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (tenant_id, product_id, branch_id)
);

ALTER TABLE inventory.product_branch ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.product_branch FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON inventory.product_branch;
CREATE POLICY tenant_isolation ON inventory.product_branch
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory.product_branch TO aurea_app;
GRANT SELECT ON inventory.product_branch TO aurea_ro;
