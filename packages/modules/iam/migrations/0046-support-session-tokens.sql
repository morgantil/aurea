-- 0046 — Impersonación real en soporte (HU-005.4, HU-079).
--
-- Una sesión de soporte necesita un vencimiento propio, más corto que las 12 horas normales de
-- cualquier sesión, y tiene que poder cortarse antes si la sesión de soporte se cierra. Ninguna
-- columna existente servía para eso: ambas son opcionales, así que una sesión normal (login con
-- contraseña) no las toca.

ALTER TABLE iam.session ADD COLUMN IF NOT EXISTS support_session_id uuid;
ALTER TABLE iam.session ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS session_support_session_idx
  ON iam.session (tenant_id, support_session_id) WHERE support_session_id IS NOT NULL;
