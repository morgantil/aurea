-- 0002 — Plataforma: negocios, planes, módulos, flags y rutas.
--
-- Las tablas de `platform` son globales por naturaleza: un negocio no se puede scopear a un
-- negocio. Por eso NO llevan RLS: se protegen por rol (solo platform_admin escribe) y la
-- aplicación solo recibe SELECT sobre las dos que necesita para resolver el host.
--
-- `check-rls` no exige RLS acá porque `platform` no está en BUSINESS_SCHEMAS.

CREATE SCHEMA IF NOT EXISTS platform;

REVOKE ALL ON SCHEMA platform FROM PUBLIC;

-- ---------------------------------------------------------------- planes
CREATE TABLE IF NOT EXISTS platform.plan (
  id          uuid        PRIMARY KEY,
  code        text        NOT NULL UNIQUE,
  name        text        NOT NULL,
  price_minor bigint      NOT NULL DEFAULT 0,
  currency    text        NOT NULL DEFAULT 'ARS',
  active      boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform.plan_module (
  plan_id    uuid NOT NULL REFERENCES platform.plan (id) ON DELETE CASCADE,
  module_key text NOT NULL,
  PRIMARY KEY (plan_id, module_key)
);

-- ---------------------------------------------------------------- negocios
CREATE TABLE IF NOT EXISTS platform.tenant (
  id         uuid        PRIMARY KEY,
  name       text        NOT NULL,
  status     text        NOT NULL
               CHECK (status IN ('provisioning', 'active', 'read_only', 'suspended', 'closed')),
  plan_id    uuid        REFERENCES platform.plan (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    integer     NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS platform.tenant_module (
  tenant_id  uuid NOT NULL REFERENCES platform.tenant (id) ON DELETE CASCADE,
  module_key text NOT NULL,
  -- uuid cero = todo el negocio; si no, el módulo se habilita solo en esa sucursal
  branch_id  uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  enabled    boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, module_key, branch_id)
);

-- ---------------------------------------------------------------- rutas
CREATE TABLE IF NOT EXISTS platform.tenant_route (
  id         uuid        PRIMARY KEY,
  tenant_id  uuid        NOT NULL REFERENCES platform.tenant (id) ON DELETE CASCADE,
  host       text        NOT NULL UNIQUE,
  kind       text        NOT NULL CHECK (kind IN ('subdomain', 'custom')),
  db_cluster text        NOT NULL DEFAULT 'default',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tenant_route_tenant_idx ON platform.tenant_route (tenant_id);

CREATE TABLE IF NOT EXISTS platform.reserved_subdomain (
  name text PRIMARY KEY
);

INSERT INTO platform.reserved_subdomain (name) VALUES
  ('www'), ('api'), ('app'), ('admin'), ('soporte'), ('status'),
  ('mail'), ('static'), ('cdn'), ('docs'), ('app2'), ('test')
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------- flags
CREATE TABLE IF NOT EXISTS platform.feature_flag (
  id         uuid    PRIMARY KEY,
  key        text    NOT NULL,
  tenant_id  uuid    REFERENCES platform.tenant (id) ON DELETE CASCADE,
  enabled    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- la clave es única por negocio; con tenant_id nulo, es global
CREATE UNIQUE INDEX IF NOT EXISTS feature_flag_key_tenant_idx
  ON platform.feature_flag (key, COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'));

-- ---------------------------------------------------------------- operadores
CREATE TABLE IF NOT EXISTS platform.operator (
  id         uuid        PRIMARY KEY,
  email      text        NOT NULL UNIQUE,
  name       text        NOT NULL,
  token_hash text        NOT NULL,
  active     boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- permisos
-- La aplicación resuelve el host de cada solicitud: necesita leer solo eso.
GRANT USAGE ON SCHEMA platform TO aurea_app;
GRANT SELECT ON platform.tenant, platform.tenant_route TO aurea_app;

-- El rol de plataforma es el único que escribe en el catálogo.
-- En producción los roles se crean fuera de las migraciones; acá se facilita el entorno local.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aurea_platform') THEN
    CREATE ROLE aurea_platform LOGIN PASSWORD 'dev_platform_cambiar' NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA platform TO aurea_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA platform TO aurea_platform;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA platform TO aurea_platform;

-- El outbox lo escribe también el rol de plataforma (alta de negocio desde el catálogo).
GRANT USAGE ON SCHEMA events TO aurea_platform;
GRANT SELECT, INSERT, UPDATE ON events.outbox_event TO aurea_platform;

