-- 0045 — El rol de plataforma puede leer las sesiones del negocio.
--
-- HU-005.1 pide que el listado de centros muestre "último acceso". Eso vive en
-- `iam.session.last_seen_at`; sin este GRANT, leerlo desde el rol de plataforma falla con
-- «permission denied for table session» — el mismo error que ya pasó con `iam.app_user`
-- (0029/0030). Solo lectura, ningún dato clínico.

GRANT SELECT ON iam.session TO aurea_platform;
