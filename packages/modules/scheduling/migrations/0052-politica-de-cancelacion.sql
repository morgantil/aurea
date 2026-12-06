-- 0052 — Políticas de cancelación (AGE-15, HU-091).
--
-- Mismo criterio que `payments.deposit_policy` (COB-03): una política por negocio o puntual por
-- servicio, la puntual gana. `minimum_notice_hours` es el plazo mínimo para cancelar sin
-- penalidad; `penalty_minor` es el importe fijo que se cobra si se cancela con menos aviso.

CREATE TABLE IF NOT EXISTS scheduling.cancellation_policy (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  service_id           uuid,
  minimum_notice_hours integer     NOT NULL CHECK (minimum_notice_hours >= 0),
  penalty_minor        bigint      NOT NULL CHECK (penalty_minor > 0),
  active               boolean     NOT NULL DEFAULT true,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS cancellation_policy_lookup
  ON scheduling.cancellation_policy (tenant_id, service_id, active);

ALTER TABLE scheduling.cancellation_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduling.cancellation_policy FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON scheduling.cancellation_policy;
CREATE POLICY tenant_isolation ON scheduling.cancellation_policy
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON scheduling.cancellation_policy TO aurea_app;
GRANT SELECT ON scheduling.cancellation_policy TO aurea_ro;
