# HU-132 · Compras con proveedor y costo, y valorizado de stock por lote

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | INV       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

Siguiente ítem del backlog priorizado (`docs/backlog-siap/pendientes-priorizados.md`), que agrupaba
`INV-07` ("Compras y recepción contra orden de compra") e `INV-08` ("Costo promedio ponderado
real") sin relevar en vivo.

**Relevamiento de SIAP real** (misma instancia que las historias previas, 2026-12-26,
`Utilidades → Módulo de Insumos`):

- **No existe "orden de compra" como documento separado de la recepción.** `INV-07` asumía un
  flujo en dos pasos (crear OC → recibir contra ella). SIAP tiene un único paso: la pantalla
  "Compras" (`modulos/insumos/compras.php?id=0`) tiene un formulario con los campos **Insumo**,
  **Proveedor**, **Cantidad**, **Precio Unitario $**, **Nro de Factura**, **Fecha de
  vencimiento**, **Destino** (depósito o una sucursal) — al guardar, agrega stock directamente.
  El listado de compras (`compras.php`) muestra columnas Nro de compra, Fecha, Insumo,
  Vencimiento, Proveedor, Factura, Precio unitario, Valor Compra, En depósito.
- **Proveedores es una maestra aparte**, con sus propios datos: Nombre, Dirección, Teléfono,
  E-Mail, Contacto, Condición, Estado (`modulos/insumos/proveedores.php`).
- **No existe "costo promedio ponderado" en ningún lado** (ni pantalla, ni reporte, ni campo).
  `INV-08` asumía ese cálculo. Lo que SIAP realmente tiene es el reporte **"Valorizado de Stock"**
  (`Informes → Insumos → Valorizado de Stock`): valúa cada lote a **su propio precio de compra**
  (columnas Insumo, Proveedor, Sucursal, Precio Unitario, Cantidad, Valorizado) y suma los lotes —
  es costeo por lote (similar a identificación específica/FIFO), no un promedio ponderado único
  por insumo. Mismo tipo de corrección que `HU-130` hizo con "costos y márgenes".

**Estado previo en AUREA** (investigado antes de escribir esta historia):

- `inventory.product.supplier` (`HU-109`) es un campo de **texto libre** en el producto, no una
  maestra de proveedores ni algo que se elija por compra.
- `receiveLot` (`packages/modules/inventory/src/application/inventory.ts`, `HU-101`/`HU-126`)
  recibe un lote con cantidad y vencimiento, pero **sin precio, sin proveedor, sin factura**.
- `inventory.product.cost_minor` es un valor estático fijado una sola vez al crear el producto; no
  hay ninguna función de promedio ponderado en el módulo.
- No existe ningún concepto de "compra" en AUREA: solo movimientos de stock genéricos
  (`moveStock`) y recepción de lotes (`receiveLot`).

## Decisión de diseño

**No se construye ningún flujo de "orden de compra" con aprobación.** No hay evidencia de que
exista en SIAP; agregarlo sería inventar un requisito (regla 2 de `AGENTS.md`).

**No se construye ningún cálculo de costo promedio ponderado.** Por la misma razón: SIAP no lo
tiene. El valorizado de AUREA será por lote, igual que SIAP.

**La "compra" se modela extendiendo el lote existente (`HU-126`), no como una entidad nueva
separada.** SIAP combina compra y recepción en un solo paso con los mismos datos que ya tiene un
lote (cantidad, vencimiento) más proveedor/costo/factura — es natural agregar esos tres campos
opcionales a `inventory.lot` en lugar de crear una tabla paralela que duplicaría cantidad y
vencimiento. `receiveLot` pasa a aceptar `supplierId`, `unitCostMinor` y `invoiceNumber`, todos
opcionales (para no romper los llamados existentes que no los usan, p. ej. pruebas de `HU-101`).
La ruta HTTP existente (`POST /v1/inventory/lots`) es la misma; no se agrega una ruta
`/purchases` separada porque sería la misma operación con otro nombre.

**Proveedores es una maestra nueva, mínima.** Solo lo que la pantalla de SIAP muestra como
relevante para elegir un proveedor al comprar: nombre (obligatorio), dirección, teléfono, email,
contacto, condición, estado. Sin lógica de negocio propia más allá de alta y listado.

**El valorizado es de solo lectura, por lote con saldo.** Nueva función `stockValuation` que lista
cada lote con `remaining_qty > 0`, su producto, proveedor (si lo tiene) y costo unitario, con el
total — mismo criterio que el reporte de SIAP.

## Supuestos

- Proveedor y costo en la compra quedan opcionales a nivel de dominio (no se agrega una
  `DomainError` si faltan) para no romper `receiveLot` existente, pero la pantalla nueva de
  "Nueva compra" exige elegir proveedor y cargar el precio unitario antes de habilitar "Registrar
  compra" — igual de obligatorios que en SIAP, pero la regla vive en la interfaz, no en el
  dominio, porque "recibir un lote sin saber el costo" sigue siendo un caso válido para el flujo
  viejo de `HU-126` (traspasos, conteos iniciales, etc.).
- Un lote sin costo (`unit_cost_minor IS NULL`) no entra en el valorizado — no se puede valuar lo
  que no tiene precio cargado.
- "Nro de Factura" y "Fecha de vencimiento" quedan opcionales en el dominio, igual que en SIAP (el
  formulario relevado no los marcaba como obligatorios).
- No se migra el campo de texto libre `inventory.product.supplier` (`HU-109`) a la maestra nueva:
  son dos cosas distintas (proveedor habitual declarado en el producto vs. proveedor real de una
  compra puntual, que puede variar). Queda documentado en `pendientes.md`.

## Gherkin

```gherkin
Escenario: dar de alta un proveedor
  Cuando se crea un proveedor con nombre "Bellesur"
  Entonces aparece en el listado de proveedores

Escenario: registrar una compra con proveedor y costo
  Dado un insumo y un proveedor existentes
  Cuando se registra una compra de ese insumo con cantidad, proveedor, precio unitario y
    vencimiento
  Entonces se crea un lote con ese proveedor y costo, y el stock de la sucursal aumenta

Escenario: el valorizado de stock suma cada lote a su propio costo
  Dado dos lotes del mismo insumo con precios unitarios distintos
  Cuando se consulta el valorizado de stock de la sucursal
  Entonces cada lote aparece valuado a su propio precio y el total es la suma de ambos

Escenario: un lote sin costo cargado no entra en el valorizado
  Dado un lote recibido sin precio unitario (flujo viejo de HU-126)
  Cuando se consulta el valorizado de stock
  Entonces ese lote no aparece en la lista
```

## Qué se construye

- **Migración `0025-proveedores-y-compras.sql`**: tabla `inventory.supplier` (nombre, dirección,
  teléfono, email, contacto, condición, estado, aislamiento por tenant igual que el resto del
  módulo); columnas nuevas en `inventory.lot`: `supplier_id`, `unit_cost_minor`, `invoice_number`
  (las tres nullable).
- **`packages/modules/inventory/src/domain/inventory.ts`**: `assertSupplier` (nombre obligatorio).
- **`packages/modules/inventory/src/application/inventory.ts`**: `createSupplier`,
  `listSuppliers`; `receiveLot` extendido con los tres campos opcionales; nueva función
  `stockValuation(context, branchId?)`.
- **Rutas nuevas**: `POST /v1/inventory/suppliers` (permiso nuevo `inventory.supplier.write`,
  alcance tenant, igual que `inventory.product.write`), `GET /v1/inventory/suppliers` (sin
  permiso, igual que el resto de las lecturas del módulo), `GET
  /v1/inventory/stock/branch/:branchId/valuation` (sin permiso). `POST /v1/inventory/lots` ahora
  acepta `supplierId`/`unitCostMinor`/`invoiceNumber` opcionales en el body.
- **`apps/web/src/api-inventario.ts`**: `Proveedor`, `proveedores()`, `crearProveedor()`;
  `recibirLote` extendido con los campos nuevos; `valorizado()`.
- **`apps/web/src/paginas/Inventario.tsx`**: el formulario de "Nuevo lote" suma selector de
  proveedor, precio unitario y nro de factura; una sección nueva para dar de alta un proveedor
  rápido; una tabla de "Valorizado de stock" de la sucursal.
- **Permiso nuevo**: `inventory.supplier.write` (`iam.ts`).

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/inventory/src/domain/inventory.test.ts
node_modules/.bin/vitest run apps/api/src/inventory.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] Crear un proveedor lo deja disponible en el listado.
- [x] Registrar una compra con proveedor, costo, factura y vencimiento crea un lote con esos datos
      y aumenta el stock de la sucursal.
- [x] El valorizado de stock de una sucursal suma cada lote con saldo a su propio costo unitario.
- [x] Un lote sin costo unitario cargado no aparece en el valorizado.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Orden de compra como documento separado de la recepción (sin evidencia en SIAP).
- Costo promedio ponderado por insumo (sin evidencia en SIAP; el costeo es por lote).
- Migrar el campo de texto libre `inventory.product.supplier` (`HU-109`) a la maestra de
  proveedores nueva.
- Pantalla de "Entrega" de insumos a sucursales desde un depósito central (vista en SIAP pero
  distinta de esta historia; AUREA no modela depósito central separado de sucursal todavía).
