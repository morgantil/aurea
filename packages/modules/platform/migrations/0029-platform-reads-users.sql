-- 0029 — El rol de plataforma puede leer los usuarios del negocio.
--
-- Abrir una sesión de soporte exige resolver el administrador del centro, y eso lo hace el servidor:
-- el operador no elige a quién impersona. Solo lectura de identidad (@aurea_platform), sin acceso a
-- datos clínicos.

GRANT SELECT ON iam.app_user TO aurea_platform;