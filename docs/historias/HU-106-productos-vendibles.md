# HU-106 · Productos vendibles: categoría, disponibilidad por sucursal y en paquetes (CAT-02)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | CAT   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`CAT-02` es el último requisito _Must_ de `catalog` sin construir: "productos vendibles con
nombre, categoría, unidad y disponibilidad por sucursal. → Aceptación: un producto puede
venderse suelto o dentro de un paquete." Vender un producto suelto **ya funciona** —
`sales.quote_line` admite `kind: "product"` como una línea libre desde que existe el módulo de
ventas. Lo que faltaba era que ese producto tuviera categoría y disponibilidad por sucursal (como
cualquier otra oferta del catálogo), y que pudiera formar parte de un paquete, que hoy solo
acepta servicios.

## Decisión de diseño

**No se crea un `catalog.product` paralelo.** `inventory.product` ya existe con nombre, unidad,
costo y precio — exactamente lo que pide "productos vendibles", y es el mismo producto que ya se
descuenta de stock al consumirse. Crear una segunda entidad de producto en `catalog` hubiera sido
mantener el mismo concepto en dos lugares, con el riesgo de que se desincronicen. Se extiende
`inventory.product` con `category_id` (apunta a `catalog.category`, `HU-103`, por id — sin `FK`
real entre esquemas, mismo criterio ya usado entre `scheduling.appointment.service_id` y
`catalog.service.id`) y se agrega `inventory.product_branch`, mismo patrón exacto que
`catalog.service_branch`: sin sucursales declaradas, disponible en todas.

**Un ítem de paquete es un servicio o un producto, nunca los dos.** `catalog.package_item.service_id`
pasa a ser opcional y se agrega `product_id`, opcional también, con una restricción que exige
exactamente uno de los dos por fila. No se tocó `packageDuration` (ya no se llama desde ningún
lado real, ver `pendientes.md` de antes de esta historia) ni se le sumó soporte de duración a los
productos: un producto no ocupa tiempo de agenda, no tiene sentido inventarle uno.

**No se fuerza a `sales.quote_line` a enlazar un `productId`.** Vender un producto suelto ya
funciona hoy sin ningún enlace al catálogo (línea libre). Pedir que el vendedor elija siempre un
producto del catálogo sería un cambio de flujo no pedido por el requisito — el catálogo con
categoría y disponibilidad sirve para _organizar_ qué se puede vender y dónde, no para validar
cada línea de venta contra él.

## Gherkin

```gherkin
Escenario: un producto con categoría aparece en el listado con su categoría
  Dado un producto creado con una categoría
  Cuando se lista el inventario
  Entonces aparece con esa categoría

Escenario: sin sucursales declaradas, un producto está disponible en cualquiera
  Cuando se pide el inventario de cualquier sucursal
  Entonces el producto aparece

Escenario: al declarar una sucursal, el producto solo está disponible ahí
  Dado un producto con una sucursal habilitada explícitamente
  Cuando se pide el inventario de otra sucursal
  Entonces el producto no aparece

Escenario: un paquete puede incluir un producto, no solo servicios
  Cuando se crea un paquete con un ítem de producto
  Entonces el paquete se crea con ese ítem

Escenario: un ítem de paquete no puede ser servicio y producto a la vez, ni ninguno de los dos
  Cuando se intenta crear un ítem sin indicar servicio ni producto, o indicando los dos
  Entonces se rechaza
```

## Qué se construye

- **Migración `inventory/0023-categoria-y-disponibilidad.sql`**: `inventory.product.category_id`
  (nullable) e `inventory.product_branch` (disponibilidad, mismo patrón que
  `catalog.service_branch`).
- **Migración `catalog/0010-items-de-producto.sql`**: `catalog.package_item.service_id` pasa a
  nullable, se agrega `product_id` nullable, con la restricción de exactamente uno de los dos.
- **`packages/modules/inventory`**: `createProduct` acepta `categoryId`; `listProducts` filtra
  por disponibilidad cuando se pide una sucursal puntual (mismo criterio que `catalog.listServices`,
  `HU-103`); `enableProductBranch`/`disableProductBranch`/`listProductBranches` nuevas;
  `isProductAvailableInBranch` en el dominio.
- **`packages/modules/catalog`**: `assertPackageInput`/`PackageInput.items` aceptan `serviceId`
  _o_ `productId` por ítem; `createPackage` inserta el que corresponda.
- **Rutas**: `POST`/`GET`/`DELETE /v1/inventory/products/:id/branches` (`inventory.product.write`,
  reutilizado); `GET /v1/inventory/products` acepta `branchId`; `POST /v1/catalog/packages` acepta
  ítems con `productId`.

## Supuestos

- Un producto dentro de un paquete no suma duración (no tiene sentido inventarle una): la agenda
  de un turno con paquete sigue basándose solo en los servicios que incluye.
- El vínculo producto↔categoría es por id, sin validar que la categoría exista en el momento de
  crear el producto — mismo criterio que ya usa `catalog.service.category_id` desde `HU-103`.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/inventory/src/domain/inventory.test.ts
node_modules/.bin/vitest run packages/modules/catalog/src/domain/catalog.test.ts
pnpm --filter api test -- --run inventory.test.ts
pnpm --filter api test -- --run catalog.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un producto creado con categoría aparece con ella en el listado.
- [x] Sin sucursales declaradas, un producto está disponible en cualquiera; con al menos una
      declarada, solo ahí.
- [x] Un paquete puede incluir un ítem de producto, además de o en vez de servicios.
- [x] Un ítem de paquete exige exactamente uno de `serviceId`/`productId`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Que una línea de venta (`sales.quote_line`) deba enlazar un `productId` del catálogo: vender
  un producto suelto ya funciona como línea libre; no es parte de lo que pide este requisito.
- Duración de un producto dentro de un paquete, costos/márgenes por producto (`CAT-07`), reglas
  impositivas (`CAT-08`): cada uno, si se decide construir, necesita su propia historia.
