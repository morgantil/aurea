# HU-073 · Membresías

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | engagement (RET-07) |
| **Prioridad** | Could               |
| **Estado**    | lista               |

## Propósito

Quinta parte de la épica `RET` (`HU-069` segmentos, `HU-070` seguimientos y alertas, `HU-071`
campañas, `HU-072` puntos de fidelización). Esta historia construye `RET-07`: niveles de
membresía con beneficios y una condición de permanencia, donde el nivel se recalcula por regla y
queda un historial de cada cambio.

## RET-07 — Membresías (Could)

```gherkin
Escenario: el nivel se recalcula por regla, no se asigna a mano
  Dado un cliente cuyo saldo de puntos cruza el umbral de un nivel superior
  Cuando se recalcula su membresía
  Entonces pasa a ese nivel, y queda un registro del cambio

Escenario: se conserva el historial de cambios
  Dado un cliente que subió y después bajó de nivel
  Cuando se consulta su historial
  Entonces aparecen los dos cambios, en orden, cada uno con su fecha
```

## Qué se construyó

- **El nivel se basa en el saldo de puntos de fidelización de `RET-06` (`HU-072`), no en una
  métrica aparte** (ver Supuestos). `engagement.membership_tier`: nombre, puntos mínimos para
  alcanzarlo, beneficios (texto libre), activo o no.
- `engagement.membership_history`: **de solo inserción**, mismo criterio que
  `engagement.loyalty_movement` y `comms.inbound_message` — cada cambio de nivel (no cada
  recálculo: solo cuando el nivel resultante es distinto del actual) agrega una fila con el nivel
  anterior, el nuevo, el saldo en ese momento y la fecha. El nivel actual de un cliente es,
  siempre, la fila más reciente de su historial — no hay una columna de "nivel actual" aparte que
  se pueda desincronizar de ese historial.
- `POST /v1/engagement/membership/tiers`: crea un nivel.
- `GET /v1/engagement/membership/tiers`: los niveles activos, ordenados por puntos mínimos.
- `POST /v1/engagement/membership/patients/:id/recalculate`: recalcula el nivel de un cliente
  contra su saldo actual de puntos; si cambia, agrega la fila de historial.
- `GET /v1/engagement/membership/patients/:id`: nivel actual (o ninguno) y saldo de puntos.
- `GET /v1/engagement/membership/patients/:id/history`: el historial completo.

## Supuestos (regla 2 de `AGENTS.md`)

- **La condición de permanencia es el saldo de puntos de fidelización, no una métrica nueva.**
  El análisis funcional no dice contra qué se mide un nivel — inventar una segunda fuente de
  verdad (ej. "gasto histórico") hubiera sido agregar un requisito que no está pedido, cuando ya
  existe una magnitud construida (`RET-06`) que resuelve exactamente esto, con el mismo criterio
  que usan casi todos los programas de fidelización reales (nivel = puntos acumulados).
- **"Se recalcula por regla" es una acción explícita, no un valor siempre vivo como los
  segmentos.** A diferencia de `RET-01` (donde la pertenencia se calcula en cada lectura), un
  nivel de membresía se fija al recalcular — así tiene sentido hablar de "el cambio" y guardar un
  historial de cambios, que es exactamente lo que pide el criterio de aceptación. Si fuera
  siempre vivo, no habría "cambios" que conservar, solo un valor actual.
- **Los beneficios son una descripción, no un motor de reglas.** `RET-07` pide "niveles con
  beneficios asociados", no que el sistema aplique descuentos o perks automáticamente — eso sería
  una historia aparte (y probablemente del módulo de ventas o cobros) si se necesita.

## Cómo verificar

1. Crear tres niveles: Bronce (0 puntos), Plata (200 puntos), Oro (500 puntos).
2. Un cliente sin puntos, al recalcular, queda en Bronce.
3. Acumular puntos (vía `RET-06`) hasta 250 y recalcular → pasa a Plata; el historial tiene una
   fila (Bronce → Plata).
4. Canjear puntos hasta quedar con 50 y recalcular → vuelve a Bronce; el historial tiene una
   segunda fila (Plata → Bronce), en orden.
5. Recalcular sin que el saldo haya cruzado ningún umbral → no se agrega ninguna fila nueva.

## Criterios de aceptación

- El nivel de un cliente nunca se asigna directamente: solo existe como resultado de
  `recalculate`, contra una regla (el umbral de puntos del nivel).
- Cada cambio de nivel real queda registrado, en orden, con su fecha — un recálculo que no
  cambia nada no ensucia el historial.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de la épica).
- Aplicación automática de los beneficios de un nivel (descuentos, prioridad de turnos, etc.).
- Recalculo automático disparado por cada movimiento de puntos — se llama explícitamente, igual
  que aplicar una regla de fidelización.
