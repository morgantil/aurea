-- Inicialización de desarrollo.
-- Crea extensiones y roles. La aplicación NO conecta como dueño ni con BYPASSRLS.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aurea_app') THEN
    CREATE ROLE aurea_app LOGIN PASSWORD 'dev_app_cambiar' NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aurea_ro') THEN
    CREATE ROLE aurea_ro LOGIN PASSWORD 'dev_ro_cambiar' NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE aurea TO aurea_app, aurea_ro;
GRANT USAGE ON SCHEMA public TO aurea_app, aurea_ro;
