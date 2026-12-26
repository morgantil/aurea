# HU-126 · Lotes y vencimientos de productos desde Inventario (INV-05)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | INV   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

Tercer punto de la cola de Pablo Renzo (después de `HU-124` sucursales y `HU-125` tratamientos):
"cuando creamos productos, ver lote y vencimiento". `INV-05` ya está especificado, resuelto y
probado en el backend desde `HU-101` (`receiveLot`, `listLots`, `consumeLot` en
`packages/modules/inventory`, con estado `vigente`/`por_vencer`/`vencido` calculado por
`lotStatus` y el permiso sensible `inventory.lot.consume.override` para consumir un lote vencido)
— pero `Inventario.tsx` nunca llama a ninguno de los tres endpoints. Mismo patrón de "backend
adelantado al frontend" que `HU-124` y `HU-125`.

## Decisión de diseño

**Dónde va**: dentro de la sección de detalle que ya existe en `Inventario.tsx` cuando se
selecciona un producto (`seleccionado`), junto al ajuste de conteo y el historial de movimientos —
no una pantalla nueva, porque un lote es información de un producto puntual, no una entidad que se
navegue por sí sola.

**Qué se expone**: listar los lotes de un producto en la sucursal activa (`GET
/v1/inventory/products/:id/lots?branchId=`, ya trae `status` resuelto), recibir un lote nuevo
(código, cantidad, vencimiento, días de aviso opcional) y consumir un lote puntual (cantidad y
motivo). Si el lote está vencido, el consumo exige tildar "autorizar igual" y escribir un motivo —
la ruta ya exige el permiso `inventory.lot.consume.override` en ese caso; si quien lo intenta no lo
tiene, la API devuelve `403` y se muestra como cualquier otro error de la pantalla, sin ocultarlo
(regla de `AGENTS.md`: nunca esconder un error en la interfaz).

**Por qué no hay botón de "editar lote"**: no hay criterio de aceptación ni endpoint para eso; la
corrección de un lote mal cargado es, como en sucursales y tratamientos, una historia aparte si
hace falta.

## Gherkin

```gherkin
Escenario: recibir un lote nuevo
  Dado un producto ya creado
  Cuando se recibe un lote con código, cantidad y fecha de vencimiento futura
  Entonces aparece en `GET /v1/inventory/products/:id/lots` con estado "vigente" o "por_vencer"
  según los días de aviso configurados

Escenario: un lote por vencer se distingue de uno vigente
  Dado un lote cuyo vencimiento cae dentro de los días de aviso configurados
  Entonces su estado es "por_vencer", visualmente distinto de uno "vigente"

Escenario: consumir un lote vigente
  Dado un lote con saldo y no vencido
  Cuando se consume una cantidad menor o igual a su saldo
  Entonces el saldo del lote baja y queda un movimiento registrado

Escenario: un lote vencido no se consume sin autorización
  Dado un lote cuyo vencimiento ya pasó
  Cuando se intenta consumir sin marcar "autorizar igual"
  Entonces se rechaza sin registrar nada

Escenario: un lote vencido se consume con autorización y motivo
  Dado un lote vencido
  Cuando se marca "autorizar igual", se escribe un motivo y quien lo hace tiene el permiso
  `inventory.lot.consume.override`
  Entonces el consumo se registra con el saldo descontado
```

## Qué se construye

- **`apps/web/src/api-inventario.ts`**: `lotes(sesion, productId, branchId)`, `recibirLote(sesion,
  input)`, `consumirLote(sesion, lotId, input)` — wrappers sobre los tres endpoints ya existentes.
- **`apps/web/src/paginas/Inventario.tsx`**: dentro de la sección de detalle del producto
  seleccionado, una subsección "Lotes" — listado con código, saldo, vencimiento y una etiqueta de
  estado (vigente/por vencer/vencido, mismo estilo que la etiqueta "bajo mínimo" ya usada en la
  tabla de stock); formulario para recibir un lote nuevo; por cada lote, un control para
  consumirlo (cantidad, motivo, y si está vencido, casilla "autorizar igual" + motivo de la
  excepción).

No se toca nada del backend: todo lo que esta historia expone ya existe y está probado.

## Supuestos

- No hay edición de un lote ya recibido — si hace falta, es una historia aparte.
- El cálculo de qué permiso tiene quien usa la pantalla no se replica en el frontend: se intenta
  consumir el lote vencido y, si falta el permiso, se muestra el error `403` tal cual lo devuelve
  la API (mismo criterio que el resto de la app: la fuente de verdad del permiso es el backend).
- No hay suite de pruebas de frontend en el repo — verificación manual/visual, mismo criterio que
  `HU-123`/`HU-124`/`HU-125`.

## Cómo verificar

```bash
pnpm --filter module-inventory test
pnpm --filter api test -- --run inventory
pnpm verify
```

Frontend: build local + navegación manual — recibir un lote, verlo "vigente", consumir parte de su
saldo, y confirmar que un lote vencido (sembrado con un vencimiento pasado) rechaza el consumo sin
"autorizar igual".

## Criterios de aceptación

- [x] Se puede recibir un lote nuevo para un producto, con código, cantidad y vencimiento.
- [x] Los lotes de un producto se listan con su estado (vigente/por_vencer/vencido).
- [x] Un lote vigente se puede consumir parcialmente, con motivo.
- [x] Un lote vencido rechaza el consumo sin "autorizar igual" + motivo de excepción.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver estado.md).

## Fuera de alcance

- Edición de un lote ya recibido.
- Requerimientos mínimos con alerta de reposición (`INV-06`, _Should_).
- Compras y recepción contra una orden de compra (`INV-07`, _Should_, no existe en el backend).
- Costo promedio ponderado real (`INV-08`, parcial, ya documentado como deuda en
  `docs/cobertura-requisitos.md`).
