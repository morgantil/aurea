# HU-104 · Costo financiero por medio de pago (FIN-07) y rentabilidad por medio de pago (REP-09)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | FIN / REP |
| **Prioridad** | Must      |
| **Estado**    | lista     |

## Propósito

`FIN-07` es _Must_: "cada medio define su costo financiero y su disponibilidad por sucursal.
→ Aceptación: el costo se registra como movimiento propio y aparece en el reporte de
rentabilidad por medio de pago." Esa última frase señala directamente a `REP-09`
("rentabilidad por forma de pago"), que `HU-100` dejó explícitamente afuera por esta misma razón:
el concepto de "costo financiero" no existía en ningún lado del código. Esta historia construye
las dos piezas juntas — construir solo `FIN-07` hubiera dejado un reporte imposible de cerrar;
`REP-09` no puede construirse sin esto.

## Decisión de diseño

**La cuenta ya estaba prevista.** `finance.account.kind` acepta `'fee'` desde la migración
original de `finance` (`0011-finance.sql`) — nunca se usó. Mismo patrón que `app.holiday`
(`HU-102`) y `catalog.category` (`HU-103`): la estructura ya existía, faltaba el código.

**El costo es un asiento propio, no un descuento del cobro.** `registerPayment` ya asienta el
cobro completo (débito a caja/banco, crédito a la cuenta del cliente) — el cliente paga $100 y
eso no cambia. El costo financiero es lo que el _negocio_ paga a la pasarela/banco: un segundo
asiento, separado, que debita la cuenta `fee:<medio>` y acredita la misma cuenta de
caja/banco que ya se usó — refleja que de los $100 cobrados, el negocio neto en el banco baja por
el costo. Dos asientos por cobro, cada uno balanceado por separado, en vez de uno que mezcle dos
hechos económicos distintos (cobrar y pagar una comisión).

**Costo en puntos básicos (bps), por medio, por negocio — no por sucursal.** El análisis dice
"cada medio define su costo financiero **y** su disponibilidad por sucursal": son dos
configuraciones distintas sobre el mismo medio, no un costo que varíe por sucursal. Se modela
así: `finance.payment_method_config` (costo por medio, todo el negocio) y
`finance.payment_method_branch` (en qué sucursales está habilitado ese medio). Mismo criterio de
"ausencia = disponible en todas" que ya usan `catalog.service_branch` (`HU-103`) y
`scheduling.professional_service` (`HU-030`): sin ninguna sucursal declarada para un medio, se
puede cobrar con él en cualquiera.

**`REP-09` cruza `finance.payment` con el asiento de costo por `source_id`**, no por sumar todo lo
que haya en la cuenta `fee:<medio>` del período — así un pago anulado (que ya no cuenta como
ingreso) tampoco arrastra su costo al reporte, sin necesitar lógica aparte.

## Gherkin

```gherkin
Escenario: configurar el costo de un medio y cobrar genera el asiento del costo
  Dado el medio "card" configurado con 290 puntos básicos (2,9%)
  Cuando se registra un cobro de $100 con "card"
  Entonces se asienta el cobro completo y, además, un asiento de costo de $2,90

Escenario: un medio sin costo configurado no genera ningún asiento de costo
  Cuando se registra un cobro con un medio sin costo configurado
  Entonces no hay ningún asiento de costo, solo el del cobro

Escenario: un medio deshabilitado para una sucursal no se puede usar ahí
  Dado el medio "card" habilitado solo para la sucursal A
  Cuando se intenta cobrar con "card" en la sucursal B
  Entonces se rechaza

Escenario: la rentabilidad por medio de pago suma ingreso y costo del período
  Dado cobros con distintos medios en el período, algunos con costo configurado
  Cuando se pide el reporte de rentabilidad por medio de pago
  Entonces cada medio muestra su ingreso, su costo financiero y el margen resultante
```

## Qué se construye

- **Migración `finance/0013-costo-financiero.sql`**: `finance.payment_method_config` (medio,
  costo en bps) y `finance.payment_method_branch` (medio, sucursal habilitada).
- **`packages/modules/finance/src/domain/ledger.ts`**: `assertCostBps`, `financialCost` (bps →
  importe), `feeAccountCode`, `isPaymentMethodAvailable` (sin declaraciones, disponible en
  cualquiera).
- **`packages/modules/finance/src/application/ledger.ts`**: `setPaymentMethodCost`,
  `listPaymentMethodConfig`, `enablePaymentMethodBranch`, `disablePaymentMethodBranch`,
  `listPaymentMethodBranches`. `registerPayment` ahora: rechaza si el medio no está disponible en
  la sucursal, y después de asentar el cobro, si el medio tiene costo configurado, asienta el
  costo como un segundo asiento (`kind: "fee"`) ligado al mismo pago (`sourceId`).
- **`packages/modules/reports/src/application/reports.ts`**: `profitabilityByPaymentMethod`
  (`REP-09`) — ingreso, costo financiero y margen por medio, cruzando `finance.payment` con su
  asiento de costo por `source_id`.
- **`packages/modules/reports/src/interface/routes.ts`**: `GET
  /v1/reports/payment-method-profitability`, mismo permiso (`reports.read`) y exportación a CSV
  que el resto.
- **`packages/modules/iam`**: permisos nuevos `finance.payment_method.write` y
  `finance.payment_method.read` (ambos `tenant`, siguiendo el criterio de `finance` de exigir
  permiso hasta en las lecturas — dinero sensible, `ADR-012`).

## Supuestos

- El costo es un porcentaje fijo por medio (puntos básicos), no una tabla con tramos ni fórmulas
  por monto — el análisis no pide más que "cada medio define su costo financiero".
- No se reversa automáticamente el asiento de costo al anular un pago (`finance.payment.reverse`):
  `reversePayment` hoy tampoco reversa el asiento del cobro en sí (deuda preexistente, no de esta
  historia) — el reporte ya excluye pagos anulados al cruzar por `finance.payment.status`, así que
  el asiento de costo huérfano no se cuenta en ningún lado, aunque siga existiendo en el libro
  mayor.
- `COB-07` (conciliación con Mercado Pago) y el costo real que cobra una pasarela quedan
  independientes de esto: `FIN-07` es la configuración manual del costo que el negocio conoce,
  no una integración con la pasarela.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/finance/src/domain/ledger.test.ts
pnpm --filter api test -- --run finance.test.ts
pnpm --filter api test -- --run reports.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Configurar el costo de un medio y cobrar con él genera el asiento del cobro y, aparte, el
      asiento del costo.
- [x] Un medio sin costo configurado no genera ningún asiento de costo.
- [x] Un medio deshabilitado para una sucursal no se puede usar para cobrar ahí.
- [x] El reporte de rentabilidad por medio de pago muestra ingreso, costo y margen por medio del
      período.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Reversar el asiento de costo al anular un pago: `reversePayment` no reversa ningún asiento hoy
  (deuda preexistente), y el reporte ya lo excluye correctamente por estado del pago.
- Costo variable por monto o por sucursal: no pedido por el requisito.
