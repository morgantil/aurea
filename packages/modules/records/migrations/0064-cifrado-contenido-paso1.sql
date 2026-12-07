-- 0064 — Cifrado del contenido clínico (RT-14, HU-096), paso 1 de 2.
--
-- Agrega una columna nueva, nullable, sin default: no toca ni reinterpreta nada de lo que ya
-- existe. Se puede aplicar en cualquier entorno sin riesgo. El paso 2 (0065) solo se aplica
-- después de correr el backfill (`tools/db/cifrar-fichas-clinicas.mjs`), que cifra `content` y
-- lo copia acá.

ALTER TABLE records.record ADD COLUMN IF NOT EXISTS content_cifrado text;
ALTER TABLE records.record_version ADD COLUMN IF NOT EXISTS content_cifrado text;
