# HU-005 — Consola de AUREA (superadmin) — épica

**Módulo**: PLT (plataforma) · **Prioridad**: Must · **Estado**: borrador
**Depende de**: HU-005.0 (ingreso del superadmin) · **Pantallas**: 5

## Contexto

El producto se vende a **muchos centros de estética**. Quien lo vende necesita su propia
herramienta: dar de alta un centro, asignarle plan, ver cuánto factura y poder suspenderlo si deja
de pagar.

Hoy eso se hace con `curl`. El backend lo soporta (`/v1/platform/*`), pero **no existe ninguna
pantalla**, y el dueño del negocio no puede responder preguntas elementales: cuántos centros tiene,
cuánto factura por mes, quién dejó de entrar.

**Decisión de arquitectura**: la consola vive en **`/admin`, con su propio inicio de sesión**, no
dentro de la aplicación del cliente. Un centro no debe ver nunca el menú del dueño, ni por error. Se
registra como ADR-010.

## HU-005.0 — Ingreso del superadmin

**Bloqueante del resto.** Hoy la autenticación de plataforma es `PLATFORM_DEV_TOKEN`: un texto plano
en una variable de entorno. No sirve para producción.

```gherkin
Escenario: el superadmin entra con sus credenciales
  Dado un operador activo con usuario y clave
  Cuando ingresa en /admin
  Entonces ve el resumen del negocio
  Y la sesión queda registrada con su identificador

Escenario: una credencial inválida no dice qué falló
  Cuando ingresa con una clave incorrecta
  Entonces el error es el mismo que con un usuario inexistente
  Y no se revela si el usuario existe

Escenario: el superadmin no ve datos de un centro sin declararlo
  Dado que el superadmin entra al panel
  Cuando abre el detalle de un centro
  Entonces ve solo metadatos: plan, consumo, facturas y estado
  Y no ve pacientes, turnos ni fichas clínicas
```

**Regla**: el superadmin **no** tiene acceso a historia clínica. Para eso existe la sesión de soporte
(HU-005.4), que queda registrada con motivo.

## HU-005.1 — Centros

```gherkin
Escenario: listado de centros
  Dado que hay centros cargados
  Cuando el superadmin abre «Centros»
  Entonces ve nombre, plan, estado, último acceso y consumo del mes
  Y puede ordenar por facturación o por último acceso

Escenario: alta de un centro
  Cuando el superadmin da de alta un centro
  Entonces pide nombre, subdominio, plan y un administrador con correo
  Y el sistema crea el negocio, su sucursal principal y el usuario administrador
  Y devuelve el enlace de ingreso para ese administrador

Escenario: subdominio tomado
  Cuando el subdominio elegido ya está reservado
  Entonces el alta falla con un mensaje que dice cuál está libre
```

## HU-005.2 — Resumen del negocio

```gherkin
Escenario: números del mes
  Cuando el superadmin abre el resumen
  Entonces ve facturación recurrente del mes, altas, bajas y centros en riesgo
  Y «en riesgo» significa: sin ingreso en los últimos 14 días o con factura vencida

Escenario: no hay datos suficientes
  Dado un mes sin movimientos
  Entonces el resumen lo dice con un texto, no con un gráfico vacío
```

## HU-005.3 — Detalle de un centro

```gherkin
Escenario: ver y cambiar el plan
  Cuando el superadmin abre un centro
  Entonces ve plan actual, límites con su consumo, módulos habilitados y facturas
  Y puede cambiarlo de plan, viendo el prorrateo antes de confirmar

Escenario: suspender un centro
  Cuando el superadmin suspende un centro
  Entonces pide un motivo
  Y sus usuarios ven una pantalla de cuenta suspendida, no un error
  Y el superadmin puede reactivarlo

Escenario: la suspensión no borra datos
  Dado un centro suspendido
  Entonces los datos siguen completos
  Y ningún proceso de purga lo toca mientras esté suspendido
```

## HU-005.4 — Soporte

```gherkin
Escenario: entrar como el cliente
  Cuando el superadmin abre una sesión de soporte
  Entonces pide un motivo y un tiempo máximo
  Y el cliente ve un aviso de que hay una sesión abierta
  Y todo lo que haga el superadmin queda en la auditoría del centro

Escenario: la sesión vence sola
  Dado un tiempo máximo de 30 minutos
  Cuando pasa ese tiempo
  Entonces la sesión se cierra y el superadmin no puede seguir operando
```

## HU-005.5 — Planes

```gherkin
Escenario: catálogo de planes
  Cuando el superadmin abre «Planes»
  Entonces ve nombre, precio, límites y módulos de cada uno
  Y puede crear un plan nuevo o desactivar uno existente

Escenario: no se puede desactivar un plan en uso
  Dado un plan con centros suscritos
  Entonces el sistema no permite desactivarlo
  Y explica cuántos centros hay que mover primero
```

## Fuera de alcance

- Facturación automática con medio de pago del centro (depende de los adaptadores reales).
- Reportería fiscal del superadmin.
- Multi-operador con permisos distintos: en esta épica hay un rol único de operador.

## Criterio de terminado de la épica

Las cinco pantallas funcionando contra la API, con el ingreso propio y sin exponer datos clínicos.
Cada una con su prueba de extremo a extremo en el circuito del superadmin.

## Progreso (2026-12-05)

Sigue en `borrador`: es una épica con piezas genuinamente pendientes (ver "Falta todavía" abajo),
no una historia chica que se cierra de una. Lo que sigue es lo que avanzó en modo autónomo esa
fecha, sin consultar, incluidos dos bugs serios que nadie había encontrado porque no había
pruebas automatizadas de nada de esto (`platform.test.ts` no tenía un solo test de alta de
superadmin-y-permisos, de listado con plan, de catálogo de planes, ni de sesión de soporte).

**Bugs reales encontrados y corregidos** (no features nuevas, comportamiento roto):

1. **El administrador de un centro creado desde la consola podía entrar pero no hacer nada.**
   `provisionTenantComplete` llamaba a `createUser` directo, sin pasar por la ruta
   `POST /v1/iam/users` — y es esa ruta, no `createUser`, la que llama a `bootstrapAdmin` y
   `seedDefaultRoles` para el primer usuario de un negocio. Resultado: todo centro dado de alta
   por la consola tenía un "administrador" con cero permisos (403 en cualquier cosa). Se corrigió
   exportando `bootstrapAdmin`/`seedDefaultRoles` desde `@aurea/module-iam` y llamándolos después
   de `createUser` en `provision-complete.ts`. Verificado con un test que loguea al administrador
   recién creado y de verdad da de alta un paciente.
2. **Un alta fallida nunca llegaba a `failed`: quedaba en `provisioning` para siempre.** El
   `CHECK` de `platform.tenant.status` nunca incluyó `'failed'` (ni en `0002` ni en la ampliación
   de `0044-cierre-con-gracia.sql`) — el `UPDATE ... SET status = 'failed'` del bloque `catch`
   fallaba en silencio, atrapado por un `.catch(() => undefined)` pensado para errores de
   infraestructura, no de datos. Esto es la causa real y actual del síntoma que ya estaba
   anotado en `pendientes.md` ("el alta queda en «Creando» para siempre") — la causa original
   (dependía de un worker) ya se había resuelto en otro momento sin que se actualizara esa nota.
   Se corrigió con una migración (`0046-tenant-failed-status.sql`) que agrega `'failed'` al
   `CHECK`.

**Construido, con prueba y verificado en el navegador:**

- `GET /v1/platform/tenants` ahora devuelve plan, último acceso (`iam.session.last_seen_at`,
  requirió un nuevo `GRANT SELECT` para `aurea_platform`) y pagina (`limit`/`offset`/`total`,
  antes `LIMIT 100` fijo sin forma de ver más). Se puede ordenar por alta, facturación o último
  acceso.
- El alta de un centro ahora pide plan desde el formulario (la API ya lo aceptaba; el formulario
  nunca lo mostraba — por eso la facturación mensual daba siempre $0, como ya decía
  `pendientes.md`).
- `POST /v1/platform/plans`: crear un plan nuevo con límites (antes solo se podía activar/
  desactivar uno existente). El catálogo ahora también expone sus módulos (`modules: string[]`).
- `DELETE /v1/platform/tenants/:id`: cancela un alta que quedó en `failed` — borra lo que llegó a
  crearse (entidad legal, sucursal, administrador) por catálogo de tablas (mismo mecanismo que la
  exportación de `HU-037`, factorizado a `tenant-tables.ts`) y libera el subdominio.
  **Deliberadamente no hay "reintentar en el lugar"**: un alta fallida nunca se trata como "casi
  lista" — cancelar y volver a dar de alta con el mismo subdominio es más simple y más seguro que
  adivinar qué paso quedó a medias. Las tablas de solo inserción (`audit.log`,
  `audit.support_session`, etc.) no se pueden borrar ni se intenta de verdad: se verifica que
  estén vacías (lo están siempre, porque un alta fallida nunca llegó a escribir ahí) y se sigue.
- `HU-005.2`: `resumenNegocio` ahora calcula "centros en riesgo", literal como lo pide el
  escenario: activo, y (sin ingreso en los últimos 14 días, o con una factura vencida). No existe
  un campo "fecha de vencimiento" en `platform.invoice`, así que "vencida" se interpretó como
  "emitida, no pagada, y ya terminó su período" — un supuesto razonable, no una columna nueva
  inventada. Nueva pantalla: tarjeta "En riesgo" en el resumen de la consola.

- `HU-005.1`: **resuelto** (`HU-076`, 2026-12-05) — el listado de centros ahora trae, por fila,
  las cinco métricas de `billing.usage` (usuarios, sucursales, pacientes, almacenamiento,
  mensajes del mes), con el tope del plan cuando lo tiene. Se eligió mostrar las cinco en vez de
  una sola, que era justamente la ambigüedad que había quedado sin resolver: no se inventó una
  métrica nueva, se reutilizó la misma que ya ve el propio negocio en su pantalla de plan y
  consumo.

**Falta todavía (genuino, no bloqueado por nada externo salvo donde se indica):**

- `HU-005.3`: **resuelto** (`HU-068`, 2026-12-05) — la previsualización y la asignación ya
  prorratean de verdad, sincronizado con la suscripción propia del negocio si existe una.
- `HU-005.4`: **resuelto** (`HU-079`, 2026-12-05) — `abrirSoporte` emite un token de sesión real
  para el administrador del centro, con el mismo vencimiento que la sesión de soporte; cerrarla
  antes de tiempo corta el token de inmediato. El aviso es una consulta
  (`GET /v1/support/sessions/active?userId=`), con un banner real en la aplicación del negocio.
- `HU-005.0`: alta de otro superadmin solo por `tools/db/operator-add.mjs` (sin consola), y el
  token de operador no vence ni rota — ya estaba anotado, confirmado que sigue así.
- `HU-005.1`: subdominio repetido rechaza con 409 pero no sugiere uno libre, como pide el
  escenario.

**Deuda de higiene de datos encontrada, no corregida (no es código de producto):** cada corrida
de este archivo de pruebas crea planes nuevos (`crearPlan`) que quedan para siempre en el
catálogo — a diferencia de los negocios de prueba (que `afterAll` sí borra), no hay limpieza
porque no existe (ni debería inventarse acá) un "borrar un plan". En una base de desarrollo que
corre esta suite muchas veces, el catálogo de planes de la consola se llena de "Plan de prueba",
"Uno", etc. Mismo patrón que ya se había encontrado y resuelto para negocios de prueba — ver
`pendientes.md`.
