-- 0065 — Cifrado del contenido clínico (RT-14, HU-096), paso 2 de 2.
--
-- Solo se aplica después de correr `tools/db/cifrar-fichas-clinicas.mjs` (el paso 1, 0064,
-- agregó `content_cifrado` nullable). Si quedara alguna fila sin cifrar, esta migración falla
-- con un mensaje claro en vez de borrar la columna vieja y perder esos datos.

DO $$
DECLARE
  sin_cifrar_record integer;
  sin_cifrar_version integer;
BEGIN
  SELECT count(*) INTO sin_cifrar_record FROM records.record WHERE content_cifrado IS NULL;
  SELECT count(*) INTO sin_cifrar_version FROM records.record_version WHERE content_cifrado IS NULL;
  IF sin_cifrar_record > 0 OR sin_cifrar_version > 0 THEN
    RAISE EXCEPTION
      'quedan % fila(s) de records.record y % de records.record_version sin cifrar: corré '
      'tools/db/cifrar-fichas-clinicas.mjs antes de aplicar esta migración',
      sin_cifrar_record, sin_cifrar_version;
  END IF;
END
$$;

ALTER TABLE records.record DROP COLUMN content;
ALTER TABLE records.record RENAME COLUMN content_cifrado TO content;
ALTER TABLE records.record ALTER COLUMN content SET NOT NULL;

ALTER TABLE records.record_version DROP COLUMN content;
ALTER TABLE records.record_version RENAME COLUMN content_cifrado TO content;
ALTER TABLE records.record_version ALTER COLUMN content SET NOT NULL;
