-- 0007 — Integridad encadenada de la bitácora (AUD-06).
--
-- Cada fila nueva lleva su propia huella y la de la fila anterior del mismo negocio: alterar o
-- borrar una fila (incluso saltando la aplicación) rompe la cadena de la siguiente, y eso es lo
-- que detecta `verifyLogIntegrity`. Las filas que ya existían antes de esta migración quedan con
-- `hash`/`prev_hash` en NULL: no se les inventa una huella retroactiva, y la verificación las
-- trata como el final de una cadena vieja, no como una alteración.

ALTER TABLE audit.log
  ADD COLUMN IF NOT EXISTS prev_hash text,
  ADD COLUMN IF NOT EXISTS hash text;

-- `SELECT ... FOR UPDATE` bloquea la última fila para encadenar la huella nueva sin que dos
-- inserciones concurrentes se encadenen sobre la misma huella previa (ver `record` en
-- `audit.ts`). Postgres exige el privilegio UPDATE para ese bloqueo aunque no se modifique nada
-- — el disparador `audit_log_immutable` sigue rechazando cualquier UPDATE o DELETE real.
GRANT UPDATE ON audit.log TO aurea_app;
