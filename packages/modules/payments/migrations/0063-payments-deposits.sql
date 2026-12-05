-- 0063 — Seña al reservar un turno (COB-03, HU-063).

ALTER TABLE payments.payment_intent ADD COLUMN IF NOT EXISTS expires_at timestamptz;

-- solo importa para sentar vencimientos de seña: los intentos de saldo nunca lo usan
CREATE INDEX IF NOT EXISTS payment_intent_deposit_expiry
  ON payments.payment_intent (tenant_id, expires_at)
  WHERE purpose = 'deposit' AND status = 'pending';

CREATE TABLE IF NOT EXISTS payments.deposit_policy (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  service_id   uuid,
  amount_minor bigint      NOT NULL CHECK (amount_minor > 0),
  active       boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS deposit_policy_lookup
  ON payments.deposit_policy (tenant_id, service_id, active);

ALTER TABLE payments.deposit_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments.deposit_policy FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payments.deposit_policy;
CREATE POLICY tenant_isolation ON payments.deposit_policy
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON payments.deposit_policy TO aurea_app;
GRANT SELECT ON payments.deposit_policy TO aurea_ro;
