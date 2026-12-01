-- 0039 — Legajo del profesional: datos personales y laborales, matrícula (RRH-01).
--
-- La categoría ya vive en `staff.professional_category` (HU-026) y la especialidad ya existía
-- (`specialty`). Lo que faltaba del cuerpo de RRH-01 era el dato personal/laboral y la matrícula.

ALTER TABLE scheduling.professional
  ADD COLUMN IF NOT EXISTS document text,
  ADD COLUMN IF NOT EXISTS license_number text,
  ADD COLUMN IF NOT EXISTS hire_date date;
