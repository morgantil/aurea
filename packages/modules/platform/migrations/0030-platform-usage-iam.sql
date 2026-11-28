-- 0030 — El rol de plataforma necesita USAGE del esquema iam.
--
-- La migración 0029 otorgó SELECT sobre `iam.app_user`, pero en PostgreSQL eso no alcanza: sin
-- `USAGE` sobre el esquema, cualquier consulta falla con «permission denied for schema iam».
-- Abrir una sesión de soporte depende de leer el administrador del centro, así que sin esto la
-- pantalla no puede funcionar.

GRANT USAGE ON SCHEMA iam TO aurea_platform;
