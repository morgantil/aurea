# HU-131 · Anular cobro (nota de crédito) y reapertura de caja en pantalla

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | FIN       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

Cuarto ítem del backlog priorizado (`docs/backlog-siap/pendientes-priorizados.md`), ítem `FIN`.
El backlog original agrupaba cuatro cosas bajo un mismo título ("notas de crédito, cierre de
período, conciliación de medios de pago, transferencias entre cajas") sin haberlas relevado en
vivo. Esta historia hace esa verificación y construye lo que resultó confirmado y faltante.

**Relevamiento de SIAP real** (misma instancia y credenciales que `HU-128`/`HU-129`/`HU-130`,
nunca en el repo):

- **"Notas de crédito" no es una pantalla propia**: es el reporte `Informes → Notas de Crédito`
  (uno de los cuatro "Pilares" que SIAP marca para revisar a diario). Lista líneas con importe
  negativo contra una venta/tratamiento puntual (columnas `CCID`, `Cliente`, `Tratamiento`,
  `Importe` en negativo). No hay botón "crear nota de crédito": se genera como efecto de anular o
  reembolsar un cobro ya cargado.
- **"Cierre de período" es "Cerrar caja"**: `Sucursal → Caja → Balance actual → Cerrar caja`,
  con el texto exacto: _"El cierre de la caja realiza un corte en la misma dejando como disponible
  los importes actuales según el balance... Una vez cerrada, no se podrán cargar pagos anteriores
  a la fecha de cierre."_ El propio listado de movimientos de caja tiene un botón **"Reabrir
  periodo anterior"**.
- **No se encontró evidencia de "conciliación de medios de pago" ni "transferencias entre
  cajas"** como pantalla, reporte u opción de menú en todo lo relevado (`Administración → Caja`,
  `Sucursal → Caja`, `Informes → Caja`). Quedan fuera de esta historia y siguen pendientes en el
  backlog hasta confirmar si existen y dónde — no se inventa nada sin volver a verificar (regla 2
  de `AGENTS.md`).

**Lo que ya existe en AUREA, sin pantalla** (deuda ya documentada, no descubierta ahora):

- `reversePayment` (`packages/modules/finance/src/application/collections.ts`, corregido en
  `HU-107`): anula un cobro completo, revierte su costo financiero si lo tenía, exige motivo. Ruta
  `POST /v1/collections/payments/:id/reverse` (`finance.payment.reverse`, sensible) ya existe y
  está probada. Cero botón en ninguna pantalla.
- `refundPayment` (`packages/modules/finance/src/application/ledger.ts`, `HU-060`): reembolso
  parcial o total de un cobro, exige motivo. **No tiene ninguna ruta HTTP** — ni siquiera está
  cableado, a diferencia de `reversePayment`. La propia historia `HU-060` dice textualmente: _"Sin
  pantalla propia... Un botón de 'reembolsar' en alguna pantalla de cobros queda para cuando se
  construya."_
- `reopenCashSession` (`ledger.ts`): reabre una caja cerrada, exige motivo. Ruta
  `POST /v1/finance/cash/:id/reopen` (`finance.cash.reopen`, sensible) ya existe y está probada.
  `closeCashSession` sí tiene pantalla (`Caja.tsx`); `reopenCashSession` no.

Esto es exactamente el equivalente funcional de "notas de crédito" (`reversePayment`/
`refundPayment`, ambos dejan un asiento contrario visible en el estado de cuenta del paciente) y
de "cierre de período" (`closeCashSession`/`reopenCashSession`, ya construidos, falta el botón de
reapertura).

## Decisión de diseño

**No se agrega el reembolso online (`payments.refund.write` → `refundBalancePayment`) a esta
historia.** Existe otra ruta ya construida y sin pantalla (`POST /v1/payments/:id/refund`,
`HU-093`/módulo `payments`), pero opera sobre `payments.payment_intent`, no sobre
`finance.payment`, y vincularla correctamente a una fila del estado de cuenta del paciente
requiere investigar la relación entre ambas entidades — se posterga explícitamente para no
construir una vinculación a medias (`pendientes.md`).

**El botón de "Anular cobro" aparece en el estado de cuenta del paciente (`Cobros.tsx`), no en una
pantalla de caja aparte.** SIAP muestra la nota de crédito en un reporte separado, pero el lugar
natural para anular un cobro en AUREA es donde ya se ve el historial de movimientos del paciente
(`accountStatement`, ya usado en `Cobros.tsx` como "Últimos movimientos"). Evita crear una pantalla
nueva para una acción que ya tiene su lugar.

**`accountStatement` necesita exponer `sourceType`/`sourceId` por movimiento.** Hoy la consulta
solo trae `kind`, `debitMinor`, `creditMinor`, `occurred_at`, `memo`, `entry_id` — no el
`paymentId` original. Sin eso, la pantalla no sabe qué ruta llamar para anular. Se agregan ambas
columnas a la consulta existente (ya están en `finance.journal_entry`, no hace falta migración).

**Reabrir caja necesita saber cuál es la última caja cerrada de la sucursal.** Hoy
`GET /v1/finance/cash/branch/:branchId` solo devuelve la caja **abierta**; si no hay ninguna, la
pantalla no tiene forma de ofrecer "Reabrir caja". Se agrega una ruta de solo lectura nueva,
`GET /v1/finance/cash/branch/:branchId/last-closed`, análoga a la que ya existe para la abierta.

## Supuestos

- Solo se construye el botón para `reversePayment` (anulación completa) y `refundPayment`
  (reembolso parcial/total vía ledger, cableando por primera vez su ruta HTTP). El reembolso
  online (`payments.refund.write`) queda pendiente, ver "Decisión de diseño".
- "Conciliación de medios de pago" y "transferencias entre cajas" no se construyen: no hay
  evidencia de que existan en SIAP (ver "Propósito"). Quedan en el backlog como pendientes de
  verificar, no como requisito confirmado.
- Reabrir caja solo ofrece la última caja cerrada de la sucursal (la única relevante en la
  práctica: SIAP tampoco permite elegir entre varias cajas cerradas viejas desde este botón, el
  texto dice "periodo **anterior**", singular).

## Gherkin

```gherkin
Escenario: anular un cobro completo desde el estado de cuenta
  Dado un paciente con un cobro registrado
  Cuando se anula ese cobro con un motivo
  Entonces el estado de cuenta vuelve a mostrar la deuda original y el movimiento anulado no se
    puede volver a anular

Escenario: reembolsar parcialmente un cobro
  Dado un paciente con un cobro registrado
  Cuando se reembolsa una parte del cobro con un motivo
  Entonces el estado de cuenta refleja el reembolso sin anular el cobro original

Escenario: anular o reembolsar sin motivo se rechaza
  Cuando se intenta anular o reembolsar un cobro sin indicar motivo
  Entonces se rechaza sin modificar nada

Escenario: reabrir la última caja cerrada de una sucursal
  Dado una caja cerrada de una sucursal
  Cuando se la reabre con un motivo
  Entonces vuelve a quedar abierta y disponible para cobrar en efectivo

Escenario: sin caja cerrada, no se ofrece reabrir
  Dado una sucursal sin ninguna caja cerrada
  Cuando se consulta la última caja cerrada
  Entonces no hay ninguna para reabrir
```

## Qué se construye

- **`packages/modules/finance/src/application/ledger.ts`**: `accountStatement` agrega
  `source_type`/`source_id` a la consulta y los devuelve como `sourceType`/`sourceId` en cada
  movimiento; nueva función `lastClosedCashSession(context, branchId)` (solo lectura).
- **Rutas nuevas**: `POST /v1/finance/payments/:id/refund` (permiso nuevo
  `finance.payment.refund`, sensible, alcance sucursal — cablea `refundPayment`, que ya existía
  sin ruta); `GET /v1/finance/cash/branch/:branchId/last-closed` (mismo permiso que la caja
  abierta, `finance.cash.read`).
- **`apps/web/src/api-cobros.ts`**: `anularCobro` (→ `reverse`), `reembolsarCobro` (→ `refund`); el
  estado de cuenta (`cuentaCorriente`) ahora expone `source_type`/`source_id`/`payment_status` por
  movimiento. **`apps/web/src/api.ts`**: `ultimaCajaCerrada` + `reabrirCaja` (→ `reopen`).
- **`apps/web/src/paginas/Cobros.tsx`**: en "Últimos movimientos", los que son un cobro
  (`kind === "payment"`) muestran "Anular" y "Reembolsar" con motivo obligatorio.
- **`apps/web/src/paginas/Caja.tsx`**: si no hay caja abierta pero sí una cerrada reciente,
  ofrece "Reabrir caja" con motivo obligatorio, antes de la opción de abrir una nueva.
- **Permiso nuevo**: `finance.payment.refund` (`iam.ts`), agregado a los mismos roles que ya
  tienen `finance.payment.reverse`.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/finance.test.ts apps/api/src/collections.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] Anular un cobro completo desde el estado de cuenta deja el movimiento marcado como anulado
      y no se puede volver a anular.
- [x] Reembolsar parcialmente un cobro no anula el cobro original y queda reflejado en el estado
      de cuenta.
- [x] Anular o reembolsar sin motivo se rechaza sin tocar nada.
- [x] Reabrir la última caja cerrada de una sucursal la vuelve a dejar abierta; sin ninguna caja
      cerrada, no se ofrece el botón.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Reembolso online (`payments.refund.write`/`refundBalancePayment`): requiere investigar la
  relación entre `payments.payment_intent` y `finance.payment` antes de construir su pantalla.
- "Conciliación de medios de pago" y "transferencias entre cajas": sin confirmar en SIAP, no se
  inventan.
- Elegir entre varias cajas cerradas antiguas para reabrir: solo la última.
