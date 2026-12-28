# ADR-011 · Guardián de sesión global en la API

**Estado**: aceptado · Noviembre 2026
**Decisores**: agente (auditoría PO+QA), pendiente de revisión humana

## Contexto

Una auditoría encontró que 17 de los 20 módulos de negocio (todos salvo `iam`, `platform` y las
rutas propias del paciente en `portal`) identificaban al llamador leyendo directamente las
cabeceras `x-tenant-id` y `x-user-id`, sin verificar sesión alguna:

```ts
const tenantId = request.headers["x-tenant-id"];
const userId = request.headers["x-user-id"];
```

Cualquier cliente HTTP podía mandar esas dos cabeceras con cualquier valor y operar como cualquier
usuario de cualquier negocio. El módulo `iam` ya tenía construido todo lo necesario para evitar
esto (`sessionUser`, `authorizeForUser`, `requirePermission`, probado en `iam.test.ts`), pero
ningún otro módulo lo usaba. La deuda estaba parcialmente anotada en `pendientes.md` ("el paso 0.7
lo reemplaza por identidad real"), pero el reemplazo nunca se hizo: el paso 0.7 cerró con la
infraestructura construida, no conectada.

`RLS` (ADR-001) no mitiga esto: aísla negocios entre sí _asumiendo_ que el `tenant_id` del contexto
es confiable. Si el atacante elige el `tenant_id`, RLS lo deja entrar igual, como ese tenant.

`tools/check-authz.mjs`, que `docs/seguridad.md` describe como el control que detecta un endpoint
sin autorización, es un _stub_ que siempre pasa. `pnpm verify` lo corre y no avisa nada.

## Alternativas evaluadas

| Alternativa                                                              | Por qué se descartó (por ahora)                                                                                                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requirePermission("módulo.acción")` en cada una de las 163 rutas        | correcto a largo plazo, pero exige diseñar el permiso de cada endpoint; faltan ~150 claves en el catálogo. Es el trabajo "difícil" que sigue a este                     |
| Resolver el `tenant_id` por `Host` (subdominio) en vez de cabecera       | más correcto para producción, pero rompe el esquema de pruebas actual (tenants sintéticos sin fila en `platform.tenant`) y el flujo local por `x-tenant-id`. Se pospone |
| **Guardián genérico: sesión válida requerida, sin permiso fino todavía** | cierra el agujero crítico (suplantación sin credenciales) reusando código ya escrito y probado, sin tocar los 163 endpoints uno por uno                                 |

## Decisión

Un único `preHandler` en `apps/api/src/server.ts`, registrado antes de cualquier ruta de módulo,
que por defecto exige:

1. `x-tenant-id` presente.
2. `Authorization: Bearer <token>` presente.
3. Que `sessionUser({ tenantId }, token)` (ya existente en `iam`) resuelva a un usuario real, con
   sesión no revocada y vista hace menos de 12 horas.

Si todo eso se cumple, se pisa `request.headers["x-user-id"]` con el valor **verificado** de la
sesión — el que mande el cliente deja de importar. Si no se cumple, `401` antes de llegar a
cualquier handler de módulo.

Quedan exentas (tienen su propio esquema de autenticación, correcto y ya probado):

- `GET /health`, `/health/ready`, `/health/deps`, `GET /metrics` — sondas públicas.
- `POST /v1/auth/login` — todavía no hay sesión que exigir.
- `POST /v1/iam/users` — el primer usuario del negocio se crea sin sesión (bootstrap); la ruta ya
  decide internamente si exige permiso para los siguientes.
- `/v1/platform/*` y `/v1/tenant/resolve` — identidad de operador de plataforma, token propio,
  validado contra `platform.operator`, no contra `iam.session`.
- `/v1/portal/*` salvo `/v1/portal/tokens*` — el paciente se autentica con su propio token de
  portal (`Authorization: Bearer` validado por `authenticate()`), no con una sesión de negocio.
  `/v1/portal/tokens` sí es una acción del consultorio (emitir/revocar el enlace) y por eso exige
  sesión de negocio como el resto.

Las 20 pruebas de aceptación que simulaban headers sin sesión ahora arrancan con un login real
(`apps/api/src/test-helpers.ts`, `crearSesionDePrueba`): da de alta el primer usuario del tenant de
prueba (bootstrap) e inicia sesión, antes de ejercitar cualquier otra ruta.

## Consecuencias

**Se gana**: ya no se puede operar como un usuario o negocio ajeno sin una sesión real y vigente.
El código reusado (`sessionUser`) es el mismo que ya prueba `iam.test.ts`, no es nuevo ni sin
probar.

**Se pierde / queda pendiente**: esto exige sesión válida, **no** permiso fino por acción. Hoy,
cualquier usuario autenticado de un negocio puede llamar a cualquier ruta de ese negocio sin que se
verifique si su rol lo habilita — salvo en `iam`, que ya tenía `requirePermission` antes de este
ADR. Cerrar eso es la siguiente tarea, más grande: diseñar el permiso de cada acción sensible
(especialmente anulaciones, bajas y pagos) y declararlo con `requirePermission`, hasta que
`check-authz` deje de ser un _stub_ y empiece a fallar si algo queda sin declarar.

**Obligaciones**: ninguna ruta nueva se registra en `apps/api/src/server.ts` sin decidir
explícitamente si entra al guardián genérico o a una de las excepciones de arriba — y si entra a
una excepción, por qué.
