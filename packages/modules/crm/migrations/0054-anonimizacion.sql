-- 0054 — Anonimización de datos personales (CLI-17, HU-089).
--
-- `anonymized_at` deja constancia de que pasó, sin tener que inferirlo de que el nombre quedó en
-- un valor fijo. No se borra la fila: la historia económica (ventas, pagos, turnos) sigue
-- apuntando al mismo `id`, intacta — solo cambian los campos personales de `crm.patient`.

ALTER TABLE crm.patient ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;
