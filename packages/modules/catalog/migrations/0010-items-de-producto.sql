-- 0010 — Un ítem de paquete puede ser un producto, no solo un servicio (CAT-02).

ALTER TABLE catalog.package_item ALTER COLUMN service_id DROP NOT NULL;
ALTER TABLE catalog.package_item ADD COLUMN IF NOT EXISTS product_id uuid;

ALTER TABLE catalog.package_item DROP CONSTRAINT IF EXISTS package_item_one_kind;
ALTER TABLE catalog.package_item
  ADD CONSTRAINT package_item_one_kind CHECK (
    (service_id IS NOT NULL AND product_id IS NULL) OR
    (service_id IS NULL AND product_id IS NOT NULL)
  );
