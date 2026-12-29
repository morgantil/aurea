# HU-157 · Feature flags desde el panel (PLT-07)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

Encontrado durante auditoría del panel de administración: `createFeatureFlags().isEnabled` (el
cliente que consultan los módulos de negocio para preguntar si un flag está prendido) y
`setFlag` ya existían, pero sin pantalla ni, al revisar de cerca, sin un camino para **leer** lo
que hay cargado — no es parte de los 257 requisitos de paridad SIAP de
`docs/cobertura-requisitos.md`.

## Decisión de diseño

**La API real no estaba tan terminada como parecía.** Dos huecos, los dos corregidos acá porque
sin ellos el panel no se puede construir honestamente:

1. **No existía `GET /v1/platform/flags`.** Solo había `POST` (crear/pisar) — no había forma de
   listar los flags existentes, ni para el panel ni para nadie. Se agregó `listFlags` (lee
   `platform.feature_flag` completa, ordenada por clave y alcance) y
   `GET /v1/platform/flags`, mismo `requireOperator` que el resto de las rutas de plataforma.
2. **`setFlag` insertaba sin `ON CONFLICT`.** `feature_flag_key_tenant_idx` es único por
   `(key, tenant_id)`; volver a setear el mismo flag (lo que el panel necesita para poder
   "editar" uno ya creado) violaba esa unicidad y tiraba un error de Postgres sin traducir, en vez
   de actualizarlo. Se cambió a `ON CONFLICT ... DO UPDATE SET enabled`. No había ninguna prueba
   que lo cubriera antes de esta historia — se agregó una.

**El panel trata "crear" y "editar" como la misma operación**, igual que la API: no hay un botón
separado de "editar flag", el botón "Activar"/"Desactivar" de la tabla llama al mismo
`POST /v1/platform/flags` con el valor invertido. Coincide con que la API ya es un upsert, ahora
de verdad.

**Alcance con un `<select>` de centros ya cargados**, no un campo de texto libre para el
`tenantId`: evita que alguien tipee un UUID a mano y se equivoque de negocio. El alcance "Global"
es la opción por defecto.

## Supuestos

- `createFeatureFlags().isEnabled` ya resolvía la precedencia "flag de negocio gana sobre flag
  global" con `ORDER BY tenant_id NULLS LAST LIMIT 1`; no se tocó esa función, solo el `INSERT`
  de `setFlag` que ahora no puede dejar dos filas del mismo `(key, tenant_id)`.
- Sin permiso nuevo: mismo `requireOperator` binario que toda ruta de plataforma.

## Gherkin

```gherkin
Escenario: se crea un flag global y aparece en el listado
  Dado un operador autenticado
  Cuando crea un flag sin elegir negocio
  Entonces el panel lo lista con alcance "Global"

Escenario: un flag de negocio no pisa al global del mismo nombre
  Dado un flag global ya creado
  Cuando se crea otro con la misma clave pero para un negocio puntual
  Entonces el listado muestra las dos filas por separado

Escenario: volver a guardar el mismo flag lo actualiza, no lo duplica
  Dado un flag global ya creado
  Cuando se vuelve a crear con la misma clave y otro valor
  Entonces el listado sigue mostrando una sola fila, con el valor nuevo
```

## Qué se construyó

- **`packages/modules/platform/src/application/modules.ts`**: `listFlags` (nuevo) y `setFlag`
  corregido a `INSERT ... ON CONFLICT (key, COALESCE(tenant_id, uuid cero)) DO UPDATE`.
- **`packages/modules/platform/index.ts`**: exporta `listFlags` y `FeatureFlagRow`.
- **`packages/modules/platform/src/interface/routes.ts`**: `GET /v1/platform/flags`.
- **`apps/api/src/platform.test.ts`**: 4 pruebas nuevas (`describe("feature flags desde el panel
  (PLT-07, HU-157)")`).
- **`apps/web/src/admin/api-admin.ts`**: `flags`, `crearFlag`.
- **`apps/web/src/admin/Admin.tsx`**: sección "Feature flags" (tabla + alternar) y `FormaFlag`
  (crear/editar con clave, alcance y valor).

## Cómo verificar

```bash
pnpm infra:up && pnpm db:migrate
node_modules/.bin/vitest run apps/api/src/platform.test.ts
pnpm verify
```

Manual: entrar a la consola, crear un flag global, crear uno con el mismo nombre para un negocio
puntual, confirmar que aparecen separados, y volver a guardar el global con otro valor para
confirmar que no se duplica.

## Criterios de aceptación

- [x] `GET /v1/platform/flags` lista todos los flags, globales y por negocio; rechaza sin token.
- [x] `POST /v1/platform/flags` actualiza un flag existente del mismo `(key, tenantId)` en vez de
      fallar por duplicado.
- [x] El panel muestra la lista real, permite alternar cada uno y crear uno nuevo con alcance
      global o de un negocio puntual.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Borrar un flag (ni la API ni el panel lo ofrecen; desactivarlo es la vía equivalente sin perder
  el historial de que existió).
- Un catálogo cerrado de claves válidas: cualquier texto que cumpla el patrón es una clave válida,
  igual que hoy — no hay registro central de "qué flags conoce el código".
