-- 0049 — Aprobaciones para acciones sensibles (IAM-11; HU-083).
--
-- Mecanismo genérico: `iam` no conoce el catálogo de acciones de otros módulos (`action_type` es
-- texto libre, `payload` es opaco), solo exige que exista una decisión antes de ejecutar.

CREATE TABLE IF NOT EXISTS iam.approval_request (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  action_type   text        NOT NULL,
  payload       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  reason        text        NOT NULL,
  status        text        NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by  uuid        NOT NULL,
  decided_by    uuid,
  decided_at    timestamptz,
  consumed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS approval_request_status_idx
  ON iam.approval_request (tenant_id, status);

ALTER TABLE iam.approval_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.approval_request FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON iam.approval_request;
CREATE POLICY tenant_isolation ON iam.approval_request
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON iam.approval_request TO aurea_app;
GRANT SELECT ON iam.approval_request TO aurea_ro;
