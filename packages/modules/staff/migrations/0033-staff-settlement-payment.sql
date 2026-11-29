-- 0033 — Pago de liquidaciones de comisión.
--
-- staff.settlement es inmutable (forbid_mutation): no admite un UPDATE que le ponga status =
-- 'paid'. El pago es un hecho nuevo, no una edición del hecho anterior, igual que el resto del
-- dinero en este sistema (ADR-002). Que una liquidación esté pagada se deriva de si existe su
-- pago, no de una columna editada.

CREATE TABLE IF NOT EXISTS staff.settlement_payment (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  settlement_id    uuid        NOT NULL,
  journal_entry_id uuid        NOT NULL,
  method           text        NOT NULL CHECK (method IN ('cash', 'transfer', 'other')),
  amount_minor     bigint      NOT NULL CHECK (amount_minor > 0),
  paid_at          timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  PRIMARY KEY (tenant_id, id)
);

-- una liquidación se paga una sola vez
CREATE UNIQUE INDEX IF NOT EXISTS settlement_payment_once
  ON staff.settlement_payment (tenant_id, settlement_id);

DROP TRIGGER IF EXISTS settlement_payment_immutable ON staff.settlement_payment;
CREATE TRIGGER settlement_payment_immutable BEFORE UPDATE OR DELETE ON staff.settlement_payment
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();

ALTER TABLE staff.settlement_payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff.settlement_payment FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON staff.settlement_payment;
CREATE POLICY tenant_isolation ON staff.settlement_payment
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON staff.settlement_payment TO aurea_app;
GRANT SELECT ON staff.settlement_payment TO aurea_ro;
