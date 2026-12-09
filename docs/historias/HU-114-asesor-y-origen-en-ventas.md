# HU-114 · Asesor y origen en ventas, y los reportes que faltaban de REP-06

| Campo         | Valor       |
| ------------- | ----------- |
| **Módulo**    | REP / sales |
| **Prioridad** | Must        |
| **Estado**    | lista       |

## Propósito

`REP-06 · Reportes de ventas` pide "ventas por período, sucursal, asesor, origen y estado;
presupuestos pendientes y convertidos". La auditoría del 2026-12-06 encontró tres huecos:
`sales.sale` no registra ni quién vendió (asesor) ni de dónde vino el cliente (origen), y no
existe ningún reporte que agrupe ventas por esas dimensiones ni uno que muestre presupuestos
pendientes vs. convertidos.

`ADR-018` ya decidió qué construir para los dos campos (confirmado por el dueño del producto,
2026-12-08): asesor como referencia a un usuario del negocio, origen como un catálogo cerrado de
valores, los dos opcionales. Esta historia construye esos dos campos **y** los reportes que
hacían falta para que `REP-06` deje de estar parcial.

## Qué se construye

- **`packages/modules/sales/migrations/0013-asesor-y-origen.sql`**: `sales.quote` y `sales.sale`
  ganan `advisor_id uuid` (sin FK formal a `iam.app_user`, mismo criterio que `patient_id`/
  `branch_id` ya usan en este módulo — las referencias cruzadas entre módulos no se hacen con FK,
  se validan en la aplicación) y `origin text CHECK (origin IN ('redes', 'referido', 'web',
  'local', 'otro'))`.
- **`packages/modules/sales/src/domain/quote.ts`**: `ORIGIN_VALUES`, `assertOrigin(origin?)`.
- **`packages/modules/sales/src/application/quote.ts`**:
  - `createQuote` acepta `advisorId?`/`origin?` opcionales, los valida con `assertOrigin` y los
    guarda en `sales.quote`.
  - `convertQuote` copia `advisor_id`/`origin` del presupuesto a la venta que crea — no se
    piden de nuevo al convertir, son del presupuesto que se está cerrando.
- **`packages/modules/sales/src/interface/routes.ts`**: `POST /v1/sales/quotes` acepta
  `advisorId`/`origin` en el body, mismo patrón que el resto de los campos opcionales.
- **`packages/modules/reports/src/application/reports.ts`**: dos funciones nuevas.
  - `salesReport(context, period, branchId?)`: agrupa `sales.sale` por asesor, origen y estado
    del período (filtra por `converted_at`, mismo criterio que `revenueSummary`/`topServices`),
    con cantidad e importe por grupo y el total general (para la aceptación de `REP-06`: "la
    suma de ventas coincide con la cuenta corriente del mismo período" — ya se cumple porque usa
    la misma fuente, `sales.sale`, que ya alimenta `finance`).
  - `quotesReport(context, period, branchId?)`: agrupa `sales.quote` por estado del período
    (filtra por `created_at`), con un desglose explícito de pendientes (`draft`+`sent`+
    `accepted`) vs. convertidos vs. vencidos/cancelados — resuelve la parte de "presupuestos
    pendientes y convertidos" de `REP-06`.
- **`packages/modules/reports/src/interface/routes.ts`**: `GET /v1/reports/sales` y
  `GET /v1/reports/quotes`, mismo permiso (`reports.read`), mismos parámetros
  (`from`/`to`/`month`, `branchId`), con exportación a CSV para `sales` (filas aplanadas por
  asesor/origen/estado).

## Gherkin

```gherkin
Escenario: una venta registra su asesor y su origen si se indicaron en el presupuesto
  Dado un presupuesto creado con un asesor y un origen
  Cuando se convierte en venta
  Entonces la venta tiene el mismo asesor y origen que el presupuesto

Escenario: el reporte de ventas agrupa por asesor, origen y estado
  Dadas ventas de distintos asesores y orígenes en el período
  Cuando se pide el reporte de ventas
  Entonces aparece un grupo por cada combinación, con su cantidad e importe, y el total coincide
  con la suma de todos los grupos

Escenario: el reporte de presupuestos separa pendientes de convertidos
  Dados presupuestos en distintos estados en el período
  Cuando se pide el reporte de presupuestos
  Entonces los pendientes (borrador, enviado, aceptado) se distinguen de los convertidos y de
  los vencidos/cancelados

Escenario: asesor y origen son opcionales
  Cuando se crea un presupuesto sin indicar asesor ni origen
  Entonces se crea igual, y la venta que resulte de convertirlo también queda sin esos datos
```

## Supuestos

- "Asesor" se captura al crear el presupuesto, no al convertirlo ni línea por línea — es quien
  llevó la negociación completa, no algo que varíe dentro de la misma venta.
- El catálogo de `origin` (`redes`, `referido`, `web`, `local`, `otro`) no está definido en
  ningún otro lado del proyecto (se buscó en `crm`/`engagement` antes de definirlo acá, por
  `ADR-018` — no existe un concepto parecido ya construido). Si más adelante se necesita ampliar
  el catálogo, es un cambio de la restricción `CHECK`, no un rediseño.
- No se construye ninguna pantalla nueva en `apps/web` para elegir asesor/origen al cotizar —
  fuera de alcance de esta historia, que es sobre la API y los reportes.

## Cómo verificar

```bash
pnpm --filter api test -- --run sales.test.ts reports.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `sales.quote` y `sales.sale` aceptan `advisor_id`/`origin` opcionales; un valor de `origin`
      fuera del catálogo se rechaza.
- [x] `convertQuote` copia `advisor_id`/`origin` del presupuesto a la venta.
- [x] `GET /v1/reports/sales` agrupa por asesor/origen/estado, filtra por sucursal, exporta a CSV.
- [x] `GET /v1/reports/quotes` distingue pendientes de convertidos y vencidos/cancelados.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Pantalla de selección de asesor/origen en `apps/web`.
- `REP-08` (rentabilidad sin agrupar por servicio ni sucursal): historia aparte, sin relación con
  este alta.
