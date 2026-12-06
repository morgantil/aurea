-- 0047 — Invitaciones y recuperación de contraseña (IAM-08, IAM-09; HU-081).
--
-- Un solo mecanismo para los dos: un token de un solo uso, por correo, con vencimiento. Se
-- comparte la tabla porque son el mismo mecanismo con distinto `kind`, no dos conceptos.

CREATE TABLE IF NOT EXISTS iam.action_token (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL,
  kind        text        NOT NULL CHECK (kind IN ('invite', 'password_reset')),
  token_hash  text        NOT NULL,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT action_token_unique UNIQUE (tenant_id, token_hash)
);

CREATE INDEX IF NOT EXISTS action_token_pending_idx
  ON iam.action_token (tenant_id, user_id, kind) WHERE used_at IS NULL;

ALTER TABLE iam.action_token ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.action_token FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON iam.action_token;
CREATE POLICY tenant_isolation ON iam.action_token
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON iam.action_token TO aurea_app;
GRANT SELECT ON iam.action_token TO aurea_ro;
