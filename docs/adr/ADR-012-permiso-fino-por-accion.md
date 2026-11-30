# ADR-012 · Permiso fino por acción en los 69 endpoints mutantes

**Estado**: aceptado · Noviembre 2026
**Decisores**: agente, confirmado por el dueño del producto

## Contexto

`ADR-011` cerró la suplantación sin credenciales: toda ruta de negocio exige una sesión real. Pero
dejó explícito lo que faltaba: *"cualquier usuario autenticado de un negocio puede llamar cualquier
ruta de ese negocio"*. `requirePermission` ya existía en `iam` (probado en `iam.test.ts`), pero
ningún otro módulo lo usaba — exactamente la misma figura que ADR-011: la cerradura estaba
construida, nunca puesta en la puerta.

## Decisión

Se catalogaron **40 permisos nuevos** (`packages/modules/iam/src/domain/iam.ts`) y se conectó
`requirePermission("módulo.acción")` como primera línea de cada handler mutante (POST/PUT/PATCH/
DELETE) en los 16 módulos que lo necesitaban. Granularidad: por **recurso y verbo**, no por
endpoint individual ni por módulo entero — por ejemplo `crm.patient.write` cubre las 5 rutas que
tocan un paciente, pero `staff.settlement.pay` es su propio permiso porque pagar es más sensible
que emitir una regla de comisión.

No se tocaron los endpoints de **lectura** (GET): es el siguiente paso, no este.

Quedan exentos del chequeo genérico, cada uno con su propio esquema ya revisado:

- `iam` y `platform`: identidad real y operador de plataforma, respectivamente.
- `portal`, salvo `/v1/portal/tokens*`: el paciente entra con su propio token, no con un permiso de
  negocio.
- `POST /v1/integrations/webhooks/:provider`: lo llama el proveedor externo con firma, no un
  usuario con rol.

`bootstrapAdmin` ya otorgaba **todo** el catálogo de permisos al primer usuario del negocio — por
eso las 470 pruebas de aceptación existentes (todas corren con una sesión de administrador)
siguieron pasando sin tocarlas: no hubo que rediseñar ningún test previo.

## Verificación

1. **`tools/check-authz.mjs`** dejó de ser el *stub* que señalaba `ADR-011`: ahora recorre
   `routes.ts` de cada módulo y falla si una ruta mutante no declara `requirePermission(...)`, o si
   declara un permiso que no existe en el catálogo. Encontró un gap real de inmediato:
   `POST /v1/copilot/ask`, un módulo que no estaba en el barrido original.
2. **`apps/api/src/authz.test.ts`** (nuevo): un usuario autenticado sin ningún rol asignado prueba
   las 69 rutas protegidas una por una y espera `403` en todas. No alcanza con que `check-authz`
   diga que el código *declara* el permiso — esto prueba que el rechazo *ocurre* en tiempo de
   ejecución, contra Postgres real.
3. Las 470 pruebas previas más las 69 nuevas: **539 de 542 en verde** (las 3 restantes son de
   `check:boundaries`, por la versión de Node, ajenas a este cambio).

## Consecuencias

**Se gana**: ya no alcanza con tener una sesión válida para hacer cualquier cosa en el negocio. Un
rol sin permisos específicos queda bloqueado en cada acción sensible, verificado en runtime.

**Se pierde / queda pendiente**:

- Los endpoints de **lectura** no tienen permiso fino todavía (cualquier sesión válida puede leer
  cualquier cosa de su negocio). Es el siguiente nivel de esta misma tarea.
- `portal.token.write` y `copilot.ask` son permisos nuevos sin una pantalla específica en
  `#/ajustes` para asignarlos a un rol personalizado; hoy solo el admin (que tiene todo) o los
  roles predefinidos de abajo (si los incluyen) pueden usarlos.

### Actualización 2026-11-30: roles predefinidos

Se agregaron `recepción` y `profesional` (`DEFAULT_ROLES` en
`packages/modules/iam/src/domain/iam.ts`), sembrados junto con `admin` al dar de alta el primer
usuario de un negocio (`seedDefaultRoles`, misma transacción que `bootstrapAdmin`). A diferencia
de `admin` (que fuerza `scope: "tenant"` en todo su catálogo), estos dos usan el alcance que cada
permiso declara (`cartera`, `branch`): el propósito es que estén acotados, no que sean un segundo
`admin` con otro nombre.

`Recepción`: pacientes, agenda, presupuestos y conversión, cobros y caja, mensajería, enlace del
portal, archivos. **No** incluye fichas clínicas, comisiones, planes, retención, integraciones,
auditoría ni configuración del negocio.

`Profesional`: agenda, ficha clínica (borrador, firma, enmienda), consumo de insumos, archivos. **No**
incluye cobros, ventas, comisiones (ni siquiera devengar su propia comisión) ni nada administrativo.

Un negocio puede editarlos o crear los suyos (`POST /v1/iam/roles`) — es un punto de partida, no un
techo. No hay todavía una pantalla en `#/ajustes` para editar qué permisos tiene cada rol
predefinido; se edita por API.

**Obligaciones**: ninguna ruta mutante nueva se agrega a un módulo de negocio sin decidir su
permiso y declararlo con `requirePermission`, o sin agregarla explícitamente a la lista de
exentas de `tools/check-authz.mjs` con su motivo — `pnpm verify` lo va a rechazar si no.
