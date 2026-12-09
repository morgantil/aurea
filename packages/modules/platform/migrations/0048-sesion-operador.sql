-- 0048 — sesión real para la consola de superadmin (PLT-12, ADR-014, HU-117).
--
-- El token estático de `platform.operator` se da de baja: no quedan las dos formas de entrar
-- en paralelo. La columna no se borra (puede servir para auditar la migración), pero deja de
-- ser obligatoria y ningún código vuelve a leerla para autenticar.

ALTER TABLE platform.operator ALTER COLUMN token_hash DROP NOT NULL;
ALTER TABLE platform.operator ADD COLUMN IF NOT EXISTS password_hash text;

CREATE TABLE IF NOT EXISTS platform.operator_session (
  id          uuid        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  operator_id uuid        NOT NULL REFERENCES platform.operator (id),
  token_hash  text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS operator_session_token ON platform.operator_session (token_hash);

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.operator_session TO aurea_platform;
