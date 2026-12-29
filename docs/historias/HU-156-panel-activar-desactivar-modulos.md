# HU-156 · Activar y desactivar módulos de un negocio desde el panel (PLT-06)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`POST /v1/platform/tenants/:id/modules` (activar/desactivar un módulo, con validación de
dependencias) ya existía y estaba probado por `apps/api/src/platform.test.ts` desde antes de esta
historia. Lo que faltaba era la pantalla: el panel de la consola (`apps/web/src/admin`) no tenía
forma de llamarlo — encontrado durante auditoría del panel de administración, no es parte de los
257 requisitos de paridad SIAP de `docs/cobertura-requisitos.md`.

## Decisión de diseño

**Falta un catálogo que el cliente pueda leer.** `MODULE_CATALOG` (dependencias entre módulos) solo
existía como dato de dominio del módulo `platform`, sin ruta HTTP que lo expusiera — el panel no
puede armar la lista de toggles sin conocer qué módulos existen y de qué dependen. Se agregó
`GET /v1/platform/modules`, protegido igual que el resto de las rutas de plataforma
(`requireOperator`), que devuelve `{ modules: [{ key, dependsOn }] }` directo desde
`MODULE_CATALOG` — sin tabla nueva, sin duplicar el catálogo a mano en el cliente web (sería
exactamente la clase de config que después se desincroniza).

**El toggle vive en el detalle del centro.** `DetalleCentro.tsx` ya mostraba plan, soporte y
suspensión de un negocio puntual; la nueva sección "Módulos" es una tabla más en esa misma
pantalla, con el mismo patrón de carga/error/aviso que las secciones existentes. Cada fila es un
módulo del catálogo con su estado actual (activo/inactivo para ese negocio, sin distinguir
sucursal — `branchId` no se expone en el panel todavía) y un botón que alterna. Si la API rechaza
por falta de dependencias (`PRECONDITION_FAILED`), el mensaje de error de la API se muestra tal
cual, sin que la interfaz intente adivinar qué falta.

**Se reutiliza la respuesta de `GET /v1/platform/tenants/:id`.** Esa ruta ya devolvía
`{ tenant, modules }` (`modules`: claves habilitadas); el cliente lo descartaba (`detalleCentro`
solo tomaba `tenant`). Se agregó `detalleCentroCompleto` que conserva los dos campos, sin tocar la
API.

## Supuestos

- El toggle del panel activa/desactiva para todo el negocio (`branchId` por defecto, el "uuid
  cero" que ya usa `toggleModule`), no por sucursal — la API lo permite pero el panel no expone
  hoy un selector de sucursal en ningún otro lado tampoco.
- Sin permiso nuevo: `GET /v1/platform/modules` usa el mismo `requireOperator` que toda ruta de
  plataforma (no hay modelo de permisos granular para el panel de superadmin, es binario:
  operador activo o no).

## Gherkin

```gherkin
Escenario: el panel arma los toggles con el catálogo real
  Dado un operador autenticado en la consola
  Cuando abre el detalle de un centro
  Entonces ve una fila por cada módulo del catálogo con su estado actual

Escenario: activar un módulo sin sus dependencias se rechaza y se explica
  Dado un negocio sin el módulo "crm" activo
  Cuando el operador intenta activar "scheduling" (depende de "crm")
  Entonces la pantalla muestra el motivo que devolvió la API, sin romper la sesión
```

## Qué se construyó

- **`packages/modules/platform/src/interface/routes.ts`**: `GET /v1/platform/modules`, protegida
  con `requireOperator`, devuelve `MODULE_CATALOG` (ya existía en el dominio, solo faltaba la
  ruta).
- **`apps/api/src/platform.test.ts`**: 2 pruebas nuevas (catálogo visible con token, 401 sin
  token).
- **`apps/web/src/admin/api-admin.ts`**: `catalogoModulos`, `alternarModulo` y
  `detalleCentroCompleto` (reemplaza a `detalleCentro`, que descartaba `modules`).
- **`apps/web/src/admin/DetalleCentro.tsx`**: sección "Módulos" con la tabla de toggles.

## Cómo verificar

```bash
pnpm infra:up && pnpm db:migrate
node_modules/.bin/vitest run apps/api/src/platform.test.ts
pnpm verify
```

Manual: entrar a la consola (`/admin`), abrir un centro, ver la sección "Módulos", activar uno sin
dependencias cargadas y confirmar que aparece el motivo (`PRECONDITION_FAILED`) en pantalla.

## Criterios de aceptación

- [x] `GET /v1/platform/modules` devuelve el catálogo completo con sus dependencias; rechaza sin
      token con `401`.
- [x] El panel muestra una fila por módulo del catálogo con su estado real para el centro abierto.
- [x] Activar/desactivar desde el panel llama al endpoint ya existente y refleja el resultado sin
      recargar toda la pantalla.
- [x] Un rechazo por dependencias faltantes se muestra con el mensaje de la API, no un genérico.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Activar/desactivar por sucursal específica desde el panel (la API lo soporta con `branchId`; el
  panel de superadmin no tiene hoy ningún otro control por sucursal).
- Un modelo de permisos granular para el panel de superadmin (hoy es binario: operador activo).
