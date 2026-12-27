-- 0015 — Cola de reintentos fiscales (COB-10, HU-142).
--
-- `fiscal_invoice` solo representa un comprobante ya emitido (`provider_number`/`cae` NOT NULL
-- a propósito). Un intento rechazado por el proveedor no tiene ninguno de los dos todavía, así
-- que vive en una tabla propia: mientras haya una fila acá, el comprobante de esa venta está
-- pendiente de reintento; al emitir con éxito, se borra.

CREATE TABLE IF NOT EXISTS finance.fiscal_invoice_attempt (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  sale_id         uuid        NOT NULL,
  branch_id       uuid        NOT NULL,
  legal_entity_id uuid        NOT NULL,
  attempts        int         NOT NULL DEFAULT 1,
  last_error      text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT fiscal_invoice_attempt_sale_unique UNIQUE (tenant_id, sale_id)
);

CREATE INDEX IF NOT EXISTS fiscal_invoice_attempt_sale
  ON finance.fiscal_invoice_attempt (tenant_id, sale_id);

ALTER TABLE finance.fiscal_invoice_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.fiscal_invoice_attempt FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON finance.fiscal_invoice_attempt;
CREATE POLICY tenant_isolation ON finance.fiscal_invoice_attempt
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.fiscal_invoice_attempt TO aurea_app;
GRANT SELECT ON finance.fiscal_invoice_attempt TO aurea_ro;
