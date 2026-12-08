# HU-107 · Reversa de un cobro con su asiento contrario (FIN-15)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | FIN   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`FIN-15` es _Must_: "reverso de cualquier movimiento económico mediante un asiento contrario, con
motivo y permiso. → Aceptación: el movimiento original permanece visible e inalterado." Es un
**bug de corrección, no un requisito sin construir**: `reversePayment` existe, pide motivo, exige
el permiso sensible (`finance.payment.reverse`) y marca el pago como `reversed` — pero nunca
asienta nada. El saldo del cliente (que se calcula siempre como suma de movimientos, nunca un
campo editable, `FIN-01`) sigue mostrando el cobro como si el dinero se hubiera recibido, aunque
el pago ya diga `reversed`. Viola directamente la regla de `AGENTS.md`: "si el dinero tiene que
cerrar, hay una prueba que lo verifica en cada corrida" — y antes de esta historia no la había.

## Decisión de diseño

**Mismo patrón que `refundPayment` (`COB-06`, `HU-060`)**: un asiento contrario, con las mismas
cuentas que el cobro original (cliente y caja/banco del medio), débito y crédito invertidos.
`refundPayment` ya hace exactamente esto para un reembolso parcial o total; `reversePayment` es
el caso de anular el cobro completo.

**Si el cobro tenía costo financiero (`FIN-07`, `HU-104`), también se reversa.** No es un
agregado fuera de alcance: sin esto, anular un cobro con costo deja un asiento de costo
"colgado" — la cuenta de banco/caja quedaría con un saldo que no cierra, exactamente el tipo de
inconsistencia que esta misma historia viene a corregir. Se busca el asiento `kind: 'fee'` ligado
al mismo pago (`source_id`) y, si existe, se asienta su propio contrario.

**No se reutiliza `refundPayment` por dentro.** Comparten la forma del asiento pero no el mismo
significado: un reembolso es "devolver dinero ya cobrado", una reversa es "este cobro nunca
debió quedar en pie" — y `reversePayment` además borra las imputaciones
(`finance.payment_allocation`) y cambia el estado del pago, cosas que `refundPayment` no toca.
Mantenerlas separadas, cada una con su asiento propio pero el mismo criterio, es más claro que
una compartiendo código con ramas para el caso de la otra.

## Gherkin

```gherkin
Escenario: anular un cobro asienta su contrario y el saldo vuelve a cero
  Dado un cliente con un cobro registrado
  Cuando se anula ese cobro con un motivo
  Entonces se asienta un movimiento contrario y el saldo del cliente vuelve al que tenía antes
   del cobro

Escenario: el movimiento original sigue visible e inalterado
  Cuando se consulta el detalle de cuenta después de anular
  Entonces el asiento original del cobro sigue ahí, sin editarse — lo que cambió es que se
   le sumó un contrario

Escenario: anular un cobro con costo financiero también reversa su costo
  Dado un cobro con un medio que tiene costo financiero configurado
  Cuando se anula ese cobro
  Entonces también se asienta el contrario del costo financiero

Escenario: anular dos veces no duplica el asiento
  Cuando se anula un cobro ya anulado
  Entonces no se asienta nada de nuevo
```

## Qué se construye

- **`packages/modules/finance/src/application/collections.ts`**: `reversePayment` ahora asienta
  un movimiento contrario (débito cliente, crédito caja/banco del medio, por el importe
  completo), y si el pago tenía un asiento de costo financiero propio, también asienta su
  contrario. Bloqueo de fila (`FOR UPDATE`) para que dos anulaciones simultáneas no dupliquen el
  asiento.

## Supuestos

- La reversa es siempre del importe completo del pago original — no hay reversa parcial (eso ya
  existe, es `refundPayment`/`COB-06`).

## Cómo verificar

```bash
pnpm --filter api test -- --run finance.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Anular un cobro asienta su contrario; el saldo del cliente vuelve al que tenía antes del
      cobro.
- [x] El asiento original sigue visible e inalterado.
- [x] Si el cobro tenía costo financiero, también se reversa.
- [x] Anular dos veces el mismo cobro no duplica ningún asiento.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida, incluido el invariante de que
      el libro nunca queda desbalanceado.

## Fuera de alcance

- Reversa parcial: ya existe como `refundPayment`.
