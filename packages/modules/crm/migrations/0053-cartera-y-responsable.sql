-- 0053 — Cartera y responsable comercial (CLI-08, HU-087).
--
-- `crm.patient.write`/`crm.patient.read` ya declaraban `scope: "cartera"` en el catálogo de
-- permisos desde el principio (ver `authorize()` en el dominio de `iam`), pero nada lo hacía
-- cumplir: no había columna de responsable ni filtro por ella. Sin dueño, nullable: un cliente
-- sin asignar es visible para cualquiera con alcance de tenant/sucursal, consistente con "si el
-- permiso no está, se niega" pero sin inventar un dueño donde no lo hay.

ALTER TABLE crm.patient ADD COLUMN IF NOT EXISTS owner_user_id uuid;

CREATE INDEX IF NOT EXISTS patient_owner_idx
  ON crm.patient (tenant_id, owner_user_id) WHERE owner_user_id IS NOT NULL;
