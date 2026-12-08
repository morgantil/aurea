-- 0012 — Tope de descuento por rol y separación pedir/decidir (VTA-04).
--
-- `0011` dejó anotado que el tope por rol quedaba fuera de alcance. Acá se agrega: un rol puede
-- declarar su propio tope, que gana sobre el del negocio cuando el usuario tiene ese rol. Sin
-- ningún rol con tope configurado, se sigue usando el del negocio — mismo comportamiento que
-- antes, sin romper nada.

CREATE TABLE IF NOT EXISTS sales.discount_cap_role (
  tenant_id   uuid    NOT NULL,
  role_id     uuid    NOT NULL,
  cap_percent numeric NOT NULL CHECK (cap_percent >= 0 AND cap_percent <= 100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, role_id)
);

ALTER TABLE sales.discount_cap_role ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.discount_cap_role FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON sales.discount_cap_role;
CREATE POLICY tenant_isolation ON sales.discount_cap_role
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON sales.discount_cap_role TO aurea_app;
GRANT SELECT ON sales.discount_cap_role TO aurea_ro;

-- quién pidió el descuento que dejó el presupuesto pendiente: quien lo pidió no puede
-- autorizarlo (separación pedir/decidir, mismo criterio que `iam.approval_request`, HU-083).
ALTER TABLE sales.quote ADD COLUMN IF NOT EXISTS discount_requested_by uuid;
