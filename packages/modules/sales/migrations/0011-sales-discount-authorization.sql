-- 0011 — Tope de descuento y autorización (VTA-03, HU-003, CA-03).
--
-- El tope es por negocio (no por rol: un tope por rol exigiría tocar el catálogo de permisos de
-- `iam`, fuera de alcance acá). Quien tiene `sales.discount.override` aplica cualquier descuento
-- directo; el resto, si supera el tope, deja el presupuesto en `pending_authorization` hasta que
-- alguien con ese permiso lo autorice.

ALTER TABLE sales.quote DROP CONSTRAINT IF EXISTS quote_status_check;
ALTER TABLE sales.quote
  ADD CONSTRAINT quote_status_check CHECK (
    status IN ('draft', 'sent', 'accepted', 'converted', 'expired', 'cancelled', 'pending_authorization')
  );

CREATE TABLE IF NOT EXISTS sales.discount_policy (
  tenant_id   uuid        NOT NULL,
  cap_percent numeric     NOT NULL DEFAULT 10 CHECK (cap_percent >= 0 AND cap_percent <= 100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id)
);

ALTER TABLE sales.discount_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.discount_policy FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON sales.discount_policy;
CREATE POLICY tenant_isolation ON sales.discount_policy
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON sales.discount_policy TO aurea_app;
GRANT SELECT ON sales.discount_policy TO aurea_ro;
