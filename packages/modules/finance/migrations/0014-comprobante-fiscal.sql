-- 0014 — Comprobante fiscal emitido por venta (COB-09, HU-120).
--
-- Un puerto propio de `finance` (no el scaffold genérico de `integrations`, dejado aparte a
-- propósito, mismo criterio que ya separó a `payments` para Mercado Pago). `FakeFiscalProvider`
-- hoy; el adaptador real de AFIP, cuando haya CUIT/certificado reales.

CREATE TABLE IF NOT EXISTS finance.fiscal_invoice (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  sale_id         uuid        NOT NULL,
  branch_id       uuid        NOT NULL,
  legal_entity_id uuid        NOT NULL,
  provider_number text        NOT NULL,
  cae             text        NOT NULL,
  total_minor     bigint      NOT NULL,
  issued_at       timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT fiscal_invoice_sale_unique UNIQUE (tenant_id, sale_id)
);

CREATE INDEX IF NOT EXISTS fiscal_invoice_sale ON finance.fiscal_invoice (tenant_id, sale_id);

ALTER TABLE finance.fiscal_invoice ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.fiscal_invoice FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON finance.fiscal_invoice;
CREATE POLICY tenant_isolation ON finance.fiscal_invoice
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON finance.fiscal_invoice TO aurea_app;
GRANT SELECT ON finance.fiscal_invoice TO aurea_ro;
