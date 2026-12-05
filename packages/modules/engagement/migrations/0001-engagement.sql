-- 0001 — Segmentos de clientes (RET-01/RET-02, HU-069).
--
-- Un segmento es un nombre + una lista de criterios (jsonb). No hay una tabla de "miembros": la
-- pertenencia se calcula en el momento contra crm/finance/scheduling/comms, así que un alta o una
-- baja de un cliente se refleja sola, sin ningún proceso que la actualice (RET-01, "sin
-- intervención manual"). `code` identifica a los seis predefinidos (RET-02) para poder
-- sembrarlos de forma idempotente; un segmento propio no tiene código.

CREATE SCHEMA IF NOT EXISTS engagement;

CREATE TABLE IF NOT EXISTS engagement.segment (
  tenant_id         uuid        NOT NULL,
  id                uuid        NOT NULL DEFAULT gen_random_uuid(),
  code              text,
  name              text        NOT NULL,
  description       text,
  criteria          jsonb       NOT NULL DEFAULT '[]'::jsonb,
  is_predefined     boolean     NOT NULL DEFAULT false,
  source_segment_id uuid,
  active            boolean     NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  created_by        uuid,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid,
  version           integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- un código de predefinido no se duplica dentro del mismo negocio (sembrar dos veces no rompe)
CREATE UNIQUE INDEX IF NOT EXISTS segment_code_unique
  ON engagement.segment (tenant_id, code) WHERE code IS NOT NULL;

ALTER TABLE engagement.segment ENABLE ROW LEVEL SECURITY;
ALTER TABLE engagement.segment FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON engagement.segment;
CREATE POLICY tenant_isolation ON engagement.segment
  USING (tenant_id = app_current_tenant() OR app_is_platform())
  WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform());

GRANT USAGE ON SCHEMA engagement TO aurea_app, aurea_ro;
GRANT SELECT, INSERT, UPDATE, DELETE ON engagement.segment TO aurea_app;
GRANT SELECT ON engagement.segment TO aurea_ro;
