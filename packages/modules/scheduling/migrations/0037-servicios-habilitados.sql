-- 0037 — Servicios habilitados por profesional (RRH-02).
--
-- Sin ninguna fila declarada, el profesional puede hacer cualquier servicio: la ausencia de
-- configuración nunca es una restricción sorpresa (mismo criterio que business_hours y los
-- límites de plan). Declarar el primer servicio activa la restricción para ese profesional.

CREATE TABLE IF NOT EXISTS scheduling.professional_service (
  tenant_id       uuid        NOT NULL,
  professional_id uuid        NOT NULL,
  service_id      uuid        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  PRIMARY KEY (tenant_id, professional_id, service_id)
);

ALTER TABLE scheduling.professional_service ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.professional_service FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.professional_service;
CREATE POLICY tenant_isolation ON scheduling.professional_service
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduling.professional_service TO aurea_app;
GRANT SELECT ON scheduling.professional_service TO aurea_ro;
