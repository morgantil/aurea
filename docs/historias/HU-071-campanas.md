# HU-071 · Campañas

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | engagement (RET-05) |
| **Prioridad** | Should              |
| **Estado**    | lista               |

## Propósito

Tercera parte de la épica `RET` (`HU-069` segmentos, `HU-070` seguimientos y alertas). Esta
historia construye `RET-05`: una campaña es segmento + plantilla + programación, con métricas de
envío y respuesta — y no reinventa nada de `comms` (`HU-014`/`HU-054`/`HU-061`): usa ese módulo
para el envío real, así que hereda gratis sus reglas de consentimiento y supresión.

## RET-05 — Campañas (Should)

```gherkin
Escenario: una campaña respeta bajas y consentimientos
  Dado un segmento que incluye a un cliente sin consentimiento de marketing o con su dirección
  suprimida por un rebote previo
  Cuando se envía la campaña
  Entonces ese destinatario queda registrado como suprimido, igual que cualquier mensaje directo,
  y no se le envía nada

Escenario: las métricas coinciden con los envíos registrados
  Dado una campaña ya enviada
  Cuando se consultan sus métricas
  Entonces los conteos por estado son exactamente los de los mensajes reales que generó, no un
  número aparte
```

## Qué se construyó

- `engagement.campaign`: nombre, segmento, canal, código de plantilla (de `comms.template`,
  validado al crear), fecha de envío programada (opcional — sin ella, se envía ya), estado
  (`draft` → `sending` → `sent`).
- `engagement.campaign_recipient`: une cada destinatario con el `comms.message` real que generó
  su envío — es la prueba de que las métricas no son un conteo aparte, sino el mismo mensaje que
  ya pasa por toda la lógica de `comms` (consentimiento, horario, supresión, reintentos).
- `POST /v1/engagement/campaigns`: crea en `draft`, validando que el segmento exista y esté
  activo y que la plantilla exista para ese canal.
- `POST /v1/engagement/campaigns/:id/send`: toma la lista de miembros del segmento **en ese
  momento** (una sola vez, no un proceso que siga agregando gente después) y encola un mensaje
  por cada uno llamando a `enqueueMessage` de `comms` — la misma puerta que usa un recordatorio de
  turno o una respuesta de la bandeja. Enviar una campaña ya enviada da 409.
- `GET /v1/engagement/campaigns` y `GET /v1/engagement/campaigns/:id/metrics`: destinatarios por
  estado real del mensaje (`queued`/`sent`/`delivered`/`bounced`/`suppressed`/`failed`) y
  respuestas (clientes de la campaña con al menos un mensaje entrante después del envío).

## Supuestos (regla 2 de `AGENTS.md`)

- **"Programación" es la hora de entrega de cada mensaje, no una tarea aparte.** `comms` ya tiene
  un despachador (`dispatchDue`) que entrega los mensajes en cola cuando llega su `scheduledAt`.
  Una campaña programada para el futuro simplemente pasa esa fecha a cada mensaje que encola; no
  hace falta un segundo cron que "dispare" el armado de la lista en ese momento.
- **La lista de destinatarios se fija al enviar, no se recalcula después.** El segmento sigue
  vivo para todo lo demás (`HU-069`), pero una campaña ya lanzada es un hecho histórico: no le
  suma gente que entra al segmento más tarde, ni le quita a quien sale.
- **"Respuesta"** = el cliente de la campaña tiene al menos un mensaje entrante
  (`comms.inbound_message`, `HU-061`) después de que la campaña se lanzó. No distingue si la
  respuesta fue al mensaje de la campaña puntualmente o a otra cosa — una clínica no tiene manera
  de saberlo con certeza tampoco, y es la misma ambigüedad que ya acepta la bandeja de
  conversaciones.
- **Un destinatario que falla al encolar (ej. cuota de mensajes agotada, `COM-09`) no frena a los
  demás.** Se registra como fallido y se sigue con el resto; la campaña igual termina en `sent`.
  No hay botón de "reintentar los que fallaron" — es una historia aparte si se necesita.

## Cómo verificar

1. Crear una campaña contra un segmento con clientes variados (alguno sin consentimiento o con
   su dirección suprimida) y una plantilla real, con `templateCode` que exista para ese canal.
2. Enviarla. Verificar en `comms.message` que cada destinatario generó exactamente un mensaje, en
   el estado que le corresponde (algunos `queued`, el sin-consentimiento en `suppressed`).
3. Pedir las métricas: los conteos por estado tienen que coincidir uno a uno con esos mensajes.
4. Enviarla de nuevo → 409.
5. Registrar un mensaje entrante de uno de los destinatarios y volver a pedir las métricas: el
   conteo de respuestas sube en uno.

## Criterios de aceptación

- Ningún destinatario sin consentimiento o con dirección suprimida recibe un envío real — lo
  decide la misma lógica que ya usa cualquier mensaje directo de `comms`.
- Las métricas de una campaña son siempre una consulta contra los mensajes reales que generó, no
  un contador separado que se pueda desincronizar.
- Una campaña no se puede enviar dos veces.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que `HU-069`/`HU-070`).
- Reenvío automático a quien no respondió, A/B testing de plantillas, o segmentación dentro de la
  misma campaña (ej. una plantilla distinta para VIP) — la campaña usa un segmento y una
  plantilla, tal como pide `RET-05`.
