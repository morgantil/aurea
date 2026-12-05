# HU-074 · Encuestas de satisfacción

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | engagement (RET-08) |
| **Prioridad** | Could               |
| **Estado**    | lista               |

## Propósito

Sexta parte de la épica `RET`. Esta historia construye `RET-08`: una encuesta se envía sola
cuando se atiende a un cliente, su respuesta queda ligada a esa atención puntual, y hay
resultados agregados para ver cómo viene la satisfacción en conjunto.

## RET-08 — Encuestas de satisfacción (Could)

```gherkin
Escenario: se envía sola al atender, no hay que pedirla
  Dado un turno que pasa a "atendido"
  Cuando el trabajador procesa ese cambio de estado
  Entonces se genera la encuesta de esa atención (y, si existe la plantilla, se encola un mensaje
  al cliente) — sin que nadie la dispare a mano

Escenario: la respuesta queda ligada a la sesión que la originó
  Dado una encuesta generada para un turno puntual
  Cuando el cliente responde
  Entonces esa respuesta queda asociada a ese turno — nunca mezclada con la de otra atención

Escenario: hay resultados agregados
  Dado varias respuestas con distintos puntajes
  Cuando se pide el resultado agregado
  Entonces aparece cuántas se enviaron, cuántas se respondieron y el promedio
```

## Qué se construyó

- `engagement.survey_response`: cliente, **turno** (`appointment_id`, único por turno — es la
  "sesión que la originó"), puntaje (1 a 5, ver supuestos), comentario opcional, cuándo se envió,
  cuándo se respondió (si todavía no, `null`).
- **Envío automático, enganchado al mismo lugar que ya dispara la comisión y el consumo de stock
  al atender un turno** (`apps/worker/src/handlers.ts`, `to === "attended"`, mismo patrón que
  `HU-055`/`HU-057`): genera la fila de la encuesta y, si el negocio ya creó la plantilla
  `encuesta-satisfaccion`, encola el mensaje; si no existe la plantilla, no pasa nada — mismo
  criterio que ya usa la oferta de hueco liberado cuando no hay plantilla de WhatsApp. Idempotente
  por turno: si el evento llegara dos veces, la segunda no duplica nada.
- `POST /v1/engagement/surveys/:id/respond`: registra el puntaje; responder una encuesta ya
  respondida da 409.
- `GET /v1/engagement/surveys/appointment/:appointmentId`: la encuesta de un turno puntual (o
  404 si ese turno no generó ninguna — porque todavía no se atendió, o porque la encuesta es de
  antes de esta historia).
- `GET /v1/engagement/surveys/results`: enviadas, respondidas, tasa de respuesta y promedio.

## Supuestos (regla 2 de `AGENTS.md`)

- **Puntaje de 1 a 5.** El análisis funcional no fija una escala — se eligió la más simple y
  común para una encuesta de satisfacción de un solo número (no es NPS de 0 a 10, que mide otra
  cosa: intención de recomendar, no satisfacción puntual de la atención).
- **No se construye el flujo del portal del paciente para responder sin iniciar sesión de
  negocio.** `RET-08` no pide una pantalla, y el resto de la épica (`HU-069` a `HU-073`) ya
  estableció el mismo criterio: API primero. El enlace que el cliente recibiría por mensaje para
  responder sin loguearse (parecido a `/v1/portal/tokens`) es una integración de portal aparte, si
  se pide.
- **Un turno sin plantilla de encuesta configurada no se queda sin su fila.** Se genera igual
  `engagement.survey_response` (para que la respuesta se pueda registrar cuando corresponda,
  aunque no se haya mandado ningún mensaje) — solo el envío del mensaje en sí es condicional a que
  exista la plantilla.

## Cómo verificar

1. Crear la plantilla `encuesta-satisfaccion` (opcional) y atender un turno (`scheduled` →
   `in_room` → `attended`).
2. `GET /v1/engagement/surveys/appointment/:id` del turno atendido → aparece la encuesta, sin
   responder.
3. Responderla con un puntaje → 200. Responderla de nuevo → 409.
4. Atender un turno sin esa plantilla creada → la fila de la encuesta se genera igual, sin
   mensaje encolado.
5. Con varias respuestas, pedir `GET /v1/engagement/surveys/results` → los números coinciden.

## Criterios de aceptación

- Cada encuesta queda asociada a un único turno — nunca se mezclan respuestas de atenciones
  distintas.
- Ninguna encuesta se genera a mano: solo al procesar el cambio de estado a "atendido".
- Los resultados agregados son siempre una consulta contra las respuestas reales, nunca un
  número aparte.

## Fuera de alcance

- Pantalla propia, tanto de negocio como de portal del paciente.
- Resultados agregados por profesional o por servicio (eso encaja mejor en `RET-09`, el tablero
  de retención, que ya compara contra los mismos períodos que los reportes).
