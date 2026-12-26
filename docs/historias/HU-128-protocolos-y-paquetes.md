# HU-128 · Protocolos y paquetes: listado, detalle, edición y precio cerrado (CAT-03)

| Campo         | Valor  |
| ------------- | ------ |
| **Módulo**    | CAT    |
| **Prioridad** | Should |
| **Estado**    | lista  |

## Propósito

Primer ítem del backlog priorizado en `docs/backlog-siap/pendientes-priorizados.md`, bajo la
nueva metodología de comparar contra **SIAP real**, no solo contra el documento de relevamiento.

`catalog.package`/`catalog.package_item` existen desde `HU-106` (código de dominio, migración,
`createPackage`), pero no tienen pantalla ni endpoint de lectura: hoy un paquete se puede crear
por API y después es invisible — no hay forma de listarlo, verlo ni editarlo. SIAP sí tiene esto
completo bajo "Administración → Procedimientos y Productos → Protocolos" (481+57 registros reales
en la instancia relevada), así que es la brecha 1:1 más directa: la base de datos ya está, falta
la puerta.

**Relevamiento de SIAP real** (`https://mbesteticaysalud.siap.miami/admin/index.php?action=protocolos`,
credenciales en `/home/leonardo/Escritorio/AUREA/SIAP.TXT`, nunca en el repo):

- Listado: columnas `ID`, `Nombre`, `Desde`, `Hasta`, `Items` (cantidad de ítems), `Valor` (precio
  total del protocolo).
- Detalle/edición (ejemplo id 53, "DRENAJE+VENDAS DRIAS x6"): `Nombre` (texto), `Desde`/`Hasta`
  (vigencia), `Detalle del protocolo` (texto libre), y una tabla "Contenido del protocolo" con
  filas de `Tipo` (`Procedimiento` o `Producto`), `Concepto` (el procedimiento/producto elegido),
  `Cantidad`, `Valor` (precio unitario) — con una fila de totales que suma cantidad y valor.
- El precio del protocolo es cerrado: no tiene que coincidir con la suma de sus ítems (es un
  presupuesto no editable en la venta).

## Decisión de diseño

**Se extiende `catalog.package`/`catalog.package_item`, no se crea nada paralelo.** `price_minor`,
`valid_from`, `valid_to` y `active` ya existen en `catalog.package` desde `HU-106`/`0008`; faltan
`detail` (texto libre, "Detalle del protocolo") y, en `catalog.package_item`, `unit_price_minor`
("Valor" por ítem — hoy el ítem solo tiene cantidad, sin precio unitario propio).

**El precio del paquete sigue siendo independiente de la suma de sus ítems**, tal cual SIAP: se
guarda explícito en `price_minor` al crear/editar, nunca se recalcula solo. `unit_price_minor`
por ítem es la referencia de costo/valor de ese ítem dentro del protocolo (lo que SIAP llama
"Valor" en la tabla de contenido) — sirve para mostrar el total de ítems en el listado y el
detalle, no para fijar el precio de venta.

**Edición reemplaza todo el contenido, no lo parchea.** Al editar un paquete se manda de nuevo
nombre, vigencia, detalle y la lista completa de ítems; el caso de uso borra los ítems existentes
e inserta los nuevos dentro de la misma transacción. Mismo criterio que `setPrice` usa para
precios: más simple que un diff de altas/bajas/cambios por ítem, y la pantalla de SIAP tampoco
edita ítem por ítem — reemplaza la tabla completa al guardar.

**Sin permiso nuevo para lectura.** `GET /v1/catalog/packages` y `GET /v1/catalog/packages/:id`
no exigen permiso, mismo criterio que `GET /v1/catalog/services` y `GET /v1/catalog/categories`
ya usan. Crear y editar sí exigen `catalog.package.write` (ya existe desde `HU-106`); editar
reutiliza el mismo permiso en vez de crear uno de escritura separado — es la misma acción de
negocio ("mantener protocolos") que crear.

**Pantalla nueva, no la agrego a `Tratamientos.tsx`.** Un paquete no es un tratamiento: mezcla
servicios y productos y tiene su propio ciclo (vigencia, ítems, precio cerrado). Pantalla
`Paquetes.tsx`, nueva entrada de navegación "Paquetes".

## Supuestos

- `unit_price_minor` por ítem es obligatorio en el ítem (default `0` si no se especifica): SIAP
  siempre lo muestra con un valor, pero no hay evidencia de que sea obligatorio a nivel de dato;
  se permite `0` para no bloquear la carga de un ítem cuyo valor todavía no se definió.
- No se valida que `unit_price_minor` esté en la misma moneda que `price_minor` del paquete: todo
  el paquete usa la moneda del negocio (`monedaDelTenant`, `HU-127`), no hay multi-moneda dentro
  de un mismo paquete.
- La vigencia (`validFrom`/`validTo`) no se usa todavía para ocultar el paquete del catálogo de
  venta — eso es responsabilidad de quien liste paquetes vendibles en el futuro (`sales`, fuera de
  alcance hoy, ver "Fuera de alcance").

## Gherkin

```gherkin
Escenario: crear un paquete con detalle, vigencia e ítems con valor unitario
  Cuando se crea un paquete con nombre, vigencia, detalle y dos ítems con cantidad y valor
  Entonces el paquete existe con esos datos y cada ítem tiene su valor unitario

Escenario: listar paquetes muestra cantidad de ítems y valor total del paquete
  Dado un paquete con tres ítems y un precio cerrado
  Cuando se listan los paquetes
  Entonces aparece con la cantidad de ítems y el precio cerrado, no la suma de los ítems

Escenario: ver el detalle de un paquete trae sus ítems con tipo, concepto, cantidad y valor
  Dado un paquete con un ítem de servicio y uno de producto
  Cuando se pide el detalle del paquete
  Entonces cada ítem indica si es servicio o producto, su cantidad y su valor unitario

Escenario: editar un paquete reemplaza nombre, vigencia, detalle e ítems
  Dado un paquete existente con dos ítems
  Cuando se edita con un nombre distinto y una lista de un solo ítem
  Entonces el paquete queda con el nuevo nombre y un solo ítem

Escenario: un ítem sigue exigiendo exactamente servicio o producto, nunca los dos
  Cuando se edita un paquete con un ítem que indica servicio y producto a la vez
  Entonces se rechaza sin guardar nada
```

## Qué se construye

- **Migración `catalog/0011-detalle-y-valor-de-items.sql`**: `catalog.package.detail` (text,
  nullable); `catalog.package_item.unit_price_minor` (bigint, `NOT NULL DEFAULT 0`,
  `CHECK (unit_price_minor >= 0)`).
- **`packages/modules/catalog/src/domain/catalog.ts`**: `PackageItemInput.unitPriceMinor`
  (bigint); `PackageInput.validFrom`/`validTo`/`detail` opcionales; `assertPackageInput` valida
  `unitPriceMinor >= 0`; nueva `packageItemsTotal(items)` que suma cantidad y valor de los ítems
  (no el precio del paquete).
- **`packages/modules/catalog/src/application/catalog.ts`**: `createPackage` guarda `detail`,
  `validFrom`, `validTo` y `unitPriceMinor` por ítem; nuevas `listPackages` (id, nombre, vigencia,
  cantidad de ítems, precio) y `getPackage` (igual más el detalle completo de ítems con nombre del
  servicio/producto resuelto); nueva `updatePackage` (reemplaza nombre/vigencia/detalle/ítems en
  una transacción).
- **Rutas**: `GET /v1/catalog/packages` (lista), `GET /v1/catalog/packages/:id` (detalle),
  `PUT /v1/catalog/packages/:id` (editar, `catalog.package.write`); `POST /v1/catalog/packages`
  extendido para aceptar `validFrom`/`validTo`/`detail`/`unitPrice` por ítem.
- **`apps/web/src/api.ts`**: `paquetes`, `paquete`, `crearPaquete`, `editarPaquete`.
- **`apps/web/src/paginas/Paquetes.tsx`**: listado con nombre/vigencia/ítems/precio, alta y
  edición con tabla de ítems (tipo servicio/producto, concepto, cantidad, valor) y totales
  calculados en pantalla (solo lectura, el cálculo real vive en el dominio). Entrada de navegación
  nueva en `App.tsx`.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/catalog/src/domain/catalog.test.ts
pnpm --filter api test -- --run catalog.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] Un paquete se crea con nombre, vigencia, detalle y al menos un ítem con cantidad y valor
      unitario; sin ítems o con valor/cantidad inválidos se rechaza sin guardar nada.
- [x] El listado de paquetes muestra, por paquete, nombre, vigencia y cantidad de ítems, y el
      precio es el precio cerrado del paquete, no la suma de sus ítems.
- [x] El detalle de un paquete devuelve cada ítem con su tipo (servicio/producto), el nombre del
      concepto, cantidad y valor unitario.
- [x] Editar un paquete reemplaza nombre, vigencia, detalle y la lista completa de ítems; un ítem
      inválido en la edición no deja el paquete a medio actualizar.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Que un paquete se pueda vender (enlace a `sales.quote_line`): hoy ningún paquete se vende desde
  `sales`, ni antes ni después de esta historia — es una historia aparte si se decide construir.
- Esconder paquetes vencidos (`validTo` pasado) de algún listado de venta: no existe ese listado
  todavía.
- `CAT-06` (actualización masiva de precios) y `CAT-07` (costos y márgenes): cada uno, si se
  decide construir, necesita su propia historia.
- Borrar un paquete o un ítem individual fuera de una edición completa: SIAP no mostró esa acción
  en el relevamiento: solo editar el protocolo entero.
