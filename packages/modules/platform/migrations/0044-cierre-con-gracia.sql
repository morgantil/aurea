-- 0044 — Cierre de cuenta con período de gracia y exportación (PLT-11, HU-037).
--
-- "closed" deja de ser alcanzable directo desde un estado vivo: primero pasa por "closing" con
-- una fecha de cierre futura, para poder arrepentirse.

ALTER TABLE platform.tenant DROP CONSTRAINT IF EXISTS tenant_status_check;
ALTER TABLE platform.tenant
  ADD CONSTRAINT tenant_status_check
  CHECK (status IN ('provisioning', 'active', 'read_only', 'suspended', 'closing', 'closed'));

ALTER TABLE platform.tenant
  ADD COLUMN IF NOT EXISTS closure_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS closes_at timestamptz;
