-- 0002 — Seguimientos y sus alertas (RET-03/RET-04, HU-070).
--
-- Un reclamo no es una entidad aparte: es un seguimiento con `type = 'complaint'` que sigue
-- `status = 'open'` — mismo ciclo de vida que cualquier otro contacto, nada que inventar de más.

CREATE TABLE IF NOT EXISTS engagement.follow_up (
  tenant_id            uuid        NOT NULL,
  id                   uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id           uuid        NOT NULL,
  type                 text        NOT NULL
                         CHECK (type IN ('call', 'whatsapp', 'email', 'visit', 'complaint', 'other')),
  status               text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  result               text,
  responsible_user_id  uuid        NOT NULL,
  occurred_at          timestamptz NOT NULL DEFAULT now(),
  next_step            text,
  next_step_at         date,
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           uuid,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  version              integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  -- "un seguimiento sin resultado no se puede cerrar" (RET-03)
  CONSTRAINT follow_up_closed_has_result CHECK (status <> 'closed' OR result IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS follow_up_patient_idx ON engagement.follow_up (tenant_id, patient_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS follow_up_responsible_idx
  ON engagement.follow_up (tenant_id, responsible_user_id, occurred_at DESC);

ALTER TABLE engagement.follow_up ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.follow_up FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.follow_up;
CREATE POLICY tenant_isolation ON engagement.follow_up
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE, DELETE ON engagement.follow_up TO aurea_app;
GRANT SELECT ON engagement.follow_up TO aurea_ro;
