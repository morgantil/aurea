# HU-159 · Listar errores individuales por negocio desde el panel (PLT-09)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`platform.error_log` (PLT-09, `ADR-020`, `HU-116`) solo tenía `recordError` (insertar) y
`countErrors` (agregado para el reporte de consumo mensual, `usage-report.ts`) — no existía forma
de ver **cuáles** fueron los errores de un negocio, solo cuántos. Sin eso, el operador sabe que un
negocio tuvo errores pero no puede diagnosticar nada sin entrar a la base a mano. Encontrado
durante auditoría del panel de administración, no es parte de los 257 requisitos de paridad SIAP
de `docs/cobertura-requisitos.md`.

## Decisión de diseño

**Cursor desde el día uno, no `LIMIT`/`OFFSET`.** `platform.error_log` crece una fila por cada
5xx de cualquier módulo de cualquier negocio — exactamente la clase de listado sin tope natural
que `RT-10`/`HU-148` corrigió para bitácora, sesiones, liquidaciones y entregas de webhook. Sería
contradictorio agregar hoy un listado nuevo de ese mismo riesgo con `OFFSET`, así que `listErrors`
sigue el patrón ya establecido por `audit.searchLog` (`HU-148`) al pie de la letra:

- Orden por `(occurred_at, id)` DESC — `id` desempata porque `occurred_at` no es único por sí
  solo (dos errores pueden ocurrir en el mismo instante).
- El cursor codifica `occurred_at::text`, no el valor `Date` ya parseado — perder precisión acá
  (igual bug real que ya se encontró y corrigió en `HU-148`) podría saltear o repetir una fila
  exactamente en el límite de dos páginas.
- `encodeCursor`/`decodeCursor` de `@aurea/kernel`, sin formato nuevo.
- Sin `total`: un `count(*)` exacto sobre esta tabla es el mismo costo que `RT-10` pide evitar
  (ya lo resuelve `countErrors` para el reporte mensual, que si es agregado por período, no
  recorre toda la tabla fila por fila para un listado interactivo).

**Misma protección que el resto de `platform`.** `GET /v1/platform/tenants/:id/errors` usa
`requireOperator`, igual que `usage-report` y `export` sobre el mismo tenant — no hay un modelo de
permisos granular para el panel de superadmin, es binario.

**El panel pagina con "Ver más", no con números de página.** El cursor no tiene una noción de
"página 3"; el patrón natural es acumular filas al pedir la siguiente tanda, igual que
cualquier timeline — no la paginación numerada que ya usa el listado de centros (ese sí tiene
`total` exacto, porque la cantidad de centros no tiene el mismo crecimiento sin tope).

## Supuestos

- "Error" es lo mismo que decidió `ADR-020` para `recordError`: un 5xx o una excepción no
  capturada. `listErrors` no agrega ni cambia ese criterio, solo lee lo que ya se graba.
- El límite por página es 50 por defecto, con un tope duro de 200 — mismo rango que
  `audit.searchLog`.

## Gherkin

```gherkin
Escenario: el panel lista los errores más recientes primero
  Dado un negocio con más errores que el tamaño de una página
  Cuando se piden sus errores con un límite menor al total
  Entonces la respuesta trae esa página, ordenada del más reciente al más viejo,
    y un cursor para pedir el resto

Escenario: pedir la siguiente página con el cursor no repite ni salta filas
  Dado el cursor devuelto por la primera página
  Cuando se pide la página siguiente con ese cursor
  Entonces trae exactamente las filas restantes, sin ninguna de la primera página

Escenario: los errores de un negocio no se filtran con los de otro
  Dado dos negocios con errores propios
  Cuando se piden los errores de uno de los dos
  Entonces no aparece ningún error del otro negocio
```

## Qué se construyó

- **`packages/modules/platform/src/application/error-log.ts`**: `listErrors(tenantId, { limit?,
  cursor? })`, `ErrorLogRow`, cursor por `(occurred_at, id)` DESC igual criterio que
  `audit.searchLog`.
- **`packages/modules/platform/index.ts`**: exporta `listErrors` y `ErrorLogRow`.
- **`packages/modules/platform/src/interface/routes.ts`**: `GET
  /v1/platform/tenants/:id/errors`, protegida con `requireOperator`.
- **`apps/api/src/platform.test.ts`**: `describe("listado de errores de un negocio (PLT-09,
  HU-159)")`, 3 pruebas (pagina por cursor, aísla por negocio, rechaza sin token).
- **`apps/web/src/admin/api-admin.ts`**: `erroresDeCentro`.
- **`apps/web/src/admin/DetalleCentro.tsx`**: sección "Errores" con tabla y botón "Ver más
  errores" que acumula la página siguiente.

## Cómo verificar

```bash
pnpm infra:up && pnpm db:migrate
node_modules/.bin/vitest run apps/api/src/platform.test.ts
pnpm verify
```

Manual: abrir el detalle de un centro con errores registrados, confirmar que se ven ordenados del
más reciente al más viejo, y que "Ver más errores" solo aparece cuando hay más de una página.

## Criterios de aceptación

- [x] `GET /v1/platform/tenants/:id/errors` pagina por cursor, el más reciente primero, sin
      `offset` ni `total`.
- [x] Pedir la página siguiente con el cursor devuelto no repite ni salta filas.
- [x] Los errores de un negocio nunca incluyen los de otro.
- [x] Rechaza sin token con `401`.
- [x] El panel muestra la lista en el detalle del negocio y permite pedir más con "Ver más
      errores".
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Filtrar por ruta, código o rango de fechas desde el panel: la función ya acepta `limit`/
  `cursor`; agregar filtros es una extensión natural si hace falta, no bloquea esta historia.
- Un `total` exacto: mismo criterio que `audit.searchLog` desde `HU-148`, calcularlo sería el
  mismo costo que esta historia busca evitar.
