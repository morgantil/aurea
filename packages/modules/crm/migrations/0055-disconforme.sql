-- 0055 — Estado "disconforme" (CLI-06): SIAP distingue "baja comercial" de "disconforme" como dos
-- estados separados del cliente; hasta ahora `crm.patient` solo tenía el primero.

ALTER TABLE crm.patient DROP CONSTRAINT IF EXISTS patient_status_check;
ALTER TABLE crm.patient
  ADD CONSTRAINT patient_status_check
  CHECK (status IN ('active', 'inactive', 'deceased', 'legal', 'do_not_contact', 'dissatisfied'));
