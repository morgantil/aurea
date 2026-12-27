# HU-147 · Devoluciones y ajustes de venta (VTA-11)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | VTA       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`VTA-11` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:672-674`): "Devolución total o parcial de
una venta, con motivo y efecto en la cuenta corriente." → Aceptación: "la devolución genera
movimientos compensatorios; la venta original no se modifica."

Parcial detectado en la auditoría de `docs/cobertura-requisitos.md`: ventas y presupuestos
(conversión, descuentos, anulación, duplicar, enviar por correo) ya existían, pero no había forma
de devolver dinero de una venta ya cerrada. No requirió relevamiento de SIAP adicional: el
requisito y su criterio de aceptación ya estaban completos en el análisis funcional.

## Decisión de diseño

**La venta original nunca se toca — la devolución es un registro aparte.** Igual que la anulación
(`cancelSale`) no borra la venta, la devolución no resta de `sales.sale` ni de sus líneas: se
inserta en una tabla nueva, `sales.sale_return` (importe, motivo, quién y cuándo), y el efecto en
dinero se refleja solo en la cuenta corriente vía un asiento contable.

**El asiento es el reverso exacto del que generó la venta.** `chargeForSale` (finance) debita la
cuenta del paciente y acredita ingresos al vender; `returnSale` hace lo inverso: acredita al
paciente (baja lo que debe) y debita ingresos. Reutiliza las primitivas ya exportadas por
`finance` (`ensureAccount`, `postJournal`, `patientAccountCode`, `REVENUE_CODE`) en la misma
transacción (`tx`) que abre `sales` — una sola transacción atómica cruzando dos módulos, sin dos
pasos ni compensación manual si algo falla a mitad de camino.

**Las devoluciones parciales se acumulan contra un tope, no contra la venta línea por línea.** El
requisito no pide elegir qué líneas se devuelven, solo un importe con motivo. `returnSale` suma
todas las devoluciones previas de esa venta y rechaza si el nuevo importe supera lo que queda
disponible (`total_minor` de la venta menos lo ya devuelto) — así varias devoluciones parciales
nunca pueden devolver, en conjunto, más de lo que costó la venta.

**Una venta anulada no admite devoluciones.** Si ya se anuló (`cancelSale`), devolver no tiene
sentido: la anulación ya fue la reversa completa. Se rechaza con `CONFLICT` (409), igual código
que "superar el tope disponible" — ambos son conflictos de estado de la venta, no una precondición
de la petición.

**Permiso nuevo, solo de catálogo.** `sales.sale.return` (alcance `cartera`, `sensitive: true`)
sigue el mismo patrón que `sales.sale.cancel`: existe en el catálogo de `iam` pero no se asigna a
ningún rol por defecto — solo `admin` lo tiene hasta que el negocio decida delegarlo.

## Supuestos

- No hay permiso de lectura dedicado para listar devoluciones (`GET
  /v1/sales/sales/:id/returns`); se deja sin permiso específico, igual que otras lecturas no
  sensibles del módulo. Si en el futuro se agrega un permiso de lectura de ventas, debería
  migrar a usarlo.
- El motivo es obligatorio en todos los casos, sin distinguir devolución total de parcial —
  mismo criterio que la anulación (`cancelSale`).
- No se eligen líneas específicas a devolver, solo un importe total — el análisis funcional no
  pide ese nivel de detalle.

## Gherkin

```gherkin
Escenario: una devolución parcial no modifica la venta original
  Dado una venta cerrada con un saldo pendiente en la cuenta del paciente
  Cuando se registra una devolución parcial con motivo
  Entonces la cuenta del paciente baja exactamente ese importe
  Y la venta original mantiene su total sin cambios

Escenario: no se puede devolver más de lo disponible
  Dado una venta con devoluciones parciales acumuladas
  Cuando se intenta devolver más de lo que queda disponible
  Entonces se rechaza con un conflicto

Escenario: una venta anulada no admite devoluciones
  Dado una venta ya anulada
  Cuando se intenta registrar una devolución
  Entonces se rechaza con un conflicto
```

## Qué se construyó

- **`packages/modules/sales/migrations/0014-devoluciones.sql`**: tabla `sales.sale_return`
  (`total_minor`, `reason`, `created_by`), con RLS igual que el resto del módulo.
- **`packages/modules/sales/src/application/quote.ts`**: `returnSale` (valida motivo e importe,
  bloquea la venta con `FOR UPDATE`, rechaza venta anulada o importe que exceda lo disponible,
  inserta la devolución, postea el asiento compensatorio en `finance`, emite
  `sales.sale.returned`, deja bitácora) y `listSaleReturns`.
- **`packages/modules/sales/src/interface/routes.ts`**: `POST /v1/sales/sales/:id/returns`
  (permiso `sales.sale.return`) y `GET /v1/sales/sales/:id/returns`.
- **`packages/modules/iam/src/domain/iam.ts`**: permiso `sales.sale.return` (alcance `cartera`,
  sensible), solo de catálogo.
- **`packages/modules/sales/package.json`**: dependencia nueva de `@aurea/module-finance`
  (sin ciclo: `finance` no depende de `sales`).

## Cómo verificar

```bash
pnpm --filter @aurea/module-sales typecheck
node_modules/.bin/vitest run apps/api/src/sales.test.ts
node_modules/.bin/vitest run apps/api/src/authz.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Devolución total o parcial de una venta, con motivo obligatorio.
- [x] La devolución genera un movimiento compensatorio en la cuenta corriente del paciente.
- [x] La venta original no se modifica.
- [x] No se puede devolver más de lo que queda disponible, acumulando devoluciones parciales.
- [x] Una venta anulada no admite devoluciones.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Elegir líneas específicas a devolver (el requisito pide un importe con motivo, no un detalle
  línea por línea).
- Permiso de lectura dedicado para listados de ventas (se reutiliza `sales.quote.create` para el
  listado general desde `HU-145`; las rutas de devoluciones de esta historia no tienen ese
  problema porque no hay lectura sensible nueva fuera de lo ya cubierto).
