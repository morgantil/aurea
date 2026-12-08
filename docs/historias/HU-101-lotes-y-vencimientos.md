# HU-101 · Lotes y vencimientos (INV-05)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | INV   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`INV` es, junto con `REP`, el módulo peor cubierto del proyecto (🔴, auditoría del 2026-12-06):
solo 2-3 de sus 8 requisitos estaban construidos. `INV-05` es _Must_ y no existía nada —
"ingreso por lote con fecha de vencimiento y aviso previo configurable", con el criterio de
aceptación explícito de que un insumo vencido no se puede consumir sin una autorización explícita
y registrada.

## Decisión de diseño

`inventory.stock.quantity` ya es un saldo que se actualiza en la misma transacción que cada
movimiento (no un `SUM` recalculado en cada lectura). `inventory.lot.remaining_qty` sigue el mismo
criterio por consistencia con el resto del módulo, no el patrón de saldo-siempre-derivado que usa
`plans` (son módulos distintos, con historias y momentos distintos; no hay necesidad de unificar
el criterio entre ambos). `inventory.movement` gana una columna `lot_id` opcional — un movimiento
sin lote sigue existiendo igual que antes, porque no todo insumo necesita gestionarse por lote.

**Consumo acotado a un lote puntual, no FEFO automático.** El requisito pide poder vencer un lote
y bloquear su consumo sin autorización; no pide que el sistema elija solo "el lote que vence
primero" cuando se descuenta un insumo de forma genérica. Se construye `POST
/v1/inventory/lots/:id/consume`, que opera sobre un lote elegido explícitamente. El consumo
automático por tratamiento (`consumeForAppointment`, `HU-055`) sigue sin conocer lotes — asignar
ese consumo automático a un lote específico (FEFO) es una pieza aparte, con su propia decisión de
producto sobre qué pasa si el lote elegido no alcanza, y queda fuera de esta historia.

**"Aviso previo configurable" es un estado calculado, no una notificación enviada.** Cada lote
guarda `noticeDays`; `listLots` devuelve el estado (`vigente`/`por_vencer`/`vencido`) calculado
contra la fecha de hoy. Despachar un mensaje real cuando un lote entra en "por vencer" es un
enganche de `comms` (mismo patrón que `COM-03`), no pedido por este requisito y no construido —
mismo criterio que ya dejó `INV-06` (alerta de reposición) sin construir.

## Gherkin

```gherkin
Escenario: se recibe un lote con su vencimiento y queda disponible para consumir
  Cuando se ingresa un lote de un insumo con cantidad y fecha de vencimiento futura
  Entonces el stock general del insumo sube esa cantidad y el lote aparece con saldo propio

Escenario: un lote vencido no se puede consumir sin autorización
  Dado un lote cuya fecha de vencimiento ya pasó
  Cuando se intenta consumirlo sin `allowExpired`
  Entonces se rechaza con el motivo "vencido"

Escenario: con autorización explícita y motivo, el lote vencido sí se puede consumir
  Dado el mismo lote vencido
  Cuando se consume con `allowExpired: true` y un motivo
  Entonces se descuenta, el motivo queda en el movimiento (inmutable) y el stock general baja

Escenario: autorizar sin motivo no alcanza
  Cuando se intenta `allowExpired: true` sin `expiredReason`
  Entonces se rechaza — una autorización sin motivo es indistinguible de un error

Escenario: el estado del lote refleja el aviso previo configurado
  Dado un lote que vence dentro de sus propios días de aviso
  Cuando se lista
  Entonces aparece como "por_vencer", no "vigente"
```

## Qué se construye

- **Migración `0022-lotes.sql`**: tabla `inventory.lot` (código, cantidad recibida, saldo
  restante, vencimiento, días de aviso) y columna `lot_id` opcional en `inventory.movement`.
- **`packages/modules/inventory/src/domain/inventory.ts`**: `isLotExpired`, `lotStatus`,
  `assertLot`, `assertExpiredConsumptionReason`.
- **`packages/modules/inventory/src/application/inventory.ts`**: `receiveLot` (ingreso),
  `listLots` (por producto y sucursal, con estado calculado), `consumeLot` (consumo de un lote
  puntual, bloqueado si está vencido salvo `allowExpired` + `expiredReason`). `moveInTx` gana un
  `lotId` opcional para que el movimiento de siempre quede asociado al lote.
- **`packages/modules/inventory/src/interface/routes.ts`**: `POST /v1/inventory/lots`
  (`inventory.movement.write`), `GET /v1/inventory/products/:id/lots` (sin permiso, mismo
  criterio que el resto de las lecturas de este módulo), `POST /v1/inventory/lots/:id/consume`
  (`inventory.movement.write`, más `inventory.lot.consume.override` —sensible— solo cuando el
  cuerpo pide `allowExpired: true`, decidido en la ruta igual que `plans.consumption.override` de
  `HU-098`).
- **`packages/modules/iam`**: permiso nuevo `inventory.lot.consume.override` (sensible).

## Supuestos

- Un lote pertenece a una sucursal y un producto fijos desde que se recibe: no se transfiere
  entre sucursales (eso ya existe a nivel de movimiento genérico, `transfer_in`/`transfer_out`,
  sin lote).
- Un lote vence al terminar su día: todavía se puede consumir sin autorización el mismo día de su
  vencimiento, no antes de que termine.
- No se valida que la suma de `remaining_qty` de los lotes de un producto coincida con
  `inventory.stock.quantity` — son dos saldos que se actualizan juntos en la misma transacción,
  no una reconciliación aparte.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/inventory/src/domain/inventory.test.ts
pnpm --filter api test -- --run inventory.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Ingresar un lote sube el stock general del insumo y crea el lote con su propio saldo.
- [x] Un lote vencido no se puede consumir sin `allowExpired` + `expiredReason`.
- [x] Con autorización y motivo, el consumo de un lote vencido se registra (el motivo queda en el
      movimiento, inmutable) y descuenta el stock general.
- [x] `allowExpired: true` exige el permiso sensible `inventory.lot.consume.override`, además del
      permiso base de movimiento.
- [x] El estado de un lote (`vigente`/`por_vencer`/`vencido`) refleja su propio aviso configurado.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Asignar el consumo automático por tratamiento (`HU-055`) a un lote específico (FEFO): decisión
  de producto aparte sobre qué pasa si el lote elegido no alcanza.
- Despachar una notificación real cuando un lote entra en "por_vencer": enganche de `comms`, no
  pedido por este requisito.
- `INV-07` (compras y recepción con proveedor) e `INV-08` (costo promedio ponderado real): cada
  uno necesita su propia historia.
