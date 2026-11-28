-- 0027 — El superadmin tiene identidad: último acceso.
--
-- La tabla ya guardaba un `token_hash` por operador, pero el código comparaba contra un secreto
-- global. Ahora el token se resuelve a una persona y se registra cuándo entró cada una.

ALTER TABLE platform.operator
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;

COMMENT ON COLUMN platform.operator.token_hash IS
  'sha256 del token del operador; nunca se guarda en claro';
