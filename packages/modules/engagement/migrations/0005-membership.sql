-- 0005 — Membresías (RET-07, HU-073).
--
-- El nivel actual de un cliente no es una columna aparte: es siempre la fila más reciente de su
-- historial. Por eso `membership_history` es de solo inserción, mismo criterio que
-- `engagement.loyalty_movement` — así nunca hay dos fuentes de verdad que se puedan desincronizar.

CREATE TABLE IF NOT EXISTS engagement.membership_tier (
  tenant_id    uuid        NOT NULL,
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  name         text        NOT NULL,
  min_points   integer     NOT NULL CHECK (min_points >= 0),
  benefits     text,
  active       boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid,
  version      integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS engagement.membership_history (
  tenant_id          uuid        NOT NULL,
  id                 uuid        NOT NULL DEFAULT gen_random_uuid(),
  patient_id         uuid        NOT NULL,
  previous_tier_id   uuid,
  new_tier_id        uuid,
  balance_at_change  integer     NOT NULL,
  reason             text        NOT NULL,
  changed_at         timestamptz NOT NULL DEFAULT now(),
  created_by         uuid,
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS membership_history_patient_idx
  ON engagement.membership_history (tenant_id, patient_id, changed_at DESC);

ALTER TABLE engagement.membership_tier ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.membership_tier FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.membership_tier;
CREATE POLICY tenant_isolation ON engagement.membership_tier
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

ALTER TABLE engagement.membership_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.membership_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.membership_history;
CREATE POLICY tenant_isolation ON engagement.membership_history
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT SELECT, INSERT, UPDATE ON engagement.membership_tier TO aurea_app;
GRANT SELECT ON engagement.membership_tier TO aurea_ro;
-- de solo inserción a propósito: ver nota de arriba.
GRANT SELECT, INSERT ON engagement.membership_history TO aurea_app;
GRANT SELECT ON engagement.membership_history TO aurea_ro;
