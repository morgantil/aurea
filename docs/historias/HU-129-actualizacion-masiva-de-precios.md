# HU-129 · Actualización masiva de precios con vista previa obligatoria (CAT-06)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CAT       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

Segundo ítem del backlog priorizado en `docs/backlog-siap/pendientes-priorizados.md`. Hoy en
AUREA cambiar el precio de muchos servicios a la vez significa editarlos uno por uno desde
`Tratamientos.tsx`. SIAP tiene una pantalla dedicada para esto
(`Administración → Procedimientos y Productos → Actualizar precios`) que aplica un ajuste
porcentual o fijo a un conjunto de precios filtrado, con una vista previa obligatoria antes de
tocar nada.

**Relevamiento de SIAP real** (misma instancia y credenciales que `HU-128`, nunca en el repo):

- Filtros: `Actualizar` (`Procedimientos` o `Productos`), `Especialidad` (solo procedimientos),
  `Grupo` (solo procedimientos), `Sucursal`.
- Ajuste: `Tipo de cambio` (`$` monto fijo o `%` porcentaje) + `Valor` (número).
- `Redondeo`: cinco opciones — a) sin redondeo, b) a enteros, c) a decenas, d) a centenas,
  e) a miles (con ejemplo de cada una en la propia pantalla: `$1144.99` → `$1145.00` /
  `$1150.00` / `$1200.00` / `$2000.00`).
- Botón "Vista previa" (obligatoria, nunca se aplica directo): muestra conteo ("1702 precios
  encontrados"), tres totales (`Actual`, `Nuevo`, `Diferencia`) y una tabla ordenable por columna
  con `Tipo`, `ID`, `Concepto`, `Especialidad`, `Grupo`, `Sucursal`, `Actual`, `Nuevo`,
  `Diferencia` — una fila por precio afectado (un servicio con 5 sucursales = 5 filas).
- Para aplicar: checkbox obligatorio ("Entiendo que esta actualización modifica precios de forma
  masiva y no tiene modo de deshacerse.") que habilita el botón "Aplicar cambios". No se probó
  "Aplicar cambios" contra la instancia real de SIAP — es un cliente en producción, no un ambiente
  de pruebas; el comportamiento de "aplicar" se infiere del propio texto de la pantalla y del
  mecanismo de precios versionados que SIAP y AUREA comparten (una venta pasada no cambia de
  precio).

## Decisión de diseño

**Dos modelos de persistencia distintos, un solo caso de uso de vista previa + aplicación.**
En AUREA el precio de un **servicio** ya es versionado por sucursal (`catalog.price`,
`valid_from`/`valid_to`, mecanismo de `setPrice` desde `HU-0xx`): aplicar el ajuste es cerrar la
versión vigente y abrir una nueva, igual que hace `setPrice` hoy, pero para muchos servicios a la
vez. El precio de un **producto** (`inventory.product.price_minor`) no tiene historial: aplicar el
ajuste es un `UPDATE` directo. La vista previa es el mismo cálculo para los dos casos (ajuste +
redondeo), antes de decidir cómo se persiste.

**Filtros: `categoría`, no `especialidad` + `grupo`.** AUREA no tiene dos niveles de clasificación
de servicios, tiene uno (`catalog.category`, ver `listCategories`). Se usa ese único filtro de
categoría para servicios; no se inventa un segundo nivel que SIAP tiene y AUREA no modela todavía.
Queda como supuesto explícito, no como requisito nuevo.

**El ajuste se calcula en el dominio, nunca en la pantalla.** `aplicarAjuste(amountMinor, ajuste,
redondeo)` es una función de dominio pura: recibe el monto actual, el tipo de ajuste (`fixed` o
`percent`) con su valor, y el modo de redondeo, y devuelve el monto nuevo. La pantalla solo arma
los filtros y muestra la tabla que devuelve la API.

**Redondeo: cinco modos iguales a SIAP**, en centavos del monto menor (`amountMinor`), no en el
valor mostrado al usuario: `none`, `integer` (a la unidad entera de la moneda), `tens`,
`hundreds`, `thousands` (a decenas/centenas/miles de esa unidad). **Siempre hacia arriba
(techo), nunca al más cercano** — se verificó con los cuatro ejemplos de la propia pantalla de
SIAP sobre `$1144.99`: `integer` → `$1145.00`, `tens` → `$1150.00` (no `$1140.00`, que sería el
más cercano), `hundreds` → `$1200.00` (no `$1100.00`), `thousands` → `$2000.00` (no `$1000.00`):
los tres últimos solo se explican con redondeo hacia arriba, no con redondeo al más cercano.

**Vista previa es un cálculo de solo lectura, no reserva ni bloquea nada.** `previsualizarAjuste`
devuelve la lista de precios afectados con su valor actual y nuevo sin escribir en la base. Un
segundo llamado a `aplicarAjusteMasivo` repite el mismo filtro y el mismo cálculo y recién ahí
escribe — no hay un "borrador" guardado entre preview y apply: si el catálogo cambió entre
medio (alguien agregó un precio), se recalcula con el estado real al aplicar, nunca con lo que
mostró la vista previa. Se documenta como supuesto: SIAP no mostró qué pasa si el catálogo cambia
entre la vista previa y aplicar (no se probó con "Aplicar cambios" en el cliente real), así que
se elige el comportamiento más seguro (recalcular, no confiar en una instantánea vieja).

**Sin "deshacer".** Igual que SIAP: aplicar un ajuste masivo es una operación de una sola vía. Lo
que sí queda, porque ya existe en AUREA (`catalog.price` versionado), es que el precio anterior
sigue existiendo como versión histórica para servicios — una venta de ayer explica su importe con
el precio de ayer, no con el nuevo. Para productos no hay ese historial: el `price_minor` viejo se
pierde, mismo comportamiento que SIAP (no hay versión histórica de precio de producto ahí
tampoco).

## Supuestos

- Filtro por categoría en vez de especialidad+grupo (ver arriba).
- Sin "deshacer" ni confirmación de doble paso más allá del checkbox + botón (SIAP solo tiene
  eso).
- El recálculo al aplicar usa el estado actual del catálogo, no una instantánea de la vista
  previa (no verificado contra SIAP real, ver arriba).
- El ajuste a productos actualiza `price_minor` sin tocar `cost_minor` ni el margen — el margen
  se recalcula solo (es una función derivada, no un campo guardado).
- **Un precio de servicio con vigencia desde hoy no es elegible para un ajuste masivo hoy mismo**
  (descubierto durante la implementación, no relevado en SIAP): cerrar una versión el mismo día en
  que empieza a regir la dejaría con `valid_to < valid_from`, violando el invariante de precios
  versionados que ya usa `setPrice` (que rechaza esa misma situación con un `CONFLICT`). En vez de
  fallar todo el lote, esos precios simplemente no entran en la vista previa ni en la aplicación;
  mañana sí. No afecta a productos (sin historial de precio).

## Gherkin

```gherkin
Escenario: aplicar un porcentaje con redondeo a enteros calcula el monto esperado
  Cuando se aplica un ajuste del 10% con redondeo a enteros sobre un precio de $1144.99
  Entonces el monto nuevo es $1259.489 redondeado hacia arriba a $1260.00

Escenario: la vista previa no modifica ningún precio
  Dado un catálogo con varios servicios con precio
  Cuando se pide la vista previa de un ajuste del 10% filtrado por categoría
  Entonces la lista devuelta tiene el monto actual y el nuevo, pero ningún precio cambió en la base

Escenario: aplicar el ajuste a servicios versiona el precio, no lo pisa
  Dado un servicio con un precio vigente
  Cuando se aplica un ajuste masivo que lo incluye
  Entonces el precio anterior sigue existiendo con su fecha de vigencia cerrada y el nuevo precio
    queda vigente desde hoy

Escenario: aplicar el ajuste a productos actualiza el precio de venta directo
  Dado un producto con un precio de venta
  Cuando se aplica un ajuste masivo filtrado a productos que lo incluye
  Entonces el precio de venta del producto queda con el monto nuevo

Escenario: un ajuste sin filtros ni valor se rechaza
  Cuando se pide una vista previa o una aplicación sin indicar tipo de ajuste o con valor cero
  Entonces se rechaza sin tocar nada
```

## Qué se construye

- **`packages/kernel/src/price-adjustment.ts`** (nuevo, no en `catalog`): `AdjustmentInput`
  (`{kind: "fixed", amountMinor}` o `{kind: "percent", value}`), `RoundingMode`
  (`none|integer|tens|hundreds|thousands`), `applyAdjustment(amountMinor, adjustment, rounding,
  currency)` puro, `assertAdjustmentInput`. Vive en `kernel`, no en `catalog`, porque lo necesitan
  dos módulos sin relación entre sí (`catalog` e `inventory`); el redondeo usa `decimals(currency)`
  (ya en `kernel/money.ts`), no asume centavos — una moneda sin decimales (`CLP`) redondea en su
  propia unidad.
- **`packages/modules/catalog/src/application/catalog.ts`**: `previewPriceUpdate(context,
  filters, adjustment, rounding)` → lista de servicios afectados (id, nombre, categoría,
  sucursal, actual, nuevo) sin escribir; `applyPriceUpdate(...)` con la misma firma, escribe
  usando el mismo mecanismo de `setPrice` por cada combinación servicio×sucursal afectada.
- **`packages/modules/inventory`**: `previewProductPriceUpdate`/`applyProductPriceUpdate`
  análogos, sobre `inventory.product.price_minor` (update directo, sin versión).
- **Rutas**: `POST /v1/catalog/price-updates/preview`, `POST /v1/catalog/price-updates/apply`
  (servicios, `catalog.price.write`); `POST /v1/inventory/price-updates/preview`,
  `POST /v1/inventory/price-updates/apply` (productos, permiso de inventario existente).
- **`apps/web/src/paginas/ActualizarPrecios.tsx`** (nueva): filtros (tipo, categoría, sucursal),
  ajuste (tipo+valor), redondeo, botón "Vista previa", tabla de resultados con totales, checkbox
  de confirmación + "Aplicar cambios". Entrada de navegación nueva.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/kernel/src/price-adjustment.test.ts
node_modules/.bin/vitest run apps/api/src/catalog.test.ts apps/api/src/inventory.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] `applyAdjustment` calcula correctamente ajuste fijo y porcentual para los cinco modos de
      redondeo, incluyendo los ejemplos exactos de la pantalla de SIAP.
- [x] La vista previa de servicios y de productos devuelve el monto actual y nuevo por ítem
      filtrado, sin escribir ningún precio.
- [x] Aplicar el ajuste a servicios versiona el precio (cierra el anterior, abre el nuevo); a
      productos actualiza el precio de venta directo.
- [x] Un ajuste inválido (sin tipo, valor cero o negativo) se rechaza tanto en vista previa como
      en aplicación, sin tocar nada.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Filtro de "Grupo" además de categoría: AUREA no tiene ese segundo nivel; si se necesita, es una
  historia de modelado de catálogo aparte.
- Deshacer una actualización masiva ya aplicada: SIAP tampoco lo tiene.
- Guardar un "borrador" de vista previa que se pueda aplicar más tarde sin recalcular.
- `CAT-07` (costos y márgenes): historia aparte.
