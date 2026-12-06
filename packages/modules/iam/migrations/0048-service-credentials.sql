-- 0048 — Credenciales de servicio (IAM-13; HU-082).
--
-- Token con alcance y vencimiento para que una integración llame a la API sin una sesión de
-- persona. El alcance es un arreglo de los mismos permisos que ya usan los roles (`PERMISSIONS`
-- en el dominio de `iam`) — no es un sistema de alcance paralelo.

CREATE TABLE IF NOT EXISTS iam.service_credential (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  name          text        NOT NULL,
  token_hash    text        NOT NULL,
  scope         text[]      NOT NULL,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  last_used_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT service_credential_unique UNIQUE (tenant_id, token_hash)
);

CREATE INDEX IF NOT EXISTS service_credential_active_idx
  ON iam.service_credential (tenant_id, token_hash) WHERE revoked_at IS NULL;

ALTER TABLE iam.service_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.service_credential FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON iam.service_credential;
CREATE POLICY tenant_isolation ON iam.service_credential
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON iam.service_credential TO aurea_app;
GRANT SELECT ON iam.service_credential TO aurea_ro;
