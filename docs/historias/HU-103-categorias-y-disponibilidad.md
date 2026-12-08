# HU-103 · Categorías y disponibilidad por sucursal (CAT-09/CAT-10)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | CAT   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

De los 6 requisitos de `CAT` sin código que señaló la auditoría del 2026-12-06, tres son _Must_:
`CAT-02` (productos vendibles), `CAT-09` (disponibilidad por sucursal) y `CAT-10` (categorías y
grupos). Esta historia resuelve los dos últimos — están relacionados (ambos son "organización del
catálogo", no "qué se vende") y caben en un cambio chico. `CAT-02` es un concepto distinto (un
producto vendible, no un servicio) y queda para su propia historia.

## Decisión de diseño

**`CAT-10`**: la tabla `catalog.category` ya existe desde la migración original (`0008-catalog.sql`)
con columna `sort_order` y todo — nunca tuvo código de aplicación. Se construye el CRUD sobre la
que ya está: no hace falta otra tabla. El requisito menciona también "permisos por grupo"; el
único criterio de aceptación concreto es que mover una oferta de categoría no altere su histórico
de ventas — ya es así porque `sales.sale_line` guarda descripción y precio en el momento de la
venta, nunca una referencia viva a `category_id` (ver Supuestos). Construir permisos por categoría
necesitaría una decisión de diseño que el análisis no especifica (¿un permiso nuevo por categoría?
¿alcance en el catálogo de `iam`?) y no tiene un criterio de aceptación que lo pida; queda
documentado como fuera de alcance, no resuelto a medias.

**`CAT-09`**: nueva tabla `catalog.service_branch`, mismo criterio que
`scheduling.professional_service` (HU-030): sin ninguna sucursal declarada, el servicio está
disponible en todas — la ausencia de configuración nunca es una restricción sorpresa. Con al
menos una declaración, se vuelve una lista explícita. El filtro solo se aplica cuando
`listServices` recibe una sucursal puntual (`branchId` real, no el comodín de negocio); el
catálogo general (sin sucursal) sigue mostrando todo, porque no hay sucursal contra la que
filtrar.

## Gherkin

```gherkin
Escenario: una categoría nueva aparece en el listado
  Cuando se crea una categoría
  Entonces aparece en `GET /v1/catalog/categories`

Escenario: mover un servicio de categoría no altera ninguna venta pasada
  Dado un servicio con una categoría asignada
  Cuando se consulta el catálogo
  Entonces la categoría asignada es la correcta y ninguna venta anterior referencia esa categoría

Escenario: sin declarar sucursales, un servicio está disponible en cualquiera
  Cuando se pide el catálogo de cualquier sucursal
  Entonces el servicio aparece

Escenario: al declarar una sucursal, el servicio solo está disponible ahí
  Dado un servicio con una sucursal habilitada explícitamente
  Cuando se pide el catálogo de otra sucursal
  Entonces el servicio no aparece

Escenario: quitar la última sucursal declarada vuelve a abrirlo a todas
  Dado el mismo servicio sin ninguna sucursal ya declarada
  Cuando se pide el catálogo de cualquier sucursal
  Entonces el servicio vuelve a aparecer
```

## Qué se construye

- **Migración `0009-categorias-y-disponibilidad.sql`**: tabla `catalog.service_branch`
  (servicio, sucursal).
- **`packages/modules/catalog/src/domain/catalog.ts`**: `assertCategoryInput`,
  `isAvailableInBranch` (función pura: sin declaraciones, disponible en cualquiera).
- **`packages/modules/catalog/src/application/catalog.ts`**: `createCategory`, `listCategories`,
  `enableServiceBranch`, `disableServiceBranch`, `listServiceBranches`. `listServices` filtra por
  disponibilidad cuando se pide una sucursal puntual.
- **`packages/modules/catalog/src/interface/routes.ts`**: `POST`/`GET /v1/catalog/categories`
  (`catalog.category.write`, permiso nuevo, solo para escribir), `POST`/`GET`/`DELETE
  /v1/catalog/services/:id/branches[/:branchId]` (`catalog.service.write`, reutilizado).

## Supuestos

- `sales.sale_line` guarda `description`/`amount` al momento de la venta, no una referencia a
  `catalog.category`: mover un servicio de categoría nunca pudo alterar una venta pasada,
  independientemente de si existía o no el CRUD de categorías. El criterio de aceptación de
  `CAT-10` ya estaba garantizado por la arquitectura existente; esta historia lo deja
  verificable con una prueba, no lo "arregla".
- `CAT-02` (productos vendibles con categoría, unidad y disponibilidad por sucursal) es un
  concepto distinto de `catalog.service` — queda para una historia propia que decida su relación
  con `inventory.product` (¿el mismo producto, o uno nuevo para catálogo de venta?).

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/catalog/src/domain/catalog.test.ts
pnpm --filter api test -- --run catalog.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Crear una categoría la deja disponible en el listado.
- [x] Mover un servicio de categoría no altera ninguna venta pasada (garantizado por diseño,
      verificado con prueba).
- [x] Sin sucursales declaradas, un servicio está disponible en todas.
- [x] Con al menos una sucursal declarada, solo está disponible en esas; quitar la última lo
      vuelve a abrir a todas.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- "Permisos por grupo" (texto del análisis funcional sin criterio de aceptación concreto): no hay
  suficiente especificación para construirlo sin inventar un diseño; ver Decisión de diseño.
- `CAT-02` (productos vendibles), `CAT-06` (actualización masiva de precios), `CAT-07`
  (costos y márgenes) y `CAT-08` (reglas impositivas): cada uno necesita su propia historia.
