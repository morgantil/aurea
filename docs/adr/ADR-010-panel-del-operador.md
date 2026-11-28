# ADR-010 — El panel del operador vive separado y con su propio ingreso

**Fecha**: 2026-11-27 · **Estado**: propuesto

## Contexto

El producto se vende a muchos centros. El operador necesita dar de alta centros, asignar planes,
ver facturación y suspender cuentas. El backend ya expone `/v1/platform/*`, pero no hay interfaz y
la autenticación de plataforma es hoy un token de texto plano (`PLATFORM_DEV_TOKEN`).

Hay que decidir dónde vive esa interfaz y cómo se autentica.

## Decisión

1. **Ruta separada**: `/operador`, con su propio inicio de sesión y su propio menú. No es una
   sección más del panel del cliente.
2. **Autenticación propia**: usuario y clave de operador con rol, sesión registrada. Se retira el
   token de desarrollo antes de exponer el panel en cualquier entorno accesible.
3. **Sin acceso a datos clínicos**: el operador ve metadatos del centro (plan, consumo, facturas,
   estado). Para operar como el cliente existe la sesión de soporte, con motivo y vencimiento, y
   queda en la auditoría del centro.

## Motivos

- **Seguridad**: un cliente que reciba un enlace de más no debe poder ver el menú del dueño.
- **Claridad de producto**: lo que se vende y lo que se usa son dos herramientas distintas.
- **Auditoría**: separar permite registrar «quién es operador» sin mezclarlo con el personal del
  centro.
- **Simplicidad**: es la misma aplicación con otra entrada, no un segundo despliegue.

## Consecuencias

- Hay que extraer el inicio de sesión a un componente común y resolver el rol del token.
- El guardia de rutas del cliente no debe dejar pasar a `/operador` y viceversa.
- La prueba de extremo a extremo suma un circuito: el del operador.

## Alternativas descartadas

- **Sección dentro de la app del cliente**: exponía el menú del dueño a cualquier usuario y obligaba
  a permisos especiales dentro de cada centro.
- **Aplicación aparte**: duplicaba despliegue, diseño y pruebas para cinco pantallas.
