-- 0057 — Comunicación: vincular un mensaje a su turno, para poder cancelar el recordatorio
-- cuando el turno se cancela (HU-055).

ALTER TABLE comms.message ADD COLUMN IF NOT EXISTS appointment_id uuid;

CREATE INDEX IF NOT EXISTS message_appointment
  ON comms.message (tenant_id, appointment_id) WHERE appointment_id IS NOT NULL;

-- 'cancelled' ya era un estado válido en comms.message (0015) pero nadie lo usaba todavía: la
-- bitácora de eventos (comms.message_event) no lo tenía permitido.
ALTER TABLE comms.message_event DROP CONSTRAINT IF EXISTS message_event_event_check;
ALTER TABLE comms.message_event
  ADD CONSTRAINT message_event_event_check
  CHECK (event IN ('queued', 'sent', 'delivered', 'bounced', 'failed', 'suppressed', 'opened', 'cancelled'));
