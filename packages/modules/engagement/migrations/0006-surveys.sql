-- 0006 — Encuestas de satisfacción (RET-08, HU-074).
--
-- Única por turno: es la "sesión que la originó" (RET-08). El `UNIQUE` también hace idempotente
-- el envío automático al atender — si el evento llegara dos veces, la segunda no duplica nada.

CREATE TABLE IF NOT EXISTS engagement.survey_response (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id      uuid        NOT NULL,
  appointment_id  uuid        NOT NULL,
  score           integer     CHECK (score IS NULL OR (score BETWEEN 1 AND 5)),
  comment         text,
  sent_at         timestamptz NOT NULL DEFAULT now(),
  responded_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT survey_response_appointment_unique UNIQUE (tenant_id, appointment_id)
);

CREATE INDEX IF NOT EXISTS survey_response_patient_idx
  ON engagement.survey_response (tenant_id, patient_id, sent_at DESC);

ALTER TABLE engagement.survey_response ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.survey_response FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.survey_response;
CREATE POLICY tenant_isolation ON engagement.survey_response
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON engagement.survey_response TO aurea_app;
GRANT SELECT ON engagement.survey_response TO aurea_ro;
