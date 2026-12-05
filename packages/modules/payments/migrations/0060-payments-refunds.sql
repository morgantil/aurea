-- 0060 — Reembolsos online (COB-06, HU-060).

ALTER TABLE payments.payment_intent DROP CONSTRAINT IF EXISTS payment_intent_status_check;
ALTER TABLE payments.payment_intent
  ADD CONSTRAINT payment_intent_status_check
  CHECK (status IN ('pending', 'paid', 'rejected', 'cancelled', 'refunded'));

CREATE TABLE IF NOT EXISTS payments.refund (
  tenant_id           uuid        NOT NULL,
  id                  uuid        NOT NULL DEFAULT gen_random_uuid(),
  payment_intent_id   uuid        NOT NULL,
  provider_refund_id  text,
  amount_minor        bigint      NOT NULL CHECK (amount_minor > 0),
  reason              text        NOT NULL,
  entry_id            uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid,
  PRIMARY KEY (tenant_id, id)
);

ALTER TABLE payments.refund ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments.refund FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payments.refund;
CREATE POLICY tenant_isolation ON payments.refund
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- de solo lectura una vez insertado: es un registro de auditoría, no un estado editable.
GRANT SELECT, INSERT ON payments.refund TO aurea_app;
GRANT SELECT ON payments.refund TO aurea_ro;
