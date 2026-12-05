-- 0003 — Campañas (RET-05, HU-071).
--
-- Una campaña no reinventa el envío: cada destinatario termina en un `comms.message` real,
-- generado por la misma puerta (`enqueueMessage`) que usa un recordatorio de turno o una
-- respuesta de la bandeja. Esta tabla solo une "qué campaña" con "qué mensaje" por cliente.

CREATE TABLE IF NOT EXISTS engagement.campaign (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  name           text        NOT NULL,
  segment_id     uuid        NOT NULL,
  channel        text        NOT NULL CHECK (channel IN ('email', 'sms', 'whatsapp')),
  template_code  text        NOT NULL,
  scheduled_at   timestamptz,
  status         text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'sent')),
  launched_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS engagement.campaign_recipient (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  campaign_id  uuid        NOT NULL,
  patient_id   uuid        NOT NULL,
  message_id   uuid        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT campaign_recipient_unique UNIQUE (tenant_id, campaign_id, patient_id)
);

CREATE INDEX IF NOT EXISTS campaign_recipient_campaign_idx
  ON engagement.campaign_recipient (tenant_id, campaign_id);

ALTER TABLE engagement.campaign ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.campaign FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.campaign;
CREATE POLICY tenant_isolation ON engagement.campaign
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

ALTER TABLE engagement.campaign_recipient ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.campaign_recipient FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.campaign_recipient;
CREATE POLICY tenant_isolation ON engagement.campaign_recipient
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON engagement.campaign TO aurea_app;
GRANT SELECT ON engagement.campaign TO aurea_ro;
GRANT SELECT, INSERT ON engagement.campaign_recipient TO aurea_app;
GRANT SELECT ON engagement.campaign_recipient TO aurea_ro;
