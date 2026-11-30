-- 0034 — portal.activity admite "reschedule".
--
-- La reprogramación es una acción propia del paciente, distinta de cancelar: no se registra como
-- "cancel" seguido de "book" porque no se cancela nada, se mueve el mismo turno.

ALTER TABLE portal.activity DROP CONSTRAINT IF EXISTS activity_action_check;
ALTER TABLE portal.activity
  ADD CONSTRAINT activity_action_check
  CHECK (action IN ('login', 'view', 'book', 'cancel', 'reschedule', 'pay'));
