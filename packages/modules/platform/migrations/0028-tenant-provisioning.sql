-- 0028 — Registro de las altas completadas.
--
-- Guarda a quién se le entregó la clave temporal de un centro recién creado. **No guarda la clave**:
-- solo su sha256, para poder responder «¿se entregó?» sin poder reconstruirla. Si se pierde, se
-- resetea; no se recupera.

CREATE TABLE IF NOT EXISTS platform.tenant_provisioning (
  tenant_id     uuid        PRIMARY KEY REFERENCES platform.tenant (id) ON DELETE CASCADE,
  admin_email   text        NOT NULL,
  password_sha256 text      NOT NULL,
  completed_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN platform.tenant_provisioning.password_sha256 IS
  'huella de la clave temporal entregada; la clave en claro no se guarda';

GRANT SELECT, INSERT, UPDATE ON platform.tenant_provisioning TO aurea_platform;
