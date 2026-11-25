-- 0012 — Cobros, imputación y recibos.
--
-- Un cobro sin imputación es plata sin dueño. Acá se reparte el pago entre las ventas abiertas,
-- de la más vieja a la más nueva, y queda el rastro de qué pagó qué.

CREATE TABLE IF NOT EXISTS finance.payment_allocation (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  payment_id   uuid        NOT NULL,
  sale_id      uuid        NOT NULL,
  amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS payment_allocation_payment
  ON finance.payment_allocation (tenant_id, payment_id);
CREATE INDEX IF NOT EXISTS payment_allocation_sale
  ON finance.payment_allocation (tenant_id, sale_id);

CREATE TABLE IF NOT EXISTS finance.receipt (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id      uuid        NOT NULL,
  payment_id     uuid        NOT NULL,
  number         text        NOT NULL,
  amount_minor   bigint      NOT NULL,
  currency       text        NOT NULL DEFAULT 'ARS',
  issued_at      timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT receipt_number_unique UNIQUE (tenant_id, branch_id, number)
);

-- inmutable: un recibo emitido no se corrige, se anula con otro
DROP TRIGGER IF EXISTS receipt_immutable ON finance.receipt;
CREATE TRIGGER receipt_immutable BEFORE UPDATE OR DELETE ON finance.receipt
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['payment_allocation', 'receipt'] LOOP
    EXECUTE format('ALTER TABLE finance.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE finance.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON finance.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON finance.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON finance.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON finance.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;
