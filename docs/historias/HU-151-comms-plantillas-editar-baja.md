# HU-151 · Edición general y baja de una plantilla de comunicación

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | COM       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`packages/modules/comms/src/interface/routes.ts` tenía alta de plantilla
(`POST /v1/comms/templates`) y listado (`GET /v1/comms/templates`), pero ningún camino para
corregir el `subject`, el `body` o el `kind` de una plantilla ya creada, ni para dejar de usarla
sin borrarla. Un error de redacción en el texto que se manda por WhatsApp o email quedaba sin
forma de corregirse salvo tocando la base a mano, y una plantilla descontinuada (una promoción
vencida, por ejemplo) seguía disponible para `enqueueMessage` para siempre — encontrado durante
auditoría de calidad, no es parte de los 257 requisitos de paridad SIAP de
`docs/cobertura-requisitos.md`.

## Decisión de diseño

**Un solo endpoint, el body decide el caso** — mismo patrón que
`PATCH /v1/catalog/services/:id` (HU-150) y `PATCH /v1/scheduling/professionals/:id`
(RRH-01/RRH-08): si el body trae `active` (booleano), es alta/baja; si no, es edición general.
Mismo criterio en todo el sistema para "edición o estado, un solo PATCH".

**Qué se puede editar acá y qué no.** `kind`, `subject` y `body` — no `code` ni `channel`. Ese par
es la clave de identidad de la plantilla: `comms.template` tiene
`UNIQUE (tenant_id, code, channel)`, y `enqueueMessage` la busca exactamente por esa clave
(`WHERE code = $1 AND channel = $2 AND active`). Cambiarla por `PATCH` rompería cualquier
automatización o integración que ya la referencia por `code`, igual razón por la que
`catalog.updateService` no deja editar `code`. Todos los campos de edición son opcionales — se
valida y se pisa solo lo que se manda, igual criterio que `updateService`.

**La baja no borra.** `comms.template.active` ya existía en la tabla desde `0015-comms.sql` (con
default `true`, pero sin ningún endpoint de escritura que lo tocara); no hizo falta migración
nueva. `listTemplates` ya filtraba `WHERE active` sin parámetro para verlas igual — se le agrega
`includeInactive`, mismo criterio que `catalog.listServices` (HU-150). Una plantilla dada de baja
deja de ser encontrada por `enqueueMessage` (que ya filtraba por `active`), así que un mensaje que
la referencie por `code` falla con `404` en vez de mandarse con contenido descontinuado — a
diferencia de dar de baja un servicio del catálogo, acá sí hay un efecto hacia adelante, pero es el
efecto esperado: la plantilla deja de poder usarse para mensajes nuevos.

**Mismo permiso que el resto de las mutaciones de la plantilla.** `comms.template.write` (el mismo
que ya exigía `POST /v1/comms/templates`), sin permiso nuevo: editar contenido y dar de baja una
plantilla son la misma clase de acción que crearla.

**Auditoría.** El módulo `comms` no usaba `@aurea/module-audit` hasta ahora (ninguna de sus
mutaciones existentes la registraba). Se agrega la dependencia — ya la usan `catalog`, `crm`,
`finance`, `platform`, etc., sin crear un ciclo nuevo (`module-audit` solo depende de `db`,
`kernel` e `iam`).

## Supuestos

- `subject: null` quita el asunto de la plantilla (lo deja sin asunto, válido para canales sin
  asunto como `sms`/`whatsapp`); omitir el campo lo deja como estaba. Mismo criterio de "solo se
  toca lo que se manda" que `catalog.updateService` con `categoryId`.
- No se agrega auditoría de aislamiento de tenant nueva: `updateTemplate` y `changeTemplateStatus`
  usan `withTenantTx` como el resto del módulo, ya cubierto por `check-rls`.
- `code` y `channel` quedan fuera de lo editable por `PATCH .../:id`: no hay hoy una pantalla que
  pida renombrar una plantilla ya referenciada por automatizaciones o integraciones (regla de
  `AGENTS.md`, "no abstraer sin un segundo caso de uso"); si aparece esa necesidad, es una historia
  aparte que decida cómo migrar las referencias existentes.

## Gherkin

```gherkin
Escenario: se corrige el contenido de una plantilla
  Dado una plantilla cargada con un error de redacción
  Cuando se edita su subject y body con PATCH /v1/comms/templates/:id
  Entonces el listado muestra los valores corregidos
  Y la bitácora registra el cambio

Escenario: se da de baja una plantilla sin borrarla
  Dado una plantilla activa
  Cuando se manda PATCH /v1/comms/templates/:id con { active: false }
  Entonces deja de aparecer en el listado por defecto
  Pero sigue visible con includeInactive=true
  Y un mensaje nuevo que la referencie por code falla con 404
  Y se puede reactivar mandando { active: true }
```

## Qué se construyó

- **`packages/modules/comms/src/application/message.ts`**: `updateTemplate` (edita
  `kind`/`subject`/`body`, audita `comms.template.updated`) y `changeTemplateStatus` (alterna
  `active`, audita `comms.template.status.changed`). Ambas responden `NOT_FOUND` si la plantilla
  no existe. `listTemplates` ahora acepta `includeInactive`, mismo criterio que
  `catalog.listServices`.
- **`packages/modules/comms/src/interface/routes.ts`**: `PATCH /v1/comms/templates/:id`, con
  `requirePermission("comms.template.write")` — mismo despacho por `active` que
  `catalog.service/:id` y `scheduling.professionals/:id`. `GET /v1/comms/templates` acepta
  `?includeInactive=true`.
- **`packages/modules/comms/index.ts`**: exporta `updateTemplate` y `changeTemplateStatus`.
- **`packages/modules/comms/package.json`**: agrega `@aurea/module-audit` como dependencia.
- **`apps/api/src/comms.test.ts`**: 7 pruebas nuevas en `describe("edición y baja de plantilla
  (HU-151)")`.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/comms.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `PATCH /v1/comms/templates/:id` edita `kind`/`subject`/`body`, solo los campos enviados, y
      lo audita como `comms.template.updated`.
- [x] Rechaza un `body` vacío (solo espacios) sin modificar la plantilla.
- [x] Rechaza un body de la petición sin ningún campo reconocido (`400`, "nada para cambiar").
- [x] Responde `404` al editar o dar de baja una plantilla inexistente.
- [x] `PATCH .../:id` con `{ active: false }` saca la plantilla del listado por defecto; sigue
      visible con `includeInactive=true`; un mensaje nuevo que la referencie por `code` responde
      `404`; se puede reactivar con `{ active: true }`. Audita `comms.template.status.changed`.
- [x] Sin permiso `comms.template.write`, responde `403`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms` entre
      `port.ts`/`twilio-adapter.ts`/`sendgrid-adapter.ts`, preexistente a esta historia).

## Fuera de alcance

- No se agrega un permiso nuevo para esta edición: se reutiliza `comms.template.write`, igual que
  la creación de plantillas.
- No se permite editar `code` ni `channel` por este endpoint (ver Supuestos).
- No se versiona la edición de contenido, igual criterio que `catalog.updateService` (HU-150) con
  nombre/duración.
