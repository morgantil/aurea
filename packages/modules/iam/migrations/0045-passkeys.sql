-- 0045 — Passkeys: segundo factor o método principal, sin contraseña (IAM-04, HU-039).

CREATE TABLE IF NOT EXISTS iam.passkey_credential (
  tenant_id     uuid        NOT NULL,
  id            uuid        NOT NULL DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL,
  -- id de la credencial tal como lo entrega el navegador (base64url): es lo que identifica el
  -- dispositivo, no `id` (que es solo la fila de esta tabla)
  credential_id text        NOT NULL,
  public_key    text        NOT NULL,
  -- el contador sube con cada uso; si bajara o se repitiera, es una clonación — HU-039 lo rechaza
  counter       bigint      NOT NULL DEFAULT 0,
  device_name   text        NOT NULL,
  transports    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  created_by    uuid,
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT passkey_credential_unique UNIQUE (tenant_id, credential_id)
);

CREATE INDEX IF NOT EXISTS passkey_credential_user_idx
  ON iam.passkey_credential (tenant_id, user_id) WHERE revoked_at IS NULL;

-- el desafío de una ceremonia WebAuthn en curso: vive poco (minutos) y se borra al usarse
CREATE TABLE IF NOT EXISTS iam.webauthn_challenge (
  tenant_id  uuid        NOT NULL,
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  -- en el registro hay usuario (ya hay sesión); en el login todavía no, se resuelve por email
  user_id    uuid,
  email      text,
  purpose    text        NOT NULL CHECK (purpose IN ('register', 'authenticate')),
  challenge  text        NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, id),
  CONSTRAINT webauthn_challenge_user_or_email CHECK (user_id IS NOT NULL OR email IS NOT NULL)
);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY['passkey_credential', 'webauthn_challenge'] LOOP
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
