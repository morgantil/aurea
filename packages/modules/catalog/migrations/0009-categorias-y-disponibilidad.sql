-- 0009 — Disponibilidad de un servicio por sucursal (CAT-09).
--
-- `catalog.category` ya existe desde 0008; lo que faltaba era código de aplicación (CAT-10, en
-- el módulo, sin cambio de esquema). Esta migración solo agrega la disponibilidad por sucursal:
-- sin ninguna fila, un servicio está disponible en todas — la ausencia de configuración nunca es
-- una restricción sorpresa, mismo criterio que `scheduling.professional_service` (HU-030).

CREATE TABLE IF NOT EXISTS catalog.service_branch (
  tenant_id  uuid NOT NULL,
  service_id uuid NOT NULL,
  branch_id  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (tenant_id, service_id, branch_id)
);

ALTER TABLE catalog.service_branch ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.service_branch FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON catalog.service_branch;
CREATE POLICY tenant_isolation ON catalog.service_branch
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON catalog.service_branch TO aurea_app;
GRANT SELECT ON catalog.service_branch TO aurea_ro;
