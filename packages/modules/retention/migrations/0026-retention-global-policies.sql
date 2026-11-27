-- 0026 — Las políticas globales de retención deben ser legibles por cada negocio.
--
-- La migración 0020 sembró los plazos por defecto con el negocio cero, pensando en «valores de
-- fábrica». Pero el aislamiento por negocio impide verlos, así que ningún negocio tenía plazos.
-- Se permite **leer** esa fila global; escribir sigue restringido al propio negocio.

DROP POLICY IF EXISTS tenant_isolation ON retention.policy;

CREATE POLICY tenant_isolation ON retention.policy
  USING (
    tenant_id = app_current_tenant()
    OR app_is_platform()
    OR tenant_id = '00000000-0000-0000-0000-000000000000'
  )
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
