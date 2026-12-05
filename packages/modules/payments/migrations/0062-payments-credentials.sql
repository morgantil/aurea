-- 0062 — Credenciales de pasarela por negocio y sucursal (COB-01, HU-062).
--
-- `access_token_encrypted` se cifra en la aplicación (AES-256-GCM, `CREDENTIALS_ENCRYPTION_KEY`),
-- nunca en texto plano. "Activa" resuelve el entorno en uso: a lo sumo una credencial activa por
-- (negocio, sucursal) a la vez — ver supuestos de HU-062.

CREATE TABLE IF NOT EXISTS payments.gateway_credential (
  tenant_id              uuid        NOT NULL,
  id                     uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id              uuid,
  provider               text        NOT NULL DEFAULT 'mercadopago' CHECK (provider = 'mercadopago'),
  environment            text        NOT NULL CHECK (environment IN ('test', 'production')),
  access_token_encrypted text        NOT NULL,
  public_key             text,
  active                 boolean     NOT NULL DEFAULT true,
  created_at             timestamptz NOT NULL DEFAULT now(),
  created_by             uuid,
  updated_at             timestamptz NOT NULL DEFAULT now(),
  updated_by             uuid,
  version                integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS gateway_credential_lookup
  ON payments.gateway_credential (tenant_id, branch_id, active);

ALTER TABLE payments.gateway_credential ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments.gateway_credential FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payments.gateway_credential;
CREATE POLICY tenant_isolation ON payments.gateway_credential
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON payments.gateway_credential TO aurea_app;
GRANT SELECT ON payments.gateway_credential TO aurea_ro;

-- el webhook, sin sesión, prueba las credenciales activas de todos los negocios para confirmar
-- un pago (ver supuestos de HU-062) — necesita leer en una transacción de plataforma.
GRANT SELECT ON payments.gateway_credential TO aurea_platform;
