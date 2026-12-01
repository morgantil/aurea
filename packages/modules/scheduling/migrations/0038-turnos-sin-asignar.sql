-- 0038 — Turnos sin asignar, para la baja y desvinculación de un profesional (RRH-08).
--
-- Antes de esta historia no existía ningún camino para que un turno se quedara sin profesional:
-- la columna era obligatoria porque nunca hacía falta lo contrario.

ALTER TABLE scheduling.appointment ALTER COLUMN professional_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS appointment_unassigned_idx
  ON scheduling.appointment (tenant_id, branch_id, starts_at)
  WHERE professional_id IS NULL AND status NOT IN ('cancelled', 'attended', 'no_show', 'rescheduled');
