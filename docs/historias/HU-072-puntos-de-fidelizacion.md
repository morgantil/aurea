# HU-072 · Puntos de fidelización

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | engagement (RET-06) |
| **Prioridad** | Should              |
| **Estado**    | lista               |

## Propósito

Cuarta parte de la épica `RET` (`HU-069` segmentos, `HU-070` seguimientos y alertas, `HU-071`
campañas). Esta historia construye `RET-06`: reglas de acumulación y canje de puntos por
concepto, con vigencia opcional, y un saldo que siempre se deriva de los movimientos — nunca un
número que alguien pueda tocar a mano.

## RET-06 — Puntos de fidelización (Should)

```gherkin
Escenario: el saldo es siempre derivado, nunca editable a mano
  Dado un cliente con varios movimientos de puntos (algunos de acumulación, alguno de canje)
  Cuando se consulta su saldo
  Entonces es exactamente la suma de esos movimientos — no existe ninguna operación que lo
  sobrescriba directamente

Escenario: una regla fuera de su vigencia no se puede aplicar
  Dado una regla con una fecha de inicio o de fin
  Cuando se intenta aplicar fuera de ese rango
  Entonces se rechaza

Escenario: no se puede canjear más de lo que hay
  Dado un cliente con menos puntos que los que pide una regla de canje
  Cuando se intenta aplicar esa regla
  Entonces se rechaza
```

## Qué se construyó

- `engagement.loyalty_rule`: concepto (texto libre, ej. "compra-mostrador", "canje-10%off"),
  tipo (`earn` acumula / `redeem` canjea), puntos fijos por aplicación, vigencia opcional
  (`validFrom`/`validUntil`), activa o no.
- `engagement.loyalty_movement`: **de solo inserción** — ni la aplicación ni nadie con acceso
  directo a la base tiene permiso de `UPDATE` sobre esta tabla (mismo criterio que
  `comms.inbound_message`). Cada aplicación de una regla genera un movimiento con signo: positivo
  si acumula, negativo si canjea.
- `POST /v1/engagement/loyalty/rules`: crea una regla.
- `GET /v1/engagement/loyalty/rules`: las reglas activas.
- `POST /v1/engagement/loyalty/apply`: aplica una regla a un cliente — rechaza si la regla está
  fuera de su vigencia, o si es de canje y el cliente no tiene saldo suficiente.
- `GET /v1/engagement/loyalty/patients/:id/balance`: el saldo, siempre `sum(points)` sobre los
  movimientos del cliente.
- `GET /v1/engagement/loyalty/patients/:id/movements`: el historial, para poder auditar de dónde
  salió cada punto.

## Supuestos (regla 2 de `AGENTS.md`)

- **Una regla no tiene una tasa variable, tiene un valor fijo en puntos por aplicación.** "1 punto
  por cada $100 gastado" sería una tasa; el análisis funcional no la pide — pide "reglas de
  acumulación y canje por concepto", que es exactamente lo que es cada regla: un concepto, un
  signo, una cantidad fija de puntos.
- **La vigencia es de la regla, no de cada punto ganado.** "Con vigencia opcional" se interpretó
  como una ventana de fechas en la que la regla se puede aplicar (ej. una promoción de diciembre),
  no como un vencimiento individual de cada punto ya acumulado — eso sería una historia de
  retención de puntos aparte, no lo que pide `RET-06`.
- **No hay ningún disparador automático.** Una regla se aplica explícitamente (quien atiende al
  cliente la aplica, o un flujo que se construya después la llama) — esta historia no mete
  puntos automáticos en cada venta o turno atendido; eso sería inventar un alcance que
  `RET-06` no pide.

## Cómo verificar

1. Crear una regla `earn` ("compra-mostrador", 10 puntos) y una `redeem`
   ("canje-descuento", 500 puntos).
2. Aplicar la de acumulación tres veces a un cliente → saldo: 30.
3. Intentar aplicar la de canje → 412 (saldo insuficiente).
4. Aplicar la de acumulación hasta llegar a 500 o más, después aplicar el canje → saldo baja en
   500, exactamente.
5. Crear una regla con `validUntil` en el pasado y tratar de aplicarla → se rechaza.
6. Consultar el historial del cliente: cada movimiento aparece con su concepto y signo.

## Criterios de aceptación

- El saldo de un cliente es siempre `sum(points)` de sus movimientos — no hay una columna de
  saldo que se pueda escribir directamente.
- Ninguna regla se puede aplicar fuera de su vigencia.
- Ningún canje deja a un cliente con saldo negativo.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de la épica).
- Disparo automático desde ventas, turnos u otro módulo.
- Vencimiento individual de puntos ya acumulados.
