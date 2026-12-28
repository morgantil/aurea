# HU-127 · País y moneda base del negocio (FIN-16, preparación de arquitectura)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | ORG / FIN |
| **Prioridad** | Must      |
| **Estado**    | lista     |

## Propósito

Último punto de la cola de Pablo Renzo, después de sucursales (`HU-124`), tratamientos (`HU-125`)
y lotes/vencimientos (`HU-126`): multi-país y multi-moneda. `FIN-16` especifica muy poco
("operaciones en moneda distinta a la del negocio, con cotización versionada por fecha") y no
hay ninguna especificación de "país" a nivel negocio — hoy "país" solo existe como campo de un
feriado (`app.holiday.country`, default `"AR"`) y la dirección de un paciente.

La meta declarada del proyecto es vender AUREA en otros países, así que moneda base configurable
y país configurable están acoplados, no son dos historias independientes. Esta historia resuelve
la base de esa arquitectura — país y moneda del negocio como configuración real, y cero
hardcodeos de `"ARS"` en la capa de interfaz — dejando explícitamente fuera las reglas
impositivas y de facturación por país (otra historia, cuando se definan con Pablo).

**Alcance acordado con el usuario** (no inventado, confirmado antes de escribir esta historia):
solo Argentina/ARS es una opción válida hoy; el campo queda preparado para agregar un segundo país
después sin tocar arquitectura. Se reemplazan los hardcodeos de `"ARS"` ya existentes aunque el
valor resultante hoy sea idéntico — pedido explícito del usuario, ahora regla de proyecto en
`AGENTS.md` ("Nada de hardcodear configuración de negocio").

## Decisión de diseño

**Dónde vive la configuración**: en `app.setting` (mecanismo de configuración en cascada que ya
existe en `org`, usado hoy por `agenda.slot_minutes` y similares), con alcance `tenant` — dos
claves nuevas, `org.country` y `finance.currency`. No hace falta tabla nueva.

**Validación**: nueva función de dominio `assertSettingValue(key, value)` en `org`, que para esas
dos claves puntuales valida contra una lista chica (`AR` / `ARS`, hoy la única opción); el resto de
las claves no se valida (mismo comportamiento que hoy). Agregar un segundo país es extender esa
lista, nada más.

**Cómo llega la moneda a cada ruta sin ciclos entre módulos**: `catalog`, `finance`, `payments`,
`billing`, `inventory`, `sales` y `scheduling` hoy hardcodean `parse(monto, "ARS")` en su capa de
interfaz. Hacer que cada uno importe `org` directamente para resolver la moneda cerraría un ciclo
en dos casos (`org` ya depende de `scheduling` desde `HU-124` y de `billing` desde antes). El
proyecto ya tiene el patrón para esto — el `preHandler` de `apps/api/src/server.ts` que resuelve
`billing.assertCanAdd` para `iam` sin crear ese mismo tipo de ciclo. Se agrega un `preHandler` más
ahí: resuelve `finance.currency` vía `org.resolveSettings` una vez por request autenticado y lo
deja en `request.headers["x-tenant-currency"]` (default `"ARS"` si no está seteado o el tenant
aún no existe) — el mismo mecanismo ya usado para `x-user-id`. Cada módulo deja de hardcodear
`"ARS"` y usa un helper nuevo, `monedaDelTenant(request.headers)`, agregado a `@aurea/kernel`
(paquete del que todos ya dependen, sin import de Fastify: recibe el objeto de headers, no el
`request` completo).

**Qué no se toca**: los defaults de función pura que ya existían (`parse(x, currency = "ARS")`,
`patientAccountCode(id, currency = "ARS")`, etc. en las capas de dominio/aplicación) no son el
problema — ya aceptan una moneda explícita si se las pasan. El problema era que la capa de
interfaz nunca la pasaba; eso es lo que se corrige acá.

**Costo**: una consulta más por request autenticado (mismo patrón que ya pagan el guardián de
sesión y el de TOTP). No se agrega caché: no hay una medición que la justifique todavía (regla de
"medir antes de optimizar").

## Gherkin

```gherkin
Escenario: un negocio nuevo ve Argentina y ARS como su configuración
  Dado un negocio recién creado, sin configuración explícita de país ni moneda
  Cuando se consulta `GET /v1/org/settings?keys=org.country,finance.currency`
  Entonces responde país "AR" y moneda "ARS" con origen "unset" (valor de fábrica)

Escenario: país y moneda se pueden fijar explícitamente
  Cuando se guarda `org.country=AR` y `finance.currency=ARS` a nivel negocio
  Entonces quedan con origen "tenant"

Escenario: un valor no soportado se rechaza
  Cuando se intenta guardar `finance.currency=USD` (no habilitado todavía)
  Entonces se rechaza con un error de validación, sin guardar nada

Escenario: un monto se registra en la moneda del negocio, no en un literal
  Dado un negocio con `finance.currency` sin configurar (equivale a "ARS")
  Cuando se crea un pago, un producto o un servicio con un monto
  Entonces el monto se guarda con moneda "ARS", resuelta desde la configuración del negocio, no
  desde un literal en la ruta
```

## Qué se construye

- **`packages/modules/org/migrations`**: ninguna — `app.setting` ya existe.
- **`packages/modules/org/src/domain/org.ts`**: `assertSettingValue(key, value)` — valida
  `org.country`/`finance.currency` contra la lista soportada hoy (`AR`/`ARS`); se llama desde
  `setSetting`.
- **`packages/kernel/src/...`**: `monedaDelTenant(headers)` — lee `x-tenant-currency` de un
  objeto de headers, default `"ARS"`.
- **`apps/api/src/server.ts`**: nuevo `preHandler` que resuelve `finance.currency` vía
  `org.resolveSettings` y lo deja en `request.headers["x-tenant-currency"]`.
- **Reemplazo de los ~18 call-sites `parse(x, "ARS")`** en la capa de interfaz de `inventory`,
  `sales`, `catalog`, `finance`, `payments`, `billing` y `scheduling` por
  `parse(x, monedaDelTenant(request.headers))`.
- **`apps/web/src/api-ajustes.ts`** / **`apps/web/src/paginas/Ajustes.tsx`**: sección nueva
  "País y moneda del negocio" (alcance tenant, no por sucursal, por eso separada del listado de
  `CLAVES` que es todo branch-scoped) — dos selects con una sola opción habilitada hoy
  (Argentina / Peso argentino), mismo mecanismo de guardado que el resto de los ajustes.

## Supuestos

- País y moneda son por negocio entero, no por sucursal (una sucursal no puede tener una moneda
  distinta a la del negocio) — no se expone override por sucursal en la interfaz, aunque
  `app.setting` lo soportaría genéricamente.
- Reglas impositivas y de facturación por país (`taxCondition`, tipos de comprobante, etc.) quedan
  explícitamente fuera — decisión confirmada con el usuario, no inventada.
- Sin caché del valor resuelto por request: si se mide que el costo importa, es una historia
  aparte.
- No hay suite de pruebas de frontend en el repo — verificación manual/visual, mismo criterio que
  las historias anteriores de esta tanda.

## Cómo verificar

```bash
pnpm --filter module-org test
pnpm --filter kernel test
pnpm --filter api test
pnpm verify
```

Frontend: build local + navegación manual de la sección nueva en Ajustes — ver el valor por
defecto (AR/ARS, origen "valor por defecto"), guardarlo explícitamente, confirmar que un valor no
soportado se rechaza con mensaje claro.

## Criterios de aceptación

- [x] `org.country` y `finance.currency` se pueden leer y guardar a nivel negocio vía
      `/v1/org/settings`, con Argentina/ARS como único valor válido hoy.
- [x] Un valor no soportado para esas dos claves se rechaza sin guardar nada.
- [x] Ningún call-site de interfaz hardcodea `"ARS"`: todos resuelven la moneda del negocio vía
      `monedaDelTenant`.
- [x] Un negocio sin configuración explícita sigue operando en ARS exactamente como antes (sin
      romper nada existente).
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver estado.md).

## Fuera de alcance

- Reglas impositivas y de facturación por país (categorías impositivas tipo `taxCondition`,
  numeración de comprobantes, etc.).
- Un segundo país/moneda real habilitado (esta historia prepara la arquitectura, no lo habilita).
- Conversión de cambio/cotización entre monedas (lo que pide literalmente `FIN-16` para
  "operaciones en moneda distinta a la del negocio") — con un solo país habilitado no hay todavía
  una segunda moneda contra la cual cotizar; esa parte de `FIN-16` queda para cuando haya un
  segundo país/moneda real.
- Formateo de montos sensible a la moneda en el frontend (`pesos()` sigue asumiendo `$`
  argentino) — sin una segunda moneda real en uso, cambiarlo ahora sería la misma abstracción sin
  segundo caso de uso que se evitó en otras historias de esta tanda.
