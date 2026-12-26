-- 0011 — Protocolos y paquetes (CAT-03): detalle libre y valor unitario por ítem.
--
-- El precio del paquete (`price_minor`) queda igual de independiente que antes: estas columnas
-- solo permiten mostrar y editar lo que SIAP llama "Detalle del protocolo" y la columna "Valor"
-- de cada fila de su tabla de contenido.

ALTER TABLE catalog.package ADD COLUMN IF NOT EXISTS detail text;

ALTER TABLE catalog.package_item
  ADD COLUMN IF NOT EXISTS unit_price_minor bigint NOT NULL DEFAULT 0;

ALTER TABLE catalog.package_item DROP CONSTRAINT IF EXISTS package_item_unit_price_non_negative;
ALTER TABLE catalog.package_item
  ADD CONSTRAINT package_item_unit_price_non_negative CHECK (unit_price_minor >= 0);
