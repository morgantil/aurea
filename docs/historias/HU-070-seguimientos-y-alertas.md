# HU-070 · Seguimientos y sus alertas

| Campo         | Valor                      |
| ------------- | -------------------------- |
| **Módulo**    | engagement (RET-03/RET-04) |
| **Prioridad** | Must/Should                |
| **Estado**    | lista                      |

## Propósito

Segunda parte de la épica `RET` (`HU-069` hizo la primera, segmentos). Esta historia construye
`RET-03` (seguimientos: registro de contacto con tipo, resultado, responsable, fecha y próximo
paso) y `RET-04` (sus alertas: inactividad, presupuesto sin seguimiento, reclamo abierto).

## RET-03 — Seguimientos (Must)

```gherkin
Escenario: un seguimiento sin resultado no se puede cerrar
  Dado un seguimiento abierto
  Cuando se intenta cerrar sin indicar un resultado
  Entonces se rechaza

Escenario: el historial es consultable por cliente y por responsable
  Dado varios seguimientos de distintos clientes y responsables
  Cuando se pide el historial filtrado por uno u otro
  Entonces aparecen exactamente los que corresponden
```

## RET-04 — Alertas de seguimiento (Should)

```gherkin
Escenario: tres reglas generan la alerta, no una tabla a mano
  Dado un cliente sin contacto reciente, un presupuesto sin seguimiento, o un reclamo sin cerrar
  Cuando se pide la lista de alertas
  Entonces aparecen, calculadas en el momento

Escenario: se cierra sola al registrarse el contacto
  Dado una alerta activa
  Cuando se registra el seguimiento que la origina (o se cierra el reclamo)
  Entonces la alerta deja de aparecer, sin que nadie la cierre a mano
```

## Qué se construyó

- `engagement.follow_up`: paciente, tipo (`call`/`whatsapp`/`email`/`visit`/`complaint`/`other`),
  estado (`open`/`closed`), resultado, responsable, fecha, próximo paso. Un `CHECK` en la base
  impide guardar un cierre sin resultado — no es solo una validación de la aplicación.
- `GET /v1/engagement/follow-ups?patientId=&responsibleUserId=`: el historial, filtrable por
  cualquiera de los dos (o ambos).
- `POST .../follow-ups/:id/close`: exige `result`; cerrar dos veces da 409.
- `GET /v1/engagement/alerts`: las tres alertas de `RET-04`, calculadas en el momento contra
  `engagement.follow_up`, `sales.quote` y `crm.patient` — igual que los segmentos de `HU-069`,
  nunca guardadas, nunca "cerradas" a mano.

## Supuestos (regla 2 de `AGENTS.md`)

- **Un reclamo no es una entidad aparte.** "Reclamo abierto" es, literal, un seguimiento con
  `type = 'complaint'` que sigue `status = 'open'` — mismo ciclo de vida que cualquier otro
  contacto. Inventar una tabla de reclamos hubiera sido duplicar algo que el seguimiento ya
  resuelve.
- **Inactividad**: sin ningún seguimiento ni atención real en 60 días (umbral elegido, no
  especificado por el análisis funcional — razonable para una clínica de estética, no para un
  comercio de alta frecuencia).
- **Presupuesto sin seguimiento**: un presupuesto todavía vivo (no convertido, cancelado, vencido
  ni pendiente de autorización aparte) con más de 7 días desde que se creó, sin ningún
  seguimiento del mismo cliente después de esa fecha.
- **"Se cierra al registrarse el contacto"**: no hay ningún estado de alerta que alguien marque
  como leída o resuelta — la alerta es, en todo momento, el resultado de la consulta. Si deja de
  cumplir la regla, deja de aparecer; no hay nada más que hacer.

## Cómo verificar

1. Crear un seguimiento sin `result` y cerrarlo → 400. Cerrarlo con `result` → 200. Cerrarlo de
   nuevo → 409.
2. Un cliente sin seguimientos ni turnos atendidos hace más de 60 días aparece en
   `GET /v1/engagement/alerts` con `kind: "inactividad"`; registrarle un seguimiento lo quita.
3. Un presupuesto de más de 7 días sin seguimiento aparece como `presupuesto_sin_seguimiento`;
   registrar un seguimiento del mismo cliente lo quita.
4. Un seguimiento `type: "complaint"` abierto aparece como `reclamo_abierto`; cerrarlo lo quita.

## Criterios de aceptación

- Ningún seguimiento se puede cerrar sin resultado (ni por la aplicación ni escribiendo directo
  en la base: el `CHECK` lo impide en los dos casos).
- El historial filtra correctamente por paciente y por responsable, juntos o por separado.
- Las tres alertas reflejan siempre el estado actual, nunca uno guardado de una corrida anterior.

## Fuera de alcance

- Pantalla propia (API primero, igual criterio que `HU-061`/`HU-069`).
- Un cron que "dispare" las alertas (por ejemplo, para notificar): se consultan a pedido, no se
  empujan. Si se necesita avisar proactivamente, es una historia aparte que decida el canal.
