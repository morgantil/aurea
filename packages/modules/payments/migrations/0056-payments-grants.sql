-- 0056 — Permisos que faltaron en 0055: sin `USAGE` sobre el esquema, los `GRANT` sobre la tabla
-- no alcanzan (Postgres exige el permiso del esquema además del de la tabla). El webhook, sin
-- sesión de negocio, resuelve el `tenant_id` con `aurea_platform` (mismo criterio que
-- `portal.access_token` en 0023-portal-grants.sql) — solo necesita leer, nunca escribir acá.

GRANT USAGE ON SCHEMA payments TO aurea_app, aurea_ro, aurea_platform;
GRANT SELECT ON payments.payment_intent TO aurea_platform;
