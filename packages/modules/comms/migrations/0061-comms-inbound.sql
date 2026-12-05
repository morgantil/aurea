-- 0061 — Bandeja de conversaciones: mensajes entrantes (COM-08, HU-061).

CREATE TABLE IF NOT EXISTS comms.inbound_message (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  channel              text        NOT NULL CHECK (channel IN ('sms', 'whatsapp')),
  patient_id           uuid        NOT NULL,
  from_address         text        NOT NULL,
  body                 text        NOT NULL,
  provider_message_id  text        NOT NULL,
  received_at          timestamptz NOT NULL DEFAULT now(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT inbound_message_provider_unique UNIQUE (tenant_id, provider_message_id)
);

CREATE INDEX IF NOT EXISTS inbound_message_patient
  ON comms.inbound_message (tenant_id, patient_id, channel, received_at);

ALTER TABLE comms.inbound_message ENABLE ROW LEVEL SECURITY;
ALTER TABLE comms.inbound_message FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON comms.inbound_message;
CREATE POLICY tenant_isolation ON comms.inbound_message
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

-- de solo inserción: es un registro de lo que llegó, no un estado que se edite.
GRANT SELECT, INSERT ON comms.inbound_message TO aurea_app;
GRANT SELECT ON comms.inbound_message TO aurea_ro;

-- el webhook entrante resuelve el paciente (y de ahí el negocio) buscando por teléfono en TODOS
-- los negocios, igual que ya resuelve el de estado (0059) — misma causa: una sola cuenta de
-- Twilio para toda la plataforma. `aurea_platform` nunca tenía acceso al esquema `crm`: cuarta
-- vez que este mismo olvido aparece (portal 0023, payments 0056, comms 0059), ver pendientes.md.
GRANT USAGE ON SCHEMA crm TO aurea_platform;
GRANT SELECT ON crm.patient TO aurea_platform;
