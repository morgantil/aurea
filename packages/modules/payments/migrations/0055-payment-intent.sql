-- 0055 — Pago de saldo con Mercado Pago (POR-04, HU-053).
--
-- `purpose` y `appointment_id` ya anticipan la seña al reservar (HU-053 solo usa 'balance'): el
-- día que se pida, es llenar estos campos desde un flujo nuevo, no una migración nueva.

CREATE SCHEMA IF NOT EXISTS payments;

CREATE TABLE IF NOT EXISTS payments.payment_intent (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id           uuid        NOT NULL,
  branch_id            uuid        NOT NULL,
  purpose              text        NOT NULL DEFAULT 'balance' CHECK (purpose IN ('balance', 'deposit')),
  appointment_id       uuid,
  provider             text        NOT NULL DEFAULT 'mercadopago',
  external_id          text,
  provider_payment_id  text,
  amount_minor         bigint      NOT NULL CHECK (amount_minor > 0),
  currency             text        NOT NULL DEFAULT 'ARS',
  status               text        NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'paid', 'rejected', 'cancelled')),
  payment_id           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- un `external_id` (preferencia/orden del proveedor) identifica un único intento de pago
CREATE UNIQUE INDEX IF NOT EXISTS payment_intent_external
  ON payments.payment_intent (provider, external_id) WHERE external_id IS NOT NULL;

ALTER TABLE payments.payment_intent ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments.payment_intent FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payments.payment_intent;
CREATE POLICY tenant_isolation ON payments.payment_intent
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON payments.payment_intent TO aurea_app;
GRANT SELECT ON payments.payment_intent TO aurea_ro;

-- un pago acreditado online entra a la cuenta corriente por el mismo mecanismo que cash/transfer
ALTER TABLE finance.payment DROP CONSTRAINT IF EXISTS payment_method_check;
ALTER TABLE finance.payment
  ADD CONSTRAINT payment_method_check CHECK (method IN ('cash', 'card', 'transfer', 'other', 'online'));
