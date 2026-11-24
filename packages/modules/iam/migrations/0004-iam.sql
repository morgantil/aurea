-- 0004 — Identidad y acceso.
--
-- Persona (crm) y Usuario (iam) son cosas distintas: una persona puede no tener usuario, y un
-- usuario no es una ficha de paciente. Acá vive solo el acceso.

CREATE SCHEMA IF NOT EXISTS iam;

-- ---------------------------------------------------------------- usuarios
CREATE TABLE IF NOT EXISTS iam.app_user (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  email          text        NOT NULL,
  full_name      text        NOT NULL,
  status         text        NOT NULL DEFAULT 'invited'
                   CHECK (status IN ('invited', 'active', 'disabled')),
  is_operator    boolean     NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS app_user_email_unique ON iam.app_user (tenant_id, lower(email));

-- ---------------------------------------------------------------- credenciales
CREATE TABLE IF NOT EXISTS iam.credential (
  tenant_id        uuid        NOT NULL,
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL,
  password_hash    text        NOT NULL,
  must_change      boolean     NOT NULL DEFAULT false,
  failed_attempts  integer     NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  password_changed timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid,
  version          integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT credential_user_unique UNIQUE (tenant_id, user_id)
);

-- ---------------------------------------------------------------- segundo factor
CREATE TABLE IF NOT EXISTS iam.mfa_factor (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  kind       text        NOT NULL CHECK (kind IN ('totp')),
  secret     text        NOT NULL,
  confirmed  boolean     NOT NULL DEFAULT false,
  last_used  integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT mfa_user_unique UNIQUE (tenant_id, user_id, kind)
);

CREATE TABLE IF NOT EXISTS iam.recovery_code (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  code_hash  text        NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- sesiones
CREATE TABLE IF NOT EXISTS iam.session (
  tenant_id      uuid        NOT NULL,
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id        uuid        NOT NULL,
  token_hash     text        NOT NULL,
  -- en base solo el hash: un volcado de la tabla no permite reusar sesiones
  device_id      uuid,
  ip             text,
  user_agent     text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid,
  version        integer     NOT NULL DEFAULT 1,
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  mfa_satisfied  boolean     NOT NULL DEFAULT false,
  revoked_at     timestamptz,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT session_token_unique UNIQUE (tenant_id, token_hash)
);

CREATE INDEX IF NOT EXISTS session_user_idx ON iam.session (tenant_id, user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS iam.device (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  label      text        NOT NULL,
  last_seen  timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

-- ---------------------------------------------------------------- roles
CREATE TABLE IF NOT EXISTS iam.role (
  tenant_id   uuid        NOT NULL,
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  key         text        NOT NULL,
  name        text        NOT NULL,
  is_system   boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  version     integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT role_key_unique UNIQUE (tenant_id, key)
);

CREATE TABLE IF NOT EXISTS iam.role_permission (
  tenant_id     uuid NOT NULL,
  id            uuid NOT NULL DEFAULT gen_random_uuid(),
  role_id       uuid NOT NULL,
  permission    text NOT NULL,
  scope         text NOT NULL DEFAULT 'tenant'
                  CHECK (scope IN ('self', 'cartera', 'branch', 'branches', 'tenant')),
  needs_reauth  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid,
  version       integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT role_permission_unique UNIQUE (tenant_id, role_id, permission)
);

-- sucursal nula = el rol aplica a todo el negocio
CREATE TABLE IF NOT EXISTS iam.role_assignment (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  role_id    uuid        NOT NULL,
  branch_id  uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT role_assignment_unique UNIQUE (tenant_id, user_id, role_id, branch_id)
);

CREATE INDEX IF NOT EXISTS role_assignment_user_idx ON iam.role_assignment (tenant_id, user_id);

-- ---------------------------------------------------------------- invitaciones y recuperación
CREATE TABLE IF NOT EXISTS iam.invitation (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  email      text        NOT NULL,
  token_hash text        NOT NULL,
  role_id    uuid,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  version    integer     NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS iam.password_reset (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL,
  token_hash text        NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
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
    'app_user', 'credential', 'mfa_factor', 'recovery_code', 'session',
    'device', 'role', 'role_permission', 'role_assignment', 'invitation', 'password_reset'
  ] LOOP
    EXECUTE format('ALTER TABLE iam.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('ALTER TABLE iam.%I FORCE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON iam.%I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON iam.%I USING (tenant_id = app_current_tenant() OR app_is_platform()) WITH CHECK (tenant_id = app_current_tenant() OR app_is_platform())',
      tabla
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON iam.%I TO aurea_app', tabla);
    EXECUTE format('GRANT SELECT ON iam.%I TO aurea_ro', tabla);
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA iam TO aurea_app, aurea_ro;
