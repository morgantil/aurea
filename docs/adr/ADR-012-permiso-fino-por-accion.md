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

- `portal.token.write` y `copilot.ask` son permisos nuevos sin una pantalla específica en
  `#/ajustes` para asignarlos a un rol personalizado; hoy solo el admin (que tiene todo) o los
  roles predefinidos de abajo (si los incluyen) pueden usarlos.

### Actualización 2026-11-30 (dos partes): lectura sensible, y roles predefinidos

**Permiso fino en lectura, acotado a lo sensible.** No se protegieron los 62 endpoints de lectura
del negocio: eso hubiera duplicado el tamaño del catálogo para datos de baja sensibilidad (listar
servicios, ver la agenda, el stock) que todo el personal necesita para trabajar, y hubiera dejado
inútiles a los roles predefinidos de abajo si no se les agregaba el permiso de leer todo lo que ya
podían escribir. Se protegieron 26 lecturas, las que exponen **datos de salud, archivos, dinero,
auditoría, retención o facturación**: 10 permisos nuevos (`crm.patient.read`,
`records.record.read`, `documents.document.read`, `finance.account.read`, `finance.cash.read`,
`finance.invariants.read`, `audit.read`, `retention.read`, `retention.export`,
`billing.subscription.read`). El resto de las lecturas sigue abierto a cualquier sesión válida, a
propósito — `tools/check-authz.mjs` tiene la misma lista explícita, en el mismo criterio, y la
documenta.

En el camino apareció un bug real en el commit anterior: `finance.cash.close` (alcance `branch`)
nunca podía resolver la sucursal del recurso, porque la ruta identifica la caja por su `id` de
sesión, no por sucursal — un rol de alcance `branch` jamás iba a poder cerrar una caja por esta vía,
aunque `/v1/iam/can` dijera que sí podía. Se corrigió resolviendo la sucursal desde
`finance.cash_session` antes de llamar a `requirePermission` (mismo patrón para
`finance.cash.read` en `/v1/finance/cash/:id`). Probado de punta a punta en
`apps/api/src/iam.test.ts`: un usuario con rol `recepción` asignado a una sucursal abre, ve y
cierra su propia caja, y se lo rechaza en otra sucursal — no alcanzaba con probar la decisión de
`/v1/iam/can` sola, que no hubiera detectado este bug.

**Roles predefinidos.** Se agregaron `recepción` y `profesional` (`DEFAULT_ROLES` en
`packages/modules/iam/src/domain/iam.ts`), sembrados por `seedDefaultRoles` en la misma transacción
que `bootstrapAdmin` al dar de alta el primer usuario del negocio. A diferencia de `admin` (que
fuerza `scope: "tenant"` en todo su catálogo), estos dos usan el alcance que cada permiso declara
(`cartera`, `branch`): el propósito es que estén acotados, no que sean un segundo `admin` con otro
nombre.

`Recepción`: pacientes (escritura y lectura), agenda, presupuestos y conversión, cobros y caja
(apertura, cierre y lectura), mensajería, enlace del portal, archivos (escritura y lectura). **No**
incluye fichas clínicas, comisiones, planes, retención, integraciones, auditoría ni configuración
del negocio.

`Profesional`: pacientes (solo lectura — necesita saber a quién atiende), agenda, ficha clínica
(borrador, lectura, firma, enmienda), consumo de insumos, archivos (escritura y lectura). **No**
incluye cobros, ventas, comisiones (ni siquiera devengar la propia) ni nada administrativo.

Un negocio puede editarlos o crear los suyos (`POST /v1/iam/roles`) — es un punto de partida, no un
techo. No hay todavía una pantalla en `#/ajustes` para editar qué permisos tiene cada rol
predefinido; se edita por API.

95 pruebas de denegación (`apps/api/src/authz.test.ts`, 69 de escritura + 26 de lectura) más las 3
de `apps/api/src/iam.test.ts` (dos decisiones de alcance y una de punta a punta), todas verificadas
contra Postgres real.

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
