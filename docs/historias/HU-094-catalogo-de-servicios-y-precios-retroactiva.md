# HU-094 · Catálogo de servicios y precios (historia retroactiva)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | CAT   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Por qué esta historia es retroactiva

`CAT` nunca tuvo una `HU-###` propia — se construyó directamente sin pasar por el proceso que pide
la regla 12 de `AGENTS.md` ("ninguna funcionalidad se implementa sin su historia escrita [...] vale
también para funcionalidad ya construida: la deuda se paga escribiéndola, no declarándola
conocida"). Esta historia documenta lo que **ya existe y funciona** en producción de test, no
agrega nada nuevo. Lo que falta del requisito `CAT` queda fuera de alcance (ver abajo) y se decide
aparte, con su propia historia, si corresponde construirlo.

## Propósito

El negocio necesita un catálogo de servicios con nombre, duración y precio, para poder ofrecerlos
en la agenda y cobrarlos. El precio cambia con el tiempo (listas de precios nuevas, promociones) y
puede variar por sucursal — pero una venta vieja tiene que poder explicar con qué precio se cobró,
aunque el precio de lista haya cambiado después.

## Qué existe (verificado contra el código, no contra lo que se suponía)

- **`catalog.createService`** (`packages/modules/catalog/src/application/catalog.ts:25`): crea un
  servicio con código único por negocio, nombre, duración en minutos y categoría opcional. El
  código se valida con una expresión regular (minúsculas, números, guiones).
- **`catalog.setPrice`** (`:82`): fija el precio de un servicio desde una fecha de vigencia, para
  todo el negocio o para una sucursal puntual. **El precio no se edita, se reemplaza por una
  versión nueva** — es la regla central del dominio (`src/domain/catalog.ts`, comentario de
  cabecera). Desde `HU-084`, cada cambio queda auditado con el valor anterior y el nuevo
  (`audit.record`, `AUD-03`).
- **`catalog.priceFor`** (`:278`): resuelve el precio vigente de un servicio en una fecha dada. Si
  hay un precio de sucursal vigente, gana sobre el precio de negocio — probado explícitamente
  (`apps/api/src/catalog.test.ts:61`).
- **`catalog.listServices`** (`:179`) y **`catalog.createPackage`** (`:234`, un paquete de varios
  servicios con sus ítems, rechaza paquetes vacíos).
- Rutas: `GET /v1/catalog/services`, `POST /v1/catalog/services`, `POST
  /v1/catalog/services/:id/prices`, `POST /v1/catalog/packages`.
- Esquema (`migrations/0008-catalog.sql`): `catalog.service` (código único por negocio, nombre,
  duración, categoría, activo, versión) y `catalog.service_price` (vigencia desde una fecha,
  sucursal `0` significa "precio de negocio", usado cuando la sucursal no define uno propio).

## Gherkin (de lo ya construido)

```gherkin
Escenario: un precio de sucursal gana sobre el del negocio
  Dado un servicio con precio de negocio $X
  Y un precio de sucursal $Y vigente para la misma fecha
  Cuando se consulta el precio vigente de esa sucursal
  Entonces el precio es $Y, no $X

Escenario: un precio futuro no rige hoy
  Dado un servicio con precio vigente hoy $X
  Y un precio nuevo $Y con vigencia desde mañana
  Cuando se consulta el precio de hoy
  Entonces el precio es $X
  Cuando se consulta el precio de mañana
  Entonces el precio es $Y

Escenario: un cambio de precio queda auditado
  Cuando se fija un precio nuevo para un servicio
  Entonces queda un registro de auditoría con el precio anterior, el nuevo, quién y cuándo
```

## Cómo verificar

```bash
pnpm --filter api test -- --run catalog.test.ts
```

8 pruebas de aceptación existentes (`apps/api/src/catalog.test.ts`), ya en verde antes de esta
historia — esta historia no agrega código, solo lo documenta.

## Criterios de aceptación (de lo ya construido, ya cumplidos)

- [x] Se puede crear un servicio con código, nombre y duración.
- [x] Se puede fijar un precio con vigencia, por negocio o por sucursal.
- [x] El precio vigente se resuelve correctamente según fecha y sucursal (la de sucursal gana).
- [x] Un cambio de precio queda auditado con el valor anterior (`HU-084`).
- [x] Se puede armar un paquete de varios servicios.

## Fuera de alcance (documentado, no construido — ver `pendientes.md`)

Del requisito `CAT` original (10 puntos), lo de arriba cubre ~4. Quedan sin construir:

- **`CAT-02`** — productos vendibles (no solo servicios: cremas, insumos a la venta).
- **`CAT-06`** — actualización masiva de precios (simulación, programación, reversión). Hoy se
  cambia un precio a la vez.
- **`CAT-07`** — costo por servicio y margen. No está modelado.
- **`CAT-08`** — reglas impositivas por servicio/categoría.
- **`CAT-09`** — disponibilidad por sucursal como concepto propio (hoy la única noción de
  "sucursal" en catálogo es el precio, no si el servicio se ofrece ahí o no).
- **`CAT-10`** — categorías con permisos y reportes propios (hoy `categoryId` es un campo libre
  sin tabla ni validación propia).

Cada uno, si se decide construir, necesita su propia historia — no se agrega "de paso" a esta.
