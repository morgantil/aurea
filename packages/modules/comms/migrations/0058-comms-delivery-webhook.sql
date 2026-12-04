-- 0058 — Comunicación: estados de entrega reales y supresión por rebote duro (HU-056, COM-07).
--
-- `comms.message.status` solo llegaba hasta 'sent' por nuestro lado: 'delivered' y 'bounced' ya
-- eran eventos válidos en la bitácora (0015) pero el estado del mensaje nunca los alcanzaba,
-- porque nadie procesaba el aviso del proveedor. Esto lo agrega.

ALTER TABLE comms.message DROP CONSTRAINT IF EXISTS message_status_check;
ALTER TABLE comms.message
  ADD CONSTRAINT message_status_check
  CHECK (status IN ('queued', 'sending', 'sent', 'delivered', 'bounced', 'failed', 'suppressed', 'cancelled'));

-- Direcciones que el proveedor ya informó como no entregables: no se les vuelve a intentar.
CREATE TABLE IF NOT EXISTS comms.suppression (
  tenant_id   uuid    NOT NULL,
  channel     text    NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp', 'internal')),
  to_address  text    NOT NULL,
  reason      text    NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, channel, to_address)
);

ALTER TABLE comms.suppression ENABLE ROW LEVEL SECURITY;
ALTER TABLE comms.suppression FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON comms.suppression;
CREATE POLICY tenant_isolation ON comms.suppression
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON comms.suppression TO aurea_app;
GRANT SELECT ON comms.suppression TO aurea_ro;
