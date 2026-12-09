-- 0047 — Registro de errores por negocio (PLT-09, ADR-020, HU-116).
--
-- "Error" acá es lo que decidió `ADR-020`: un 5xx o una excepción no capturada, nunca un
-- rechazo de negocio esperable (`DomainError` que resulta en 4xx) — eso es flujo normal, no
-- una falla. Se guarda el detalle necesario para diagnosticar sin perder horas: ruta, método,
-- código, mensaje y el identificador de la solicitud.

CREATE TABLE IF NOT EXISTS platform.error_log (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  method      text        NOT NULL,
  route       text        NOT NULL,
  status      integer     NOT NULL,
  code        text        NOT NULL,
  message     text,
  request_id  text,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS error_log_tenant_period
  ON platform.error_log (tenant_id, occurred_at DESC);

ALTER TABLE platform.error_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.error_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON platform.error_log;
CREATE POLICY tenant_isolation ON platform.error_log
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.error_log TO aurea_app;
GRANT SELECT ON platform.error_log TO aurea_ro;
