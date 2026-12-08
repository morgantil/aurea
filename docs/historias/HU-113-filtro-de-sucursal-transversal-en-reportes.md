# HU-113 · Filtro de sucursal transversal en los reportes restantes (REP-02)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | REP   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`REP-02` exige que los reportes se puedan filtrar por sucursal — un negocio con varias
sucursales necesita poder mirar cada una por separado, no solo el total combinado. La auditoría
del 2026-12-06 (recogida en `HU-100` y en `pendientes.md`) encontró que solo 3 de los reportes ya
construidos aceptaban `branchId`; con `HU-100`/`HU-104`/`HU-112` ya son 4 de 13 (`cashControl`,
`agendaDetail`, `professionalProduction`, `noShowReport`). Quedan 9 sin el filtro:
`revenueSummary`, `appointmentsSummary`, `topServices`, `retention`, `dashboard`,
`paymentsByMethod`, `firstVisits`, `profitability` y `profitabilityByPaymentMethod`.

Las dos historias que encontraron este hallazgo (`HU-100` y `HU-104`) lo dejaron deliberadamente
afuera de su propio alcance, anotado para una historia aparte — esta es esa historia.

## Por qué es mecánico, no una decisión de producto

Las cuatro tablas que alimentan estos nueve reportes ya tienen `branch_id NOT NULL`:
`sales.sale` (0010-sales.sql), `scheduling.appointment` (ya usado por `agendaDetail` y el resto),
`finance.payment` (0011-finance.sql, ya usado por `cashControl`). No hace falta ninguna migración
ni inventar ningún modelo: es repetir, en cada consulta, exactamente el patrón que ya existe
cuatro veces — `AND ($N::uuid IS NULL OR <tabla>.branch_id = $N::uuid)` con el parámetro opcional
al final del arreglo.

## Qué se construye

- **`packages/modules/reports/src/application/reports.ts`**: cada una de las nueve funciones
  gana un parámetro opcional `branchId?: string`, con el mismo filtro condicional ya usado en
  `cashControl`/`agendaDetail`/`professionalProduction`/`noShowReport`:
  - `revenueSummary`: filtra `sales.sale.branch_id` (ventas) y `finance.payment.branch_id`
    (cobros) por separado, cada consulta contra su propia tabla.
  - `appointmentsSummary`, `profitability`: filtran `scheduling.appointment.branch_id`.
  - `topServices`: filtra por `sales.sale.branch_id` (la tabla que ya se joinea).
  - `retention`: filtra `scheduling.appointment.branch_id` en las dos CTE (`previos` y
    `actuales`) — "retención en esta sucursal" significa que la atención anterior **y** la
    actual contaron ahí, no que el cliente haya vuelto a cualquier sucursal.
  - `firstVisits`: filtra la CTE `primeras` por `branch_id`. Esto redefine "primera visita" como
    "primera visita en esa sucursal" cuando se filtra — coherente con filtrar un reporte por
    sucursal (mostrar solo lo que pasó ahí), no con "la primera vez en la vida del paciente,
    pero solo si pasó que fue en esa sucursal".
  - `paymentsByMethod`, `profitabilityByPaymentMethod`: filtran `finance.payment.branch_id`.
  - `dashboard`: recibe `branchId?` y lo reenvía a las cuatro llamadas internas
    (`revenueSummary` ×2, `appointmentsSummary`, `topServices`, `retention`).
- **`packages/modules/reports/src/interface/routes.ts`**: las nueve rutas correspondientes
  (`/dashboard`, `/revenue`, `/appointments`, `/top-services`, `/retention`, `/payments`,
  `/first-visits`, `/profitability`, `/payment-method-profitability`) leen `branchId` de la
  query string, mismo patrón que `cash-control`/`agenda-detail`/`professional-production`.
- Sin cambios de esquema, de permisos (`reports.read` sigue siendo el único) ni de eventos.

## Gherkin

```gherkin
Escenario: cada reporte restante se puede filtrar por sucursal
  Dado datos cargados en una sucursal conocida
  Cuando se pide el reporte filtrado por una sucursal distinta, sin datos
  Entonces el reporte devuelve vacío o cero, no el total combinado

Escenario: sin filtro, el reporte sigue mostrando el total de todas las sucursales
  Cuando se pide el reporte sin indicar `branchId`
  Entonces el resultado es igual al de antes de esta historia
```

## Supuestos

- "Retención en una sucursal" exige que la visita anterior **y** la actual hayan sido en esa
  sucursal — un cliente que se atendió en la sucursal A y volvió en la B no cuenta como retenido
  de ninguna de las dos si se filtra por una sola. Es la lectura más simple y consistente con
  cómo ya se comporta `agendaDetail`/`professionalProduction` (un hecho cuenta para la sucursal
  donde ocurrió, no para todas las que el cliente visitó alguna vez).
- "Primera visita en la sucursal X" (cuando se filtra `firstVisits` por sucursal) puede no
  coincidir con la primera visita real del paciente si esa primera visita real fue en otra
  sucursal. No hay una definición distinta en el análisis funcional para este caso, y es la
  misma convención que el resto de los reportes ya filtrados.

## Cómo verificar

```bash
pnpm --filter api test -- --run reports.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Los nueve reportes listados aceptan `branchId` opcional y filtran correctamente.
- [x] Sin `branchId`, el comportamiento y los números no cambian respecto a antes de esta
      historia (pruebas existentes del archivo siguen en verde sin modificarlas).
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (3 fronteras de módulos,
      pruebas de reloj ocasionalmente flaky).

## Fuera de alcance

- `REP-06` (ventas sin asesor/origen): falta un campo que no existe en `sales.sale`, es un alta
  de dato, no un filtro — historia aparte.
- `REP-08` (rentabilidad sin agrupar por servicio ni por sucursal): pide reagrupar la salida de
  `profitability`, no solo filtrarla — distinto alcance, historia aparte. (Esta historia sí le
  agrega el filtro por sucursal a `profitability`, que es la parte que comparte con `REP-02`.)
- `REP-10` (clientes sin cohortes/riesgo/ranking): necesita diseño propio, no es parte de este
  hallazgo transversal.
