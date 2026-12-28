# HU-149 · Moneda del negocio en la capa de aplicación, no un literal

| Campo         | Valor                                   |
| ------------- | --------------------------------------- |
| **Módulo**    | finance / payments / platform / billing |
| **Prioridad** | Must                                    |
| **Estado**    | terminada                               |

## Propósito

`AGENTS.md`: "Nada de hardcodear configuración de negocio. País, moneda, condición impositiva y
cualquier valor que dependa de qué negocio o qué país es: se lee de la configuración del negocio
(`app.setting` u otro mecanismo explícito), nunca un literal en el código. Vale incluso cuando hoy
solo exista una opción válida — el valor cambia, el lugar de donde se lee no."

`HU-127` ya había corregido esto, pero solo en la capa de **interfaz**: `monedaDelTenant(request.headers)`
resuelve la moneda contra `app.setting("finance.currency")` en un `preHandler` de
`apps/api/src/server.ts` y la propaga por el header `x-tenant-currency`. Una auditoría de calidad
encontró que esa moneda resuelta, en varios endpoints, se usaba solo para `parse()` el importe (que
necesita saber cuántos decimales tiene la moneda) y después se **descartaba**: la capa de
aplicación, más abajo, volvía a decidir sola con un literal `"ARS"` — vía `?? "ARS"` o, en un caso,
directamente sin ni siquiera mirar el parámetro. El resultado práctico: con una moneda distinta de
ARS configurada, un cargo (`chargeForSale`) podía quedar en la cuenta
`patient:<id>:USD` y un cobro posterior del mismo cliente (`registerPayment`, antes de esta
historia) en `patient:<id>:ARS` — dos cuentas corrientes para el mismo cliente, cada una con un
saldo que nunca cierra con el otro.

## Decisión de diseño

**Ningún default a `"ARS"` en dominio/aplicación. El default documentado vive en un solo lugar:
`monedaDelTenant` (`@aurea/kernel`).** Se sacaron los parámetros opcionales/con default de
`patientAccountCode`, `branchCashCode`, `ensureAccount`, `postJournal`, `chargeForSale`,
`chargePenalty` y `registerPayment` (ahora `currency` es obligatoria) — así el compilador obliga a
revisar cada llamador en vez de confiar en que alguien se acuerde de pasarla.

**Reembolsos y anulaciones usan la moneda del movimiento original, no la del header actual.**
`refundPayment` y `reversePayment` ahora leen `currency` de la fila de `finance.payment` en vez de
recibirla o inventarla — si el negocio cambiara de moneda entre el cobro y su reembolso (hoy
imposible, `org` solo permite ARS), el reembolso igual tiene que cerrar contra la cuenta en la que
se registró el cobro.

**Dos llamadores sin `request.headers`: webhook de Mercado Pago y portal del paciente.** Ninguno de
los dos tiene la cabecera `x-tenant-currency` (el webhook lo llama el proveedor; el portal se
autentica con un token propio, no con `x-tenant-id`/`x-user-id`, así que el `preHandler` de HU-127
nunca corre ahí). Se agregó `resolveSettingsAnonimo` en `@aurea/module-org`: mismo mecanismo que
`resolveSettings` (una lectura de `app.setting`), pero sin exigir un usuario autenticado — no hay a
quién auditarle una lectura. `packages/modules/payments/src/application/payment.ts` y
`apps/worker/src/handlers.ts` (penalidad de cancelación fuera de plazo, mismo problema) lo usan
para resolver la moneda sin pasar por HTTP.

**La suscripción de AUREA a un negocio usa la moneda del plan, no un input que nadie llenaba.**
`billing.subscribe` tenía un `input.currency?` que ninguna ruta llenaba nunca — se sacó y ahora la
moneda sale de `platform.plan.currency` (que de todos modos determina el `priceMinor`). Mismo
criterio en `platform.crearPlan`: pasó de opcional-con-default a obligatoria, tanto en la función
como en el body del POST y en el formulario del panel de super admin (que antes no la pedía).

**`platform.resumenNegocio` no inventa una moneda cuando no hay ninguna que informar.** Si ningún
centro activo tiene un plan asignado, `max(p.currency)` da `NULL` — se devuelve `moneda: null`, no
`"ARS"`: ambos son honestos con que no hay dato, uno lo dice y el otro lo disimula.

## Supuestos

- `plans.plan` no tiene columna de moneda propia — nunca la necesitó, porque lo único que mueve son
  unidades de servicio, no importes, hasta que un consumo sin saldo dispara `chargePenalty`
  (`PLN-07`-adyacente). Se agregó `currency` opcional a `PlansContext`, resuelta en la interfaz
  igual que el resto de los módulos; sin ella (un test que arma el contexto a mano), se asume
  `"ARS"` — mismo criterio documentado en `monedaDelTenant`, no uno nuevo. Agregar una columna de
  moneda a `plans.plan` para hacerla obligatoria de punta a punta queda fuera de esta historia: es
  un cambio de esquema que ninguna otra parte de `PLN` necesita hoy.
- `finance.cash_session.currency` sigue sin setearse explícitamente en `openCashSession` (tiene
  default `'ARS'` en la base, migración ya aplicada). No se tocó: es la misma clase de bug, pero
  `openCashSession` no construye códigos de cuenta con la moneda (a diferencia de
  `patientAccountCode`/`branchCashCode`), así que no parte ninguna cuenta en dos — es un campo
  informativo en `cashSummary`. Queda anotado en `pendientes.md` para no perderlo de vista.
- Las migraciones con `DEFAULT 'ARS'` en `finance.account`, `finance.journal_entry`,
  `finance.payment`, `finance.cash_session`, `finance.receipt`, `platform.plan`,
  `billing.subscription` no se tocaron (regla de `AGENTS.md`: nunca se edita una migración ya
  aplicada). La corrección es que la capa de aplicación **nunca** confía en ese default: siempre
  escribe la moneda explícita que resolvió.

## Gherkin

```gherkin
Escenario: un cargo y un cobro del mismo cliente, en la moneda del negocio, caen en la misma cuenta
  Dado un negocio configurado en USD
  Cuando se carga una venta y después se registra un cobro del mismo cliente
  Entonces ambos movimientos afectan la misma cuenta corriente en USD
  Y nunca se crea una cuenta en ARS para ese cliente

Escenario: el reembolso de un cobro cierra en la moneda con la que se registró
  Dado un cobro ya registrado en USD
  Cuando se lo reembolsa, aunque la cabecera de moneda actual diga otra cosa
  Entonces el asiento del reembolso usa la cuenta en USD del cobro original
```

## Qué se construyó

- `packages/modules/finance/src/domain/ledger.ts`: `patientAccountCode`/`branchCashCode` sin
  default — `currency` obligatoria.
- `packages/modules/finance/src/application/ledger.ts`: `ensureAccount`, `postJournal`,
  `chargeForSale`, `chargePenalty` con `currency` obligatoria (sin `?? "ARS"`); `registerPayment`
  recibe `currency` y la usa para la cuenta del cliente, la contrapartida, el pago
  (`finance.payment.currency`, antes ni se insertaba) y los dos asientos (cobro y costo
  financiero); `refundPayment` lee la moneda de `finance.payment` en vez de asumirla.
- `packages/modules/finance/src/application/collections.ts`: `reversePayment` lee la moneda del
  pago original para la cuenta del cliente, la contrapartida y los dos asientos (reversa y reversa
  del costo).
- `packages/modules/finance/src/interface/routes.ts`: `/v1/finance/charges` y
  `/v1/finance/payments` pasan `currency: monedaDelTenant(request.headers)`.
- `packages/modules/staff/src/application/commission.ts`: `branchCashCode` recibe la moneda de la
  liquidación (antes la ignoraba).
- `packages/modules/org/src/application/org.ts` y `packages/modules/org/index.ts`: nueva
  `resolveSettingsAnonimo(tenantId, keys, branchId?)` — mismo query que `resolveSettings`, sin
  exigir `userId`.
- `packages/modules/payments/src/application/payment.ts` (nueva dependencia a
  `@aurea/module-org`): `monedaDelNegocio(tenantId)` reemplaza los literales `"ARS"` en
  `createBalancePayment`, `createDepositPayment` y el cobro que registra
  `handleMercadoPagoWebhook`.
- `apps/worker/src/handlers.ts` (nueva dependencia a `@aurea/module-org`): `applyCancellationPenalty`
  resuelve la moneda igual que el webhook de pagos, antes no pasaba ninguna a `chargePenalty`.
- `packages/modules/plans/src/application/plan.ts` y
  `packages/modules/plans/src/interface/plan-routes.ts`: `PlansContext.currency`, resuelta en
  `contexto()` con `monedaDelTenant`, usada por el cargo de penalidad de `consumeSession`.
- `packages/modules/billing/src/application/subscription.ts`: `subscribe` saca `currency` de
  `platform.plan` en vez de un input sin llenar.
- `packages/modules/platform/src/application/plans.ts` y
  `packages/modules/platform/src/interface/routes.ts`: `crearPlan`/`POST /v1/platform/plans` exigen
  `currency`.
- `packages/modules/platform/src/application/invoices.ts`: saca el `?? "ARS"` muerto (la fila sin
  plan ya se descarta antes).
- `packages/modules/platform/src/application/summary.ts`: `moneda` pasa a `string | null`; `null`
  cuando no hay ningún plan activo que informar.
- `apps/web/src/admin/Admin.tsx`, `apps/web/src/admin/api-admin.ts`: el formulario de alta de plan
  de plataforma pide la moneda (antes no existía el campo).
- Tests: `apps/api/src/finance.test.ts` (nuevo describe "moneda del negocio en la capa de
  aplicación, no un literal (HU-149)"), ajustes de fixtures en `apps/api/src/platform.test.ts` para
  el nuevo campo obligatorio.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/finance.test.ts apps/api/src/platform.test.ts apps/api/src/payments.test.ts apps/api/src/billing.test.ts
pnpm --filter @aurea/module-finance --filter @aurea/module-payments --filter @aurea/module-billing --filter @aurea/module-platform --filter @aurea/module-plans --filter @aurea/module-staff --filter @aurea/worker test
pnpm verify
```

## Criterios de aceptación

- [x] Un cargo (`chargeForSale`) y un cobro (`registerPayment`) del mismo cliente, con el negocio
      configurado en una moneda distinta de ARS, afectan la misma cuenta corriente — nunca se crea
      una cuenta `"...ARS"` en paralelo.
- [x] `finance.payment.currency` queda seteado con la moneda real del cobro, no con el default de
      la columna.
- [x] El reembolso de un cobro usa la moneda con la que se registró ese cobro, no la del header en
      el momento del reembolso.
- [x] Ningún archivo de la capa de dominio/aplicación de `finance`, `payments`, `billing`,
      `platform` tiene un literal `"ARS"` como fallback silencioso (`grep -rn '?? "ARS"'` da cero
      resultados fuera de `monedaDelTenant`/`PlansContext`, ambos documentados).
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- `finance.cash_session.currency` sin setear explícitamente en `openCashSession` — documentado en
  Supuestos y en `pendientes.md`.
- Agregar una columna de moneda a `plans.plan` para que `PlansContext.currency` deje de tener un
  default — cambio de esquema que ninguna otra historia de `PLN` pide hoy.
- Habilitar una segunda moneda real en `org.assertSettingValue` (`VALORES_SOPORTADOS`): esta
  historia corrige el mecanismo para cuando eso pase, no agrega la moneda nueva — sigue siendo
  deliberadamente solo ARS, como documenta `HU-127`.
