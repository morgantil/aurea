# HU-133 · Reportes de inventario (REP-11)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | REP       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`REP-11` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:1226`): "Consumo por período y sucursal,
valorizado actual y movimientos por insumo." → Aceptación: "el valorizado coincide con la suma de
movimientos valuados."

**Relevamiento de SIAP real** (misma instancia, 2026-12-26, `Informes → Insumos`): cuatro reportes
("Insumos Comprados", "Insumos Detallados _NEW_", "Insumos Entregados", "Insumos Retirados") son
en realidad la misma tabla de datos por lote (columnas: ID, Insumo, Proveedor, Precio, Factura,
Vencimiento, Comprado, Usuario Compra, Entregado, Usuario Entrega, Sucursal, Retirado, Usuario
Retiro, Motivo), filtrada de formas distintas según el nombre. "Entregado"/"Usuario Entrega" es la
fecha en que un depósito central entrega el insumo a una sucursal — no aplica a AUREA, que no
modela depósito central (ver `pendientes.md` de `HU-132`: los lotes se reciben directo en la
sucursal). El quinto reporte, "Valorizado de Stock", ya se releva y se construyó en `HU-132`
(`stockValuation`).

**Estado previo en AUREA**: el módulo `reports` ya lee `inventory.movement`/`inventory.product`
directamente por SQL (`profitabilityByService`, para el costo de insumos de una sesión) — mismo
patrón que corresponde usar acá, no hace falta cruzar módulos por TypeScript. No existe ningún
reporte agregado de consumo de insumos por período, ni un listado de movimientos exportable con
filtro de período (el listado de movimientos que ya existe, `GET
/v1/inventory/products/:id/movements`, es por producto+sucursal sin período ni exportación CSV).

## Decisión de diseño

**Valorizado actual: no se construye nada nuevo.** Ya está resuelto por `HU-132`
(`GET /v1/inventory/stock/branch/:branchId/valuation`). Este requisito de `REP-11` ya estaba
satisfecho antes de empezar esta historia.

**Consumo por período y sucursal: nuevo reporte agregado**, mismo patrón que `topServices` o
`paymentsByMethod` — suma de movimientos `kind = 'out'` agrupados por insumo (y opcionalmente
sucursal) dentro de un período, valuados al costo vigente del producto (`cost_minor`), igual
criterio que ya usa `profitabilityByService` para el costo de insumos de una sesión. No se valúa
al costo específico del lote (que si existe, por `HU-132`): usar dos criterios de costeo distintos
en el mismo módulo de reportes sería inconsistente con lo ya construido, y migrar todo el módulo a
costeo por lote es un cambio más grande, fuera de esta historia.

**Movimientos por insumo: nuevo listado exportable**, con filtro de período (obligatorio, como el
resto de los reportes), sucursal y producto opcionales — mismo patrón de exportación a CSV
(`REP-03`) que ya tienen `professional-production` y `payment-method-profitability`.

**Permiso**: se reutiliza `reports.read` (ya cubre dinero, agenda y ventas del negocio; el consumo
de insumos es del mismo tipo de dato sensible, no amerita un permiso nuevo).

## Supuestos

- "Entregado" (entrega desde depósito central a sucursal) no se releva ni se construye: AUREA no
  modela depósito central, ya documentado como fuera de alcance en `HU-132`.
- El costo usado para valuar el consumo es el costo vigente del producto al momento de la
  consulta (`inventory.product.cost_minor`), no el costo histórico ni el del lote específico
  consumido — mismo supuesto que ya rige en `profitability`/`profitabilityByService` para no
  introducir un tercer criterio de costeo en el módulo de reportes.
- "Movimientos por insumo" incluye todos los tipos (`in`, `out`, `adjust`, `transfer_in`,
  `transfer_out`), no solo consumo, para que sirva como auditoría completa del insumo — el
  requisito funcional dice "movimientos", no "consumos".

## Gherkin

```gherkin
Escenario: consumo de insumos de un período y sucursal
  Dado movimientos de salida de insumos en una sucursal durante un mes
  Cuando se consulta el consumo de insumos de ese mes y esa sucursal
  Entonces cada insumo aparece con la cantidad consumida y su valor al costo vigente

Escenario: movimientos de un insumo en un período
  Dado un insumo con movimientos de ingreso, egreso y ajuste en un período
  Cuando se consulta el listado de movimientos de ese período
  Entonces aparecen los tres movimientos con su tipo, cantidad, motivo y sucursal

Escenario: exportación a CSV
  Cuando se pide el reporte de consumo o de movimientos con `format=csv`
  Entonces la respuesta es un archivo CSV y queda el registro de acceso (REP-03)
```

## Qué se construye

- **`packages/modules/reports/src/application/reports.ts`**: `inventoryConsumption(context,
  period, branchId?)` (consumo agrupado por insumo, con cantidad y valor) e
  `inventoryMovements(context, period, branchId?, productId?)` (listado de movimientos).
- **Rutas nuevas**: `GET /v1/reports/inventory-consumption` y `GET /v1/reports/inventory-movements`
  (permiso `reports.read`, ambas con `?format=csv`).
- **`apps/web/src/api-reportes.ts`**: `consumoDeInsumos()`, `movimientosDeInsumos()`.
- **`apps/web/src/paginas/Reportes.tsx`**: dos secciones nuevas ("Consumo de insumos" y
  "Movimientos de insumos") en el reporte mensual existente.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/reports.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] El consumo de insumos de un período y sucursal suma la cantidad y el valor (al costo
      vigente) de cada insumo con movimientos de salida.
- [x] El listado de movimientos de un período incluye todos los movimientos (ingreso, egreso,
      ajuste, transferencia) con su insumo, sucursal, motivo y fecha.
- [x] Ambos reportes exportan a CSV y dejan registro de acceso.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Entrega desde depósito central a sucursal (AUREA no modela depósito central).
- Valorizado actual: ya resuelto por `HU-132`, no se toca.
- Costeo por lote del consumo (usar el costo del lote específico en vez del costo vigente del
  producto): cambiaría el criterio de costeo de todo el módulo de reportes, fuera de alcance.
