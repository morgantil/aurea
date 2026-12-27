-- 0014 — Devoluciones de venta (VTA-11, HU-147).
--
-- Una devolución es un registro aparte, no un cambio sobre `sales.sale`/`sale_line`: la venta
-- original nunca se toca (requisito explícito). Varias devoluciones parciales pueden acumularse
-- sobre la misma venta; lo que no pueden hacer es superar su total, verificado en la aplicación.

CREATE TABLE IF NOT EXISTS sales.sale_return (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  sale_id     uuid        NOT NULL,
  total_minor bigint      NOT NULL CHECK (total_minor > 0),
  reason      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS sale_return_sale_idx ON sales.sale_return (tenant_id, sale_id);

ALTER TABLE sales.sale_return ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.sale_return FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON sales.sale_return;
CREATE POLICY tenant_isolation ON sales.sale_return
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON sales.sale_return TO aurea_app;
GRANT SELECT ON sales.sale_return TO aurea_ro;
