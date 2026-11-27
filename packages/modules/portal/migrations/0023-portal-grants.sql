-- 0023 — Permisos del portal para el rol de plataforma.
--
-- El portal resuelve el negocio a partir del token, así que la búsqueda ocurre con el rol de
-- plataforma, que no tenía permiso sobre el esquema `portal`. Sin esto, cualquier acceso devolvía
-- un error interno en lugar de un 401 claro.

GRANT USAGE ON SCHEMA portal TO aurea_platform;
GRANT SELECT, UPDATE ON portal.access_token TO aurea_platform;
GRANT SELECT, INSERT ON portal.activity TO aurea_platform;
