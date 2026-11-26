-- 0018 — Permisos sobre el catálogo de planes.
--
-- `platform.plan_limit` se creó en 0016 pero sin GRANT: el rol de plataforma no podía leerla y el
-- reporte de uso fallaba con "permission denied". Se corrige acá.

GRANT SELECT, INSERT, UPDATE, DELETE ON platform.plan_limit TO aurea_platform;
GRANT SELECT ON platform.plan_limit TO aurea_app;

-- `platform.plan` necesitaba además permiso de lectura para el rol de aplicación (validar el plan
-- al suscribir) y de escritura para el de plataforma (alta de planes).
GRANT SELECT ON platform.plan TO aurea_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.plan TO aurea_platform;
GRANT SELECT ON platform.plan_module TO aurea_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.plan_module TO aurea_platform;
