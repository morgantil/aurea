# HU-150 · Edición general y baja de un procedimiento del catálogo

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CAT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`packages/modules/catalog/src/interface/routes.ts` tenía alta de procedimiento
(`POST /v1/catalog/services`), edición de precio (`POST .../prices`), edición de costos y
comisiones (`PATCH .../costs`) y disponibilidad por sucursal (`POST`/`DELETE .../branches`), pero
ningún camino para corregir el nombre o la duración de un procedimiento ya creado, ni para dejar
de ofrecerlo sin borrarlo. Un error de carga ("Limpiesa facial", 45 minutos cuando son 30) quedaba
sin forma de corregirse salvo tocando la base a mano, y un procedimiento descontinuado seguía
apareciendo en el catálogo para siempre — encontrado durante auditoría de calidad, no es parte de
los 257 requisitos de paridad SIAP de `docs/cobertura-requisitos.md`.

## Decisión de diseño

**Un solo endpoint, el body decide el caso** — mismo patrón que
`PATCH /v1/scheduling/professionals/:id` (RRH-01/RRH-08): si el body trae `active` (booleano), es
alta/baja; si no, es edición de los datos generales. Evita duplicar la ruta y mantiene el mismo
criterio en todo el sistema para "edición o estado, un solo PATCH".

**Qué se puede editar acá y qué no.** `name`, `durationMinutes` y `categoryId` — los mismos campos
editables de `createService` menos lo que ya tiene su propia pantalla: `code` (identifica al
servicio en integraciones y reportes, no se renombra), precio (`POST .../prices`, versionado),
costos y comisiones (`PATCH .../costs`) y sucursales (`POST`/`DELETE .../branches`). Todos los
campos de edición son opcionales — se valida y se pisa solo lo que se manda, igual criterio que
`updateProfessional`.

**La baja no borra ni versiona.** Igual que `catalog.service.active` ya existía en la tabla desde
`0008-catalog.sql` (sin usar por ningún endpoint de escritura hasta ahora, solo lo leía
`listServices`), no hizo falta migración nueva. A diferencia de
`scheduling.changeProfessionalStatus` (que desvincula turnos futuros del profesional dado de
baja), dar de baja un servicio **no** toca turnos ya agendados: un turno ya tiene su precio y
duración resueltos al crearse, no depende de que el servicio siga activo en el catálogo el día de
la cita.

**Mismo permiso que el resto de las mutaciones del servicio.** `catalog.service.write`
("Crear y editar servicios" — ya cubría conceptualmente esto desde que se declaró en `HU-130`), sin
permiso nuevo: editar nombre/duración y dar de baja un servicio son la misma clase de acción que
crearlo.

## Supuestos

- `categoryId: null` quita la categoría del servicio (lo deja sin categorizar); omitir el campo lo
  deja como estaba. Mismo criterio de "solo se toca lo que se manda" que el resto del módulo.
- No se agrega auditoría de aislamiento de tenant nueva: `updateService` y `changeServiceStatus`
  usan `withTenantTx` como el resto del módulo, ya cubierto por `check-rls`.

## Gherkin

```gherkin
Escenario: se corrige el nombre y la duración de un procedimiento
  Dado un procedimiento cargado con un error de tipeo
  Cuando se edita su nombre y duración con PATCH /v1/catalog/services/:id
  Entonces el listado muestra los valores corregidos
  Y la bitácora registra el cambio

Escenario: se da de baja un procedimiento sin borrarlo
  Dado un procedimiento activo
  Cuando se manda PATCH /v1/catalog/services/:id con { active: false }
  Entonces deja de aparecer en el listado por defecto
  Pero sigue visible con includeInactive=true
  Y se puede reactivar mandando { active: true }
```

## Qué se construyó

- **`packages/modules/catalog/src/domain/catalog.ts`**: `ServiceEditInput` y
  `assertServiceEditInput` — validación parcial (solo lo que se manda) de `name` y
  `durationMinutes`, mismas reglas que `assertServiceInput` sin `code`.
- **`packages/modules/catalog/src/application/catalog.ts`**: `updateService` (edita
  `name`/`durationMinutes`/`categoryId`, audita `catalog.service.updated`) y
  `changeServiceStatus` (alterna `active`, audita `catalog.service.status.changed`). Ambas
  responden `NOT_FOUND` si el servicio no existe.
- **`packages/modules/catalog/src/interface/routes.ts`**: `PATCH /v1/catalog/services/:id`, con
  `requirePermission("catalog.service.write")` — mismo despacho por `active` que
  `scheduling.professionals/:id`.
- **`packages/modules/catalog/index.ts`**: exporta `updateService`, `changeServiceStatus`,
  `ServiceEditInput`, `assertServiceEditInput`.
- **`apps/api/src/catalog.test.ts`**: 7 pruebas nuevas en `describe("edición y baja de
  procedimiento (HU-150)")`.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/catalog.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `PATCH /v1/catalog/services/:id` edita `name`/`durationMinutes`/`categoryId`, solo los
      campos enviados, y lo audita como `catalog.service.updated`.
- [x] Rechaza una duración inválida (`<= 0` o `> 1440`) sin modificar el procedimiento.
- [x] Rechaza un body sin ningún campo reconocido (`400`, "nada para cambiar").
- [x] Responde `404` al editar o dar de baja un procedimiento inexistente.
- [x] `PATCH .../:id` con `{ active: false }` saca el servicio del listado por defecto; sigue
      visible con `includeInactive=true`; se puede reactivar con `{ active: true }`. Audita
      `catalog.service.status.changed`.
- [x] Sin permiso `catalog.service.write`, responde `403`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- No se agrega un permiso nuevo para esta edición: se reutiliza `catalog.service.write`, igual
  que el resto de las mutaciones del servicio.
- No se versiona la edición de nombre/duración (a diferencia del precio): mismo criterio que
  costos y comisiones (`HU-130`), que tampoco se versionan.
