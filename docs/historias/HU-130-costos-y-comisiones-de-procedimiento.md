# HU-130 · Costos y comisiones por procedimiento (CAT-07)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CAT       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

Tercer ítem del backlog priorizado en `docs/backlog-siap/pendientes-priorizados.md`. El ítem
original decía: _"`CAT-07` — Costos y márgenes. La pantalla de 'Procedimientos' en SIAP ya incluye
'costos y ventas sugeridas' por tratamiento — parte de este requisito puede estar adentro de
`CAT-03`/catálogo general, no ser una pantalla aparte. Verificar en SIAP antes de escribir
historia."_ Esta historia es esa verificación.

**Relevamiento de SIAP real** (misma instancia y credenciales que `HU-128`/`HU-129`, nunca en el
repo): `Administración → Procedimientos y Productos → Procedimientos → Editar` (ej. ID 295,
"Alidya"). No es una pantalla aparte: es una sección más del mismo formulario de edición del
procedimiento, junto a "Agenda y vigencia" y "Precios por sucursal". La sección se llama **"Costos
y comisiones"**, con cuatro campos:

- **Costo profesional fijo** (`$`) — "Valor fijo que se abona al profesional por sesión."
- **Costo profesional porcentual** (`%`) — "Porcentaje del valor de venta de la sesión realizada."
- **Comisión por importe** (`$`) — "Valor fijo que se abona al vendedor por cada sesión vendida."
- **Comisión porcentual** (`%`) — "Porcentaje que puede combinarse con la comisión fija."

Ningún campo de margen existe en esta pantalla: no hay un "% de margen" ni un "precio sugerido"
calculado ni guardado. Tampoco hay moneda propia: los campos `$` son importes en la moneda del
negocio, igual que el precio. Por separado, la sección "Ventas sugeridas" (que el ítem del backlog
interpretó como parte de "costos y márgenes") resultó ser otra cosa: dos campos de texto,
**Upselling** y **Cross selling**, para sugerir tratamientos relacionados o de otra especialidad —
no tiene nada que ver con costos ni con precio. Queda fuera de esta historia (ver "Fuera de
alcance").

## Decisión de diseño

**El título del backlog ("costos y márgenes") no corresponde a lo que SIAP tiene.** SIAP no
calcula ni guarda un margen: guarda cuatro valores de costo/comisión por procedimiento y nada más.
Construir un campo de "margen" sería inventar un requisito que SIAP no tiene — viola la regla 2 de
`AGENTS.md`. Esta historia construye exactamente los cuatro campos relevados, con el nombre que
tienen en SIAP, y no agrega un cálculo de margen que no existe ahí.

**Los cuatro campos viven en `catalog.service`, no versionados y no por sucursal.** A diferencia
del precio (`catalog.service_price`, versionado y por sucursal), en SIAP estos cuatro valores son
uno solo por procedimiento, sin historial y sin variación por sucursal — se ve en que el
formulario de edición los muestra una sola vez, fuera de la tabla "Precios por sucursal". Mismo
criterio que `duration_minutes` o `active`: atributos directos de la fila del servicio.

**AUREA no tenía (y sigue sin tener) un caso de uso genérico "editar servicio".** Al revisar
`application/catalog.ts` no existe ningún `updateService`: solo `createService`, `setPrice` (solo
precio) y habilitar/deshabilitar por sucursal. Esta historia no agrega edición genérica de nombre,
código, categoría o duración — eso es deuda aparte, no pedida acá (ver `pendientes.md`). Agrega un
caso de uso acotado, `updateServiceCosts`, que solo toca los cuatro campos de esta historia, igual
que `setPrice` solo toca el precio.

**Validación**: los dos campos `$` no pueden ser negativos (mismo criterio que cualquier importe
en el dominio). Los dos campos `%` van de `0` a `100` inclusive — SIAP no mostró qué pasa con un
porcentaje fuera de ese rango (nunca se cargó un valor así en los datos reales), así que se elige
el límite obvio de un porcentaje y se documenta como supuesto.

## Supuestos

- Los cuatro campos son únicos por procedimiento: no versionados, no por sucursal (ver arriba).
- Rango `0–100` para los campos porcentuales — SIAP no lo mostró explícitamente, es el límite
  natural de un porcentaje (no relevado con un valor fuera de rango en la instancia real).
- No se agrega cálculo ni campo de "margen": SIAP no lo tiene en esta pantalla, construirlo sería
  inventar un requisito.
- "Ventas sugeridas" (upselling/cross-selling) queda fuera: no es parte de "costos y comisiones",
  es una recomendación de tratamientos relacionados, otro requisito distinto.
- No se agrega edición genérica de servicio (nombre/código/categoría/duración): esta historia solo
  cubre los cuatro campos de costos y comisiones, igual que `setPrice` solo cubre el precio.

## Gherkin

```gherkin
Escenario: crear un procedimiento con costos y comisiones
  Cuando se crea un procedimiento indicando costo profesional fijo, costo profesional porcentual,
    comisión por importe y comisión porcentual
  Entonces el procedimiento queda creado con esos cuatro valores

Escenario: un procedimiento nuevo sin costos declarados queda en cero
  Cuando se crea un procedimiento sin indicar ningún campo de costos ni comisiones
  Entonces los cuatro campos quedan en cero, no en nulo

Escenario: actualizar los costos y comisiones de un procedimiento existente
  Dado un procedimiento ya creado
  Cuando se actualizan sus costos y comisiones
  Entonces el procedimiento queda con los valores nuevos y la auditoría registra el cambio

Escenario: un importe negativo se rechaza
  Cuando se intenta fijar un costo profesional fijo o una comisión por importe negativos
  Entonces se rechaza sin modificar el procedimiento

Escenario: un porcentaje fuera de 0–100 se rechaza
  Cuando se intenta fijar un costo profesional porcentual o una comisión porcentual fuera de
    0–100
  Entonces se rechaza sin modificar el procedimiento
```

## Qué se construye

- **Migración** `packages/modules/catalog/migrations/0012-costos-y-comisiones.sql`: cuatro
  columnas nuevas en `catalog.service` (`cost_professional_fixed_minor bigint NOT NULL DEFAULT 0`,
  `cost_professional_percent numeric(5,2) NOT NULL DEFAULT 0`,
  `commission_fixed_minor bigint NOT NULL DEFAULT 0`,
  `commission_percent numeric(5,2) NOT NULL DEFAULT 0`), con `CHECK` de no-negativo para los
  montos y `CHECK (... BETWEEN 0 AND 100)` para los porcentajes.
- **`packages/modules/catalog/src/domain/catalog.ts`**: `ServiceCostsInput` y
  `assertServiceCostsInput` (valida los cuatro campos, ver reglas arriba).
- **`packages/modules/catalog/src/application/catalog.ts`**: `createService` acepta los cuatro
  campos opcionales (default `0`); nueva función `updateServiceCosts(context, { serviceId, ... })`
  que actualiza los cuatro campos y registra auditoría (`record`, `entityType: "catalog.service"`).
  `listServices` devuelve los cuatro campos por servicio.
- **Rutas**: `POST /v1/catalog/services` acepta los cuatro campos opcionales en el body; nueva
  ruta `PATCH /v1/catalog/services/:id/costs` (permiso `catalog.service.write`, el mismo que
  crear).
- **`apps/web/src/paginas/Tratamientos.tsx`**: cuatro campos nuevos en "Nuevo tratamiento" y una
  fila de edición de costos/comisiones por tratamiento existente, con los mismos textos de ayuda
  que SIAP.

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/catalog/src/domain/catalog.test.ts
node_modules/.bin/vitest run apps/api/src/catalog.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] Crear un procedimiento con los cuatro campos de costos/comisiones los persiste
      correctamente; sin indicarlos, quedan en cero.
- [x] `updateServiceCosts` actualiza los cuatro campos de un procedimiento existente y queda
      registrado en la auditoría.
- [x] Un importe negativo (costo fijo o comisión fija) se rechaza sin modificar nada.
- [x] Un porcentaje fuera de `0–100` (costo porcentual o comisión porcentual) se rechaza sin
      modificar nada.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Cálculo o campo de "margen": SIAP no lo tiene en esta pantalla.
- "Ventas sugeridas" (upselling/cross-selling): otro requisito, no relevado acá.
- Edición genérica de servicio (nombre, código, categoría, duración): deuda aparte, no pedida por
  esta historia.
- Reportes de rentabilidad que usen estos campos (p. ej. "cuánto costó esta sesión"): esta
  historia solo guarda el dato, no lo consume todavía.
