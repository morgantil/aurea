# HU-124 · Alta y baja de sucursales desde la consola del negocio (ORG-01/ORG-02)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | ORG   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

Pablo Renzo pidió priorizar, tomando SIAP como referencia, entre otros puntos la posibilidad de
tener varias sucursales por negocio. `ORG-01` (entidad legal) y `ORG-02` (sucursal) ya están
especificados en el análisis funcional y el backend los tiene completos desde antes
(`createLegalEntity`, `createBranch`, `deactivateBranch`, `listBranches`, `listLegalEntities` en
`packages/modules/org`) — lo que nunca se construyó es la pantalla. Hoy cada negocio nace con
**una sola sucursal** (la que crea `provisionOrg` al alta) y no hay forma de agregar una segunda
desde la interfaz.

Al revisar `deactivateBranch` para esta historia se encontró además que el criterio de aceptación
de `ORG-02` — "desactivar una sucursal con turnos futuros exige resolverlos antes" — **nunca se
cumplió**: `countBranchData` solo cuenta `app.branch_hours`, con un comentario ya desactualizado
("con el esquema actual no hay tablas de datos todavía") que dejó de ser cierto en cuanto existió
`scheduling.appointment`. Es un bug de una funcionalidad ya dada por construida (regla 12 de
`AGENTS.md`: la deuda se paga escribiéndola), no un requisito nuevo, y esta historia lo corrige
junto con la pantalla.

## Decisión de diseño

**Dónde va la pantalla**: dentro de `Ajustes.tsx`, al final, como una sección nueva "Sucursales del
negocio" separada de los ajustes por clave que ya muestra la pantalla. Evita tocar el array fijo de
`VISTAS` y el menú (`Marco.tsx`) por una pantalla que un negocio chico puede no necesitar nunca; si
en el futuro crece, se puede separar a su propia vista sin romper nada.

**Entidad legal**: todo negocio ya tiene una desde el alta (`provisionOrg`), así que el caso
general es elegirla de una lista de una sola opción. Se contempla crear una segunda (`ORG-01`
permite más de una) con un formulario mínimo (razón social, identificador fiscal, condición
impositiva) solo si el responsable lo pide explícitamente, para no forzar un paso extra al caso
común.

**El guardia de turnos futuros**: `org` no tiene ni debe tener acceso directo a
`scheduling.appointment` (una sola puerta por módulo). Se agrega
`hasFutureAppointments(context, branchId)` a la API pública de `@aurea/module-scheduling`
(`scheduling/index.ts`), y `org` lo consume como ya hace `finance` y `platform` con otros módulos.
No hay dependencia circular: `scheduling` depende de `crm`+`iam`, `org` de `billing`+`iam` — ninguno
depende hoy del otro.

**Qué cuenta como "turno futuro"**: `starts_at > now()` y `status` en
`('scheduled', 'confirmed', 'in_room')` — un turno `cancelled`, `no_show`, `rescheduled` o ya
`attended` no bloquea la baja.

## Gherkin

```gherkin
Escenario: crear una sucursal nueva la deja disponible
  Dado un negocio con su entidad legal ya existente
  Cuando se crea una sucursal con nombre, zona horaria IANA válida y esa entidad legal
  Entonces aparece en `GET /v1/org/branches` y en el selector de sucursal del Panel

Escenario: zona horaria inválida se rechaza
  Cuando se intenta crear una sucursal con una zona horaria que no es un identificador IANA válido
  Entonces se rechaza con un error de validación, sin crear nada

Escenario: desactivar una sucursal sin turnos futuros
  Dado una sucursal sin turnos con `starts_at` futuro y estado activo
  Cuando se la desactiva
  Entonces queda inactiva y desaparece del selector de sucursal activa

Escenario: desactivar una sucursal con turnos futuros se rechaza
  Dado una sucursal con al menos un turno `scheduled` o `confirmed` con `starts_at` futuro
  Cuando se intenta desactivar
  Entonces se rechaza con un mensaje que indica reagendar o cancelar esos turnos primero, y la
  sucursal sigue activa

Escenario: un turno cancelado o ya atendido no bloquea la baja
  Dado una sucursal cuyo único turno futuro está `cancelled`
  Cuando se la desactiva
  Entonces se desactiva sin problema
```

## Qué se construye

- **`packages/modules/scheduling/src/application/appointment.ts`**: `hasFutureAppointments(context,
  branchId)`, exportada desde `scheduling/index.ts`.
- **`packages/modules/org/src/application/org.ts`**: `deactivateBranch` (camino sin `hard`) llama a
  `hasFutureAppointments` antes de desactivar y lanza `DomainError` si hay alguno; se actualiza el
  comentario desactualizado de `countBranchData`.
- **`packages/modules/org/package.json`**: nueva dependencia de workspace a
  `@aurea/module-scheduling`.
- **`apps/web/src/api.ts`**: `entidadesLegales`, `crearEntidadLegal`, `crearSucursal`,
  `desactivarSucursal` (wrappers sobre los endpoints ya existentes).
- **`apps/web/src/paginas/Ajustes.tsx`**: sección "Sucursales del negocio" — lista de sucursales con
  su estado y botón "Desactivar"; formulario de alta (nombre, entidad legal, zona horaria,
  dirección y punto fiscal opcionales); formulario de alta de entidad legal, oculto salvo que se
  pida explícitamente.
- **`apps/web/src/App.tsx`**: la carga de sucursales se extrae a una función reusable; se pasa un
  callback a `Ajustes` para refrescar el selector del Panel después de crear o desactivar una.

## Supuestos

- No hay pantalla de edición de una sucursal ya creada (nombre, dirección, zona horaria) en esta
  historia — el análisis no fija un criterio de aceptación para editar, solo para crear y
  desactivar. Si hace falta, es una historia aparte.
- No se construye agrupación de sucursales (`ORG-08`, _Could_) ni vista consolidada (`ORG-10`,
  _Should_) — quedan fuera, ya estaban marcadas como pendientes en `docs/cobertura-requisitos.md`.
- No hay suite de pruebas automatizadas de frontend en este repo (ningún `apps/web` tiene
  `*.test.*` hoy): la verificación de la pantalla es manual/visual, mismo criterio ya usado en
  `HU-123` y las correcciones de `Admin.tsx` de esta misma sesión.

## Cómo verificar

```bash
pnpm --filter module-scheduling test
pnpm --filter module-org test
pnpm --filter api test -- --run org
pnpm verify
```

Frontend: build local + navegación manual de la sección nueva en `Ajustes`, confirmando que una
sucursal creada aparece en el selector del Panel y que desactivar una con un turno futuro agendado
se rechaza con el mensaje esperado.

## Criterios de aceptación

- [x] Crear una sucursal con datos válidos la deja activa y visible en `GET /v1/org/branches` y en
      el selector del Panel.
- [x] Zona horaria inválida se rechaza sin crear nada.
- [x] Desactivar una sucursal sin turnos futuros la saca del selector.
- [x] Desactivar una sucursal con un turno futuro `scheduled`/`confirmed`/`in_room` se rechaza.
- [x] Un turno futuro `cancelled`/`no_show`/`rescheduled`/`attended` no bloquea la baja.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver estado.md).

## Fuera de alcance

- Edición de una sucursal ya creada.
- Agrupación de sucursales (`ORG-08`) y vista consolidada multi-sucursal (`ORG-10`).
- Consultorios/recursos físicos por sucursal (`ORG-07`): ya tiene su propio módulo construido
  (`scheduling` resources); no es parte de esta historia.
