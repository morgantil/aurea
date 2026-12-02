-- 0050 — Evaluación de desempeño (RRH-07, HU-046).
--
-- Los criterios son libres por evaluación (el negocio los define al evaluar, no hay catálogo
-- aparte): se guardan como jsonb, una lista de {name, score, comment?}.

CREATE TABLE IF NOT EXISTS hr.performance_review (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  professional_id  uuid        NOT NULL,
  period_start     date        NOT NULL,
  period_end       date        NOT NULL,
  evaluator_id     uuid        NOT NULL,
  criteria         jsonb       NOT NULL,
  overall_comment  text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT performance_review_range CHECK (period_end >= period_start),
  CONSTRAINT performance_review_criteria_not_empty CHECK (jsonb_array_length(criteria) > 0)
);

CREATE INDEX IF NOT EXISTS performance_review_professional_idx
  ON hr.performance_review (tenant_id, professional_id, period_start DESC);

ALTER TABLE hr.performance_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE hr.performance_review FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON hr.performance_review;
CREATE POLICY tenant_isolation ON hr.performance_review
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON hr.performance_review TO aurea_app;
GRANT SELECT ON hr.performance_review TO aurea_ro;
