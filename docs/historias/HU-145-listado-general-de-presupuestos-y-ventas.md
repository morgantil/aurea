# HU-145 · Listado general de presupuestos y ventas con filtros (VTA-14)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | VTA       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`VTA-14` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:685-687`): "Listados de presupuestos y
ventas con filtros por estado, fecha, sucursal, asesor y cliente." → Aceptación: "los totales del
listado coinciden con la suma de los documentos filtrados."

Parcial detectado en la auditoría de `docs/cobertura-requisitos.md` (2026-12-26): existía
`GET /v1/sales/patients/:id/sales` (ventas de **un** cliente) pero ningún listado general — cruzar
presupuestos o ventas de todo el negocio por estado/fecha/sucursal/asesor, sin fijar un cliente,
no tenía ruta. No requirió relevamiento de SIAP (es deuda ya documentada, no un gap nuevo).

## Decisión de diseño

**Dos listados, no uno combinado.** `sales.quote` y `sales.sale` son tablas distintas con
estados distintos (`draft/sent/accepted/converted/expired/cancelled/pending_authorization` contra
`open/cancelled`) y columnas de fecha distintas (`created_at` contra `converted_at`). Forzarlos a
un único endpoint "documentos" escondería esa diferencia real detrás de una unión artificial.
`GET /v1/sales/quotes` y `GET /v1/sales/sales` comparten la misma forma de filtro y de respuesta,
pero son dos rutas.

**El total suma todos los documentos filtrados, no solo la página.** "Los totales del listado
coinciden con la suma de los documentos filtrados" es la letra exacta del requisito: si hay 500
presupuestos que matchean el filtro y la página solo trae 50, el total tiene que ser la suma de
los 500, no de los 50 visibles. Por eso cada listado hace dos consultas — una con `LIMIT` para los
`items`, otra sin límite para `count`/`totalMinor` — en vez de sumar en el cliente lo que llegó.

**`sales.quote` no guarda un total propio.** A diferencia de `sales.sale` (que sí tiene
`total_minor`, el precio ya congelado al convertir), el total de un presupuesto siempre se deriva
de sus líneas (`quoteTotal`, el mismo cálculo que ya usa `getQuote`). El listado de presupuestos
sale por una subconsulta correlacionada contra `sales.quote_line`, no por una columna que no
existe.

**El filtro por cliente cruza `crm.patient` para el alcance de cartera, no agrega lógica nueva.**
Un vendedor con permiso de alcance `cartera` (`CLI-08`, `HU-087`) solo puede ver presupuestos y
ventas de **sus** clientes en este listado general — mismo criterio que ya aplica
`assertPatientInCartera` ruta por ruta, llevado a una condición `WHERE patient_id IN (SELECT id
FROM crm.patient WHERE owner_user_id = ...)`. Para que el guardián de permisos resuelva ese
alcance (`request.iamEffectiveScope`), las dos rutas nuevas declaran `requirePermission
("sales.quote.create")` — no existe un permiso de "solo lectura" de ventas en el catálogo todavía,
y pedir la capacidad de crear presupuestos para poder listarlos es un mínimo razonable, consistente
con que el resto de `sales` ya gatea casi todo detrás de ese mismo permiso.

## Supuestos

- No existe un permiso `sales.*.read` separado en el catálogo de `iam`: se reutiliza
  `sales.quote.create` como guardián de alcance para ambos listados nuevos. Si en el futuro se
  separa lectura de escritura en este módulo, estas dos rutas deberían migrar a ese permiso nuevo.
- El resto de los `GET` de este módulo (`GET /v1/sales/quotes/:id`,
  `GET /v1/sales/patients/:id/sales`) siguen sin ningún `requirePermission` ni restricción de
  cartera — comportamiento preexistente, no tocado por esta historia.
- `limit` tiene un tope de 200 por página; no se agregó cursor de paginación (`RT-10` sigue
  deliberadamente acotado al listado de clientes, `HU-143`) — este listado usa el mismo patrón
  `LIMIT` que el resto del sistema fuera de esa historia.

## Gherkin

```gherkin
Escenario: el total coincide con la suma de los documentos filtrados
  Dado varios presupuestos en distintas sucursales
  Cuando se pide el listado filtrado por una sucursal y un estado
  Entonces el total devuelto es exactamente la suma de esos presupuestos, no de otros

Escenario: alcance de cartera en el listado general
  Dado un vendedor con permiso de alcance "cartera"
  Cuando pide el listado general de presupuestos
  Entonces solo ve los de sus propios clientes
```

## Qué se construyó

- **`packages/modules/sales/src/application/quote.ts`**: `listQuotes`/`listSales`, con
  `DocumentListFilter` (`status`, `from`, `to`, `branchId`, `advisorId`, `patientId`, `limit`) y
  `buildDocumentWhere` compartido entre ambos.
- **`packages/modules/sales/src/interface/routes.ts`**: `GET /v1/sales/quotes` y
  `GET /v1/sales/sales`, gateadas por `requirePermission("sales.quote.create")`.

## Cómo verificar

```bash
pnpm --filter @aurea/module-sales typecheck
node_modules/.bin/vitest run apps/api/src/sales.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Filtra por estado, fecha, sucursal, asesor y cliente, cada uno opcional.
- [x] El total devuelto coincide con la suma de **todos** los documentos filtrados, no solo los
      de la página.
- [x] Con alcance de cartera, el listado general solo muestra documentos de clientes propios.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (lint de historias viejas y el
      circular de `comms`).

## Fuera de alcance

- Paginación por cursor (sigue el patrón `LIMIT` del resto del sistema, ver `RT-10`/`HU-143`).
- Un permiso de lectura dedicado para `sales` (se reutiliza `sales.quote.create`, ver supuestos).
