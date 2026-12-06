# HU-077 · Webhooks salientes

| Campo         | Valor                 |
| ------------- | --------------------- |
| **Módulo**    | integrations (INT-02) |
| **Prioridad** | Should                |
| **Estado**    | lista                 |

## Propósito

Segunda de las tres piezas sueltas retomadas tras el cierre de la épica `RET`. Construye `INT-02`:
un negocio puede suscribirse a los eventos que ya publica el sistema y recibirlos por HTTP, con
firma, reintento con retroceso, y un registro de entregas que se puede inspeccionar.

## INT-02 — Webhooks (Should)

```gherkin
Escenario: un webhook fallido se reintenta con retroceso
  Dado una suscripción cuya URL no responde
  Cuando ocurre un evento que le corresponde
  Entonces se reintenta varias veces, con una espera que crece entre intento e intento
  Y después de agotar los intentos, queda marcado como fallido, no en un reintento infinito

Escenario: se puede inspeccionar
  Dado entregas ya intentadas, con éxito o sin él
  Cuando se pide el historial de una suscripción
  Entonces aparecen todas, con su estado, sus intentos y el último error si lo tuvo
```

## Qué se construyó

- **No se inventa una segunda lista de eventos.** Una suscripción (`integration.webhook_subscription`)
  pide uno o más `event_types`, que son, literalmente, los mismos `type` que ya usa
  `events.outbox_event` en todo el sistema (`scheduling.appointment.status_changed`,
  `comms.message.queued`, `platform.tenant.provisioned`, etc.) — el mismo vocabulario que ya existe,
  no uno nuevo.
- **El reparto no depende de que el evento tenga ya un manejador de negocio.** El despachador del
  trabajador (`apps/worker/src/dispatcher.ts`) ahora tiene un segundo punto de entrada, además del
  manejador por tipo que ya tenía: un "reparto universal", que se llama para **cualquier** evento,
  con su propia clave de idempotencia (`integrations:webhooks`, separada de `worker:<tipo>`) —
  así no interfiere con los manejadores existentes ni con sus reintentos. `enqueueWebhookDeliveries`
  (en `integrations`) usa ese punto de entrada: busca las suscripciones activas de ese negocio para
  ese tipo de evento y genera una fila de entrega por cada una.
- `integration.webhook_delivery`: una fila por combinación de suscripción y evento (única, para
  que un reparto repetido no duplique la entrega). Firma: `X-Aurea-Signature`, HMAC-SHA256 del
  cuerpo con el secreto de la suscripción — mismo esquema que ya usa `assertSignature` para los
  webhooks **entrantes** de esta misma sesión, aplicado ahora en la dirección contraria.
- Reintento con retroceso: reutiliza `backoffMs` del dominio de `integrations`, que ya existía
  para los reintentos de los adaptadores externos (créditos, mensajería). Hasta 5 intentos; agotados,
  la entrega queda `failed` — no reintenta para siempre.
- Tarea programada nueva (`integrations.webhooks_dispatch_due`, cada minuto): despacha las
  entregas pendientes cuyo `next_attempt_at` ya llegó, mismo patrón que `comms.dispatch_due`
  (`HU-055`).
- `POST /v1/integrations/webhooks/subscriptions`, `GET .../subscriptions`,
  `POST .../subscriptions/:id/deactivate`, `GET .../subscriptions/:id/deliveries`.

## Supuestos (regla 2 de `AGENTS.md`)

- **El secreto se muestra siempre, no solo al crear.** No es una credencial de acceso a AUREA (no
  abre nada de este lado): es lo que el negocio necesita darle a su propio desarrollador para que
  verifique la firma. Ocultarlo después de la creación, como un token de operador, hubiera sido
  copiar un patrón que no aplica acá.
- **Sin rotación de secreto ni edición de una suscripción existente.** Si cambia la URL o el
  secreto, se desactiva la vieja y se crea una nueva — más simple y más seguro que mutar una
  suscripción en uso, y el análisis funcional no pide editar, pide suscribirse.
- **El reparto universal no reemplaza ni toca los manejadores de negocio existentes.** Usa su
  propia clave de idempotencia; si un manejador de negocio falla y se reintenta, el reparto a
  webhooks de ese mismo evento no se repite (ya quedó hecho con su propia clave).
- **Fallo del lado del suscriptor no es retryable-o-no según el mensaje**, a diferencia de
  `isRetryable` (pensado para errores estables de un proveedor externo conocido): cualquier error
  de entrega se reintenta igual hasta agotar los intentos, porque un servidor del negocio puede
  estar caído por cualquier motivo transitorio.

## Bugs encontrados y corregidos en el camino

- La migración original declaraba `next_attempt_at NOT NULL`, pero una entrega que agota sus
  intentos no tiene ningún próximo intento que programar (`null`, a propósito). La propia prueba
  de "agotados los intentos, queda `failed`" lo encontró de inmediato; se corrigió la columna a
  nullable antes de que la migración se commiteara.
- El contador `failed` de `dispatchDueWebhooks` sumaba en **cada** reintento, no solo cuando la
  entrega agotaba sus intentos de verdad — visible recién con una prueba que reintentaba varias
  veces seguidas, no con un solo fallo simulado.
- **Hallazgo más importante, y previo a esta historia**: al correr `apps/worker` de punta a
  punta por primera vez en esta sesión (para probar el reparto universal contra el despachador
  real, no solo mockeado), `claimInbox` fallaba con "permission denied for table inbox_event" —
  el rol `aurea_platform` (bajo el que corre todo el despachador) tenía `SELECT, INSERT, UPDATE`
  sobre `events.outbox_event` pero **nunca** ningún permiso sobre `events.inbox_event`. Sin este
  grant, el despachador nunca pudo marcar ningún evento como recibido por ningún consumidor, para
  ningún manejador de ningún módulo — no es un problema de `INT-02`, es el mismo "rol de
  plataforma sin acceso a un esquema que necesita" que ya había aparecido cuatro veces antes
  (portal, payments, comms, comms de nuevo). Corregido con una migración nueva en `packages/db`
  (`0002-events-platform-grant.sql`). Verificado arrancando el trabajador real contra la base de
  desarrollo: pasó de fallar en cada ciclo a despachar el backlog acumulado de toda la sesión.

## Cómo verificar

1. Crear una suscripción a `scheduling.appointment.status_changed` apuntando a una URL que no
   responde.
2. Atender un turno → se genera una entrega `pending`; tras los reintentos (con espera creciente
   entre cada uno) queda `failed`, con el último error.
3. Apuntar una segunda suscripción a una URL que sí responde `200` → su entrega queda `delivered`.
4. `GET .../subscriptions/:id/deliveries` muestra el historial completo de cada una.
5. La firma del cuerpo recibido, verificada con el secreto de la suscripción, coincide.

## Criterios de aceptación

- Una entrega fallida se reintenta con una espera que crece entre intento e intento, hasta un
  tope — nunca para siempre.
- Toda entrega (exitosa o no) queda en el registro, inspeccionable por suscripción.
- El reparto a webhooks no depende de que exista un manejador de negocio para ese tipo de evento.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de los módulos de esta sesión).
- Editar o rotar una suscripción existente.
- Filtrar eventos por contenido del payload, solo por tipo.
