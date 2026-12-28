# HU-148 · Paginación por cursor en los listados de mayor crecimiento (RT-10, continuación)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | RT        |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`RT-10` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:123-126`): "Todos los listados paginan y
filtran en el servidor, por cursor. El cliente no filtra colecciones completas." → Aceptación:
"con 50.000 clientes cargados, la primera página responde dentro del objetivo de [tiempo]."

`HU-143` ya convirtió el listado de clientes (el ejemplo explícito del requisito) a cursor y dejó
documentado en `pendientes.md` que el resto de los listados del sistema seguían con
`LIMIT`/`OFFSET` o sin paginación. Esta historia es la continuación: no cubre "todos los listados"
de una sola vez (sería una historia gigante sin verificación intermedia, contra la regla de
`AGENTS.md`), sino los que el requisito realmente le preocupa resolver — los que crecen sin tope
natural y hoy no tienen forma de ver más allá de la primera página.

## Decisión de diseño

**Se prioriza por riesgo real de crecimiento, no por "todos a la vez".** Un inventario de los
listados restantes (`ORDER BY` + `LIMIT`/`OFFSET` fuera de `crm.patient` y de `sales` — ya resuelto
en `HU-143`/`HU-145`) separó cuatro con crecimiento genuinamente sin tope — una fila por acción
auditable, por sesión de login, por liquidación de profesional, por intento de entrega de webhook
— de otros con `LIMIT` fijo pero acotados por naturaleza (catálogo de config, turnos de una sola
sucursal, etc.). Esta historia resuelve los cuatro de riesgo alto:

| Función                              | Antes                                         | Ahora                                           |
| ------------------------------------ | --------------------------------------------- | ----------------------------------------------- |
| `audit.searchLog`                    | `LIMIT`/`OFFSET`, con `total` exacto          | cursor por `(created_at, id)` DESC, sin `total` |
| `iam.listSessions`                   | sin `LIMIT`, trae todo                        | cursor por `(last_seen_at, id)` DESC            |
| `staff.listSettlements`              | `LIMIT 50` fijo, sin forma de ver más         | cursor por `(period_start, id)` DESC            |
| `integrations.listWebhookDeliveries` | `LIMIT` fijo (máx. 200), sin forma de ver más | cursor por `(created_at, id)` DESC              |

Las cuatro reutilizan `encodeCursor`/`decodeCursor` (`@aurea/kernel`), las mismas primitivas de
`HU-143` — ningún formato de cursor nuevo.

**`audit.searchLog` pierde el `total` exacto.** Calcular un `count(*)` exacto sobre una tabla que
crece una fila por cada acción auditable del sistema es exactamente el costo que `RT-10` pide
evitar — es lo mismo que paginar por `OFFSET` numérico: ambos exigen recorrer todo lo anterior
para saber "cuánto hay". El contrato pasa a ser `{ rows, nextCursor }`, igual que
`searchPatients`. `GET /v1/audit/export` (AUD-08, exportación completa sin paginar) no cambia: no
es un listado interactivo, es un volcado completo con su propio límite documentado aparte.

**Lo que queda deliberadamente afuera.** El resto de los listados con `LIMIT` fijo detectados en
el inventario (seguimientos de `engagement`, facturas de `billing`, listas de espera y turnos sin
asignar de `scheduling`, solicitudes de aprobación de `iam`) tienen un techo natural — por
paciente, por sucursal, por período mensual — que no se acerca al escenario de "50.000 filas" que
motiva el requisito. Quedan documentados en `pendientes.md` como la próxima continuación de
`RT-10`, no como huecos nuevos.

## Supuestos

- El desempate de cada cursor es `id` (UUID), igual criterio que `searchPatients` — ninguna de las
  columnas de orden (`created_at`, `last_seen_at`, `period_start`) es única por sí sola.
- `GET /v1/audit/log` deja de aceptar `offset`; un cliente que lo mandara hoy (no hay ninguno en
  el código del repo) simplemente lo ignora, ya que nunca fue un contrato público fuera de este
  monorepo.
- `GET /v1/staff/settlements` y `GET /v1/integrations/webhooks/subscriptions/:id/deliveries`
  agregan `cursor` como parámetro nuevo opcional — no rompen ningún cliente existente, que hoy no
  lo manda.

## Gherkin

```gherkin
Escenario: la bitácora pagina por cursor sin recalcular un total
  Dado más acciones auditables que el tamaño de una página
  Cuando se pide la bitácora con un límite menor al total
  Entonces la respuesta trae esa página y un cursor para la siguiente
  Y pedir la siguiente página con ese cursor no repite ni salta filas

Escenario: las sesiones de un usuario paginan igual que cualquier otro listado de crecimiento
  Dado un usuario con más sesiones activas que el tamaño de una página
  Cuando se piden sus sesiones con un límite menor al total
  Entonces la respuesta trae un cursor para ver el resto
```

## Qué se construyó

- **`packages/modules/audit/src/application/audit.ts`**: `searchLog` ahora recibe
  `{ limit?, cursor? }` en vez de `{ limit?, offset? }` y devuelve `{ rows, nextCursor }`.
- **`packages/modules/audit/src/interface/routes.ts`**: `GET /v1/audit/log` pasa `cursor` en vez
  de `offset`.
- **`packages/modules/iam/src/application/iam.ts`**: `listSessions` acepta `{ limit?, cursor? }`
  y devuelve `{ sessions, nextCursor }`.
- **`packages/modules/iam/src/interface/routes.ts`**: `GET /v1/iam/sessions` pasa `limit`/`cursor`
  desde la query string.
- **`packages/modules/staff/src/application/commission.ts`**: `listSettlements` acepta
  `{ limit?, cursor? }` y devuelve `{ settlements, nextCursor }`.
- **`packages/modules/staff/src/interface/routes.ts`**: `GET /v1/staff/settlements` pasa
  `limit`/`cursor`.
- **`packages/modules/integrations/src/application/webhook.ts`**: `listWebhookDeliveries` acepta
  `{ limit?, cursor? }` y devuelve `{ deliveries, nextCursor }`.
- **`packages/modules/integrations/src/interface/routes.ts`**: `GET
  /v1/integrations/webhooks/subscriptions/:id/deliveries` pasa `limit`/`cursor`.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/audit.test.ts apps/api/src/sessions.test.ts apps/api/src/staff.test.ts apps/api/src/integrations.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `GET /v1/audit/log` pagina por cursor, sin `offset` ni `total` recalculado.
- [x] `GET /v1/iam/sessions` pagina por cursor cuando hay más sesiones que el límite pedido.
- [x] `GET /v1/staff/settlements` pagina por cursor cuando hay más liquidaciones que el límite.
- [x] `GET /v1/integrations/webhooks/subscriptions/:id/deliveries` pagina por cursor cuando hay
      más intentos de entrega que el límite.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Los listados con techo natural detectados en el mismo inventario (`engagement.listFollowUps`,
  `billing.listInvoices`, `iam.listApprovalRequests`, listas de espera/turnos sin asignar de
  `scheduling`) — quedan en `pendientes.md` como la próxima continuación de `RT-10`.
- Los listados de configuración/catálogo (reglas de comisión, políticas de cancelación, horarios,
  etc.): acotados por el tamaño del negocio, no por el volumen de transacciones — no es el riesgo
  que `RT-10` señala.
