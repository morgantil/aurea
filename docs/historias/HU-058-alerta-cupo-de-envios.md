| Campo         | Valor                           |
| ------------- | ------------------------------- |
| **Módulo**    | billing + comms + web           |
| **Prioridad** | Must (`COM-09`)                 |
| **Estado**    | lista                           |
| **Cubre**     | `COM-09` (la mitad que faltaba) |

## Propósito

Avisar **antes** de llegar al cupo de mensajes del plan, no solo rechazar el envío cuando ya se
llegó.

## Lo que ya estaba hecho (no es esta historia)

`COM-09` pide dos cosas: "cupo de envíos por plan y período" y "alerta al acercarse al límite".
Al revisar el código para elegir la próxima historia se encontró que **la primera mitad ya
estaba construida y probada**, desde el 2026-11-30 (`docs/pendientes.md`, "PLN — el cupo del plan
bloquea de verdad, no solo avisa"): `comms.enqueueMessage` llama a `billing.assertCanAdd(context,
"messages_month")` antes de encolar, y hay una prueba de aceptación
(`apps/api/src/billing.test.ts`, "también bloquea un mensaje nuevo al llegar al tope") que lo
confirma contra un plan con cupo cero. `GET /v1/billing/usage` ya devuelve el uso y el tope de
`messages_month` junto con los demás, y la pantalla `Suscripción` ya los muestra con una barra por
métrica.

Lo que falta, y es todo lo que resuelve esta historia, es la mitad que el documento funcional
llama "alerta al acercarse al límite": hoy la barra solo distingue **"está bien" / "ya se
bloqueó"**, nada entre medio. Un negocio que va por el 95 % de su cupo de mensajes del mes no
tiene ninguna señal hasta que el próximo envío se rechaza.

## Contrato

Sin ruta nueva. `GET /v1/billing/usage` ya devuelve, por métrica:

```json
{
  "metric": "messages_month",
  "used": 420,
  "limit": 500,
  "check": { "allowed": true, "used": 420, "limit": 500, "remaining": 80, "nearLimit": true }
}
```

`nearLimit` es el único campo nuevo: `true` cuando el uso llegó al 80 % del tope o más, pero
todavía no se bloqueó. La pantalla `Suscripción` pinta la barra de ese color de aviso
(`--aviso`, ya existe en el sistema de diseño) en vez del color normal, y agrega el texto
"cerca del límite" al lado del número.

## Escenarios

```gherkin
Escenario: lejos del cupo no hay alerta
  Dado un plan con cupo de 500 mensajes al mes
  Y el negocio lleva 100 mensajes enviados este mes
  Cuando se consulta el uso
  Entonces nearLimit es false

Escenario: cerca del cupo, todavía permitido, hay alerta
  Dado el mismo plan
  Y el negocio lleva 420 mensajes (84 % del cupo)
  Cuando se consulta el uso
  Entonces allowed es true y nearLimit es true

Escenario: por encima del cupo, ya bloqueado, no es "cerca": ya pasó
  Dado el mismo plan
  Y el uso registrado ya superó el cupo (501 de 500 — en la práctica no pasa con mensajes,
    porque el envío se rechaza antes de llegar ahí, pero puede pasar si el negocio bajó de plan
    después de haber usado más)
  Cuando se consulta el uso
  Entonces allowed es false y nearLimit es false (el estado relevante ahora es el bloqueo, no
    la cercanía)

Escenario: un plan sin tope nunca alerta
  Dado un plan con messages_month sin límite (null)
  Cuando se consulta el uso, sea cual sea el uso real
  Entonces nearLimit es false
```

## Supuestos (regla 2 de `AGENTS.md`)

- **El umbral es 80 %.** El análisis funcional no fija un número ("al acercarse al límite"); se
  tomó el valor de referencia habitual para este tipo de alerta de cupo. Documentado como
  constante (`UMBRAL_ALERTA_CUPO`) en el dominio de `billing`, no repartido en cada módulo.
- **La alerta es pasiva (un indicador que el usuario ve si entra a "Plan y consumo"), no un envío
  proactivo** (correo, WhatsApp) **al administrador del negocio.** El sistema hoy no tiene ningún
  canal para avisar a alguien del _staff_ (`comms.enqueueMessage` manda a `crm.patient`, no a un
  usuario de `iam`) — construir ese canal es una pieza nueva de infraestructura que ningún otro
  "aviso" del sistema usa todavía (los vencimientos de `RET` y la factura fiscal pendiente de
  `COB-08` tienen el mismo patrón: se consultan, no se empujan). Agregarlo acá sería inventar una
  pieza no pedida por esta historia puntual.
- **Es genérico, no solo para `messages_month`.** `checkLimit` es una única función que usan las
  cinco métricas del plan (`seats`, `branches`, `patients`, `storage_mb`, `messages_month`,
  `documents`); separar un camino distinto solo para mensajes hubiera sido una rama de código
  artificial. El efecto es que la misma barra de "Plan y consumo" ahora avisa temprano en
  cualquier métrica — no es alcance nuevo, es cómo ya estaba construido el mecanismo que
  `COM-09` pide usar.
- **"Cerca" no aplica una vez bloqueado.** Si ya se superó el cupo, el indicador relevante es el
  bloqueo (`allowed: false`), no la cercanía — mostrar los dos a la vez sería redundante y
  confuso.
- **Hallazgo documentado, no corregido en esta historia**: `GET /v1/billing/usage` llama
  `checkLimit(fila, 0)` (muestra el estado actual, sin simular un alta más), así que `allowed`
  nunca pasa a `false` en la pantalla hasta que `used` **supera** el tope, no al llegar justo a
  él. Para `messages_month` eso en la práctica nunca se ve (`assertCanAdd` ya bloquea el envío
  antes de que `used` llegue a superarlo), pero significa que la barra roja ("al-limite") de
  "Plan y consumo" no se activa nunca para una métrica bien protegida — queda siempre en el color
  de "cerca del límite" al tope exacto. No es un bug que esta historia introduzca ni que le
  corresponda arreglar (es el mismo `checkLimit(fila, 0)` de antes de `HU-058`); se anota en
  `pendientes.md` para quien revise la pantalla de planes más adelante.

## Cómo verificar

1. Crear un plan de prueba con `messages_month` en 500 (o usar `esencial`, que ya lo tiene).
2. Suscribir un negocio y enviar mensajes hasta ~420 (84 %, vía `crm.patient` + plantilla).
3. `GET /v1/billing/usage`: la fila de `messages_month` trae `check.nearLimit: true`,
   `check.allowed: true`.
4. Abrir "Plan y consumo" en la interfaz: la barra de mensajes se ve en el color de aviso con el
   texto "cerca del límite".
5. Seguir enviando hasta 500: `check.allowed` pasa a `false`, `check.nearLimit` vuelve a `false`
   (ya no es "cerca", ya está bloqueado) y el próximo envío se rechaza con 412 (esto ya estaba
   probado desde antes, se vuelve a correr sin tocarlo).

## Criterios de aceptación

- `checkLimit` devuelve `nearLimit: true` cuando el uso llega al 80 % del tope sin haberlo
  superado todavía.
- Por debajo del 80 %, sin tope, o ya bloqueado: `nearLimit` es `false`.
- La pantalla "Plan y consumo" distingue visualmente los tres estados (normal, cerca, bloqueado).

## Fuera de alcance

- Avisar por WhatsApp/correo al administrador del negocio (no hay canal para eso todavía).
- Umbral configurable por negocio o por métrica.
- Cualquier cambio al bloqueo en sí (`assertCanAdd`/`assertWithinLimit`), que ya funciona y ya
  está probado.
