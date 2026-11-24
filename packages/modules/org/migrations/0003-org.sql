-- 0003 — Organización: entidades legales, sucursales, horarios y configuración.
--
-- La jerarquía es negocio → entidad legal → sucursal. Todo es dato de negocio, así que todo
-- lleva `tenant_id`, RLS forzada y clave primaria compuesta.

CREATE SCHEMA IF NOT EXISTS app;

-- ---------------------------------------------------------------- entidad legal
CREATE TABLE IF NOT EXISTS app.legal_entity (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  legal_name    text        NOT NULL,
  tax_id        text        NOT NULL,
  tax_condition text        NOT NULL,
  address       text,
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- sucursal
CREATE TABLE IF NOT EXISTS app.branch (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  legal_entity_id uuid        NOT NULL,
  name            text        NOT NULL,
  address         text,
  time_zone       text        NOT NULL DEFAULT 'America/Argentina/Buenos_Aires',
  fiscal_point    text,
  active          boolean     NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  -- una sucursal pertenece a una entidad legal del mismo negocio, nunca de otro
  CONSTRAINT branch_legal_entity_fk FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES app.legal_entity (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS branch_legal_entity_idx ON app.branch (tenant_id, legal_entity_id);

-- historial de cambios de entidad legal de una sucursal
CREATE TABLE IF NOT EXISTS app.branch_legal_entity_history (
  tenant_id       uuid        NOT NULL,
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id       uuid        NOT NULL,
  legal_entity_id uuid        NOT NULL,
  changed_at      timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid,
  version         integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- horarios y feriados
CREATE TABLE IF NOT EXISTS app.branch_hours (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid    NOT NULL,
  weekday    integer NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  opens_at   time    NOT NULL,
  closes_at  time    NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT branch_hours_range CHECK (opens_at < closes_at)
);

CREATE TABLE IF NOT EXISTS app.holiday (
  tenant_id  uuid    NOT NULL,
  id         uuid    NOT NULL DEFAULT gen_random_uuid(),
  day        date    NOT NULL,
  name       text    NOT NULL,
  country    text    NOT NULL DEFAULT 'AR',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- configuración en cascada
CREATE TABLE IF NOT EXISTS app.setting (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  scope_type text        NOT NULL CHECK (scope_type IN ('platform', 'tenant', 'branch')),
  -- uuid cero cuando el alcance es plataforma o negocio
  scope_id   uuid        NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  key        text        NOT NULL,
  value      jsonb       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT setting_unique UNIQUE (tenant_id, scope_type, scope_id, key)
);

-- ---------------------------------------------------------------- terminología
CREATE TABLE IF NOT EXISTS app.terminology (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  key        text        NOT NULL,
  value      text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT terminology_unique UNIQUE (tenant_id, key)
);

-- ---------------------------------------------------------------- numeraciones
CREATE TABLE IF NOT EXISTS app.sequence (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  branch_id  uuid        NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  key        text        NOT NULL,
  next_value bigint      NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT sequence_unique UNIQUE (tenant_id, branch_id, key)
);

-- ---------------------------------------------------------------- grupos de sucursales
CREATE TABLE IF NOT EXISTS app.branch_group (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  name       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- aislamiento
DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'legal_entity', 'branch', 'branch_legal_entity_history', 'branch_hours',
    'holiday', 'setting', 'terminology', 'sequence', 'branch_group'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON app.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON app.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON app.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON app.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA app TO aurea_app, aurea_ro;
