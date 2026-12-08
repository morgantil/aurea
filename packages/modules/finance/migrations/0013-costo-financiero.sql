-- 0013 — Costo financiero por medio de pago (FIN-07).
--
-- `finance.account.kind` ya admitía 'fee' desde la migración original: la cuenta de costo
-- financiero estaba prevista, nunca se usó. Acá se agrega la configuración que decide cuánto
-- cobra cada medio y en qué sucursales está habilitado.

CREATE TABLE IF NOT EXISTS finance.payment_method_config (
  tenant_id  uuid    NOT NULL,
  method     text    NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'other', 'online')),
  cost_bps   integer NOT NULL DEFAULT 0 CHECK (cost_bps >= 0 AND cost_bps <= 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, method)
);

-- en qué sucursales está habilitado un medio: sin ninguna fila, habilitado en todas (mismo
-- criterio que `catalog.service_branch`, HU-103).
CREATE TABLE IF NOT EXISTS finance.payment_method_branch (
  tenant_id  uuid NOT NULL,
  method     text NOT NULL,
  branch_id  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  PRIMARY KEY (tenant_id, method, branch_id)
);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['payment_method_config', 'payment_method_branch'] LOOP
    EXECUTE format('ALTER TABLE finance.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE finance.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON finance.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON finance.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON finance.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON finance.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;
