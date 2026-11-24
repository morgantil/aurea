-- 0006 — El rol de plataforma necesita poder leer y escribir la bitácora.
--
-- La aplicación no puede modificar `audit.log` (solo SELECT e INSERT). El rol de plataforma
-- sí tiene privilegio, y es justamente el que demuestra que el disparador de inmutabilidad
-- actúa además del permiso.

GRANT USAGE ON SCHEMA audit TO aurea_platform;
GRANT SELECT, INSERT, UPDATE ON audit.log TO aurea_platform;
GRANT SELECT, INSERT, UPDATE ON audit.support_session TO aurea_platform;
GRANT SELECT, INSERT, UPDATE ON audit.quota TO aurea_platform;