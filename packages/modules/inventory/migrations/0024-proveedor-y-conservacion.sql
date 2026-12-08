-- 0024 — Proveedor habitual y condiciones de conservación de un insumo (INV-01).

ALTER TABLE inventory.product ADD COLUMN IF NOT EXISTS supplier text;
ALTER TABLE inventory.product ADD COLUMN IF NOT EXISTS storage_conditions text;
