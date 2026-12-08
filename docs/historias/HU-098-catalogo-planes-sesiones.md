# HU-098 · Planes prepagos de sesiones del cliente (`PLN`)

| Campo         | Valor                                       |
| ------------- | ------------------------------------------- |
| **Módulo**    | PLN (épica nueva, módulo `plans` hoy vacío) |
| **Prioridad** | Must (ver Decisión de alcance)              |
| **Estado**    | lista                                       |

## Propósito

`PLN` tiene 10 requisitos escritos en el análisis funcional y **cero código**: `packages/
modules/plans` es un scaffold vacío desde el principio. `cobertura-requisitos.md` lo marcaba
✅ 10/10 por error — esa fila describía en realidad el cupo de la suscripción SaaS del negocio
(`PLT-05`/`billing`), un módulo distinto que comparte palabras pero no el requisito (hallazgo de
la auditoría del 2026-12-06, ver `pendientes.md`). Regla 12 de `AGENTS.md`: ninguna
funcionalidad se implementa sin su historia aprobada primero — esta historia es ese paso, antes
de tocar código.

Modela el paquete prepago: el cliente compra sesiones y las consume. El saldo nunca es un campo
editable, se deriva de movimientos — mismo principio que ya usa `finance` para la cuenta
corriente (`FIN-01`).

## Decisión de alcance: qué entra en esta historia y qué no

De los 10 requisitos, 7 son _Must_ (`PLN-01` a `06`, `09`) y 3 son _Should_/_Could_ (`07`, `08`,
`10`). Mismo criterio ya aplicado a `CAT` (`HU-094`) y a `campaign`/`copilot` en `engagement`:
esta historia construye los _Must_ completos y deja los demás explícitamente afuera — no porque
no importen, sino porque construir para un caso que todavía no se decidió es la abstracción
prematura que `AGENTS.md` pide evitar. Cada uno queda anotado en Fuera de alcance con lo que
haría falta para encararlo.

Dentro de los _Must_, dos decisiones de diseño que no estaban en el análisis funcional y hacían
falta para poder escribir código:

1. **El consumo es una acción explícita del staff, no automática.** Un cliente puede tener más de
   un plan activo (p. ej. dos paquetes de sesiones distintos); no hay forma de que el sistema
   adivine solo cuál corresponde descontar cuando un turno pasa a `attended`. Quien atiende elige
   el plan y confirma el consumo — mismo patrón que `finance.registerPayment`: una acción
   explícita, no un efecto colateral oculto de otro cambio de estado.
2. **`PLN-09` (consumir sin saldo) se resuelve con un permiso propio y sensible**, igual que
   `finance.payment.reverse`: el endpoint de consumo siempre exige `plans.plan.write`; si el
   saldo no alcanza, además exige `plans.consumption.override` — la ruta decide cuál pedir según
   si el cuerpo pide `allowDebt: true`, la aplicación nunca resuelve permisos por su cuenta (ese
   patrón no existe en ningún otro módulo, no se inventa uno nuevo acá). La deuda generada
   reutiliza `finance.chargePenalty` (ya existe desde `AGE-15`/`HU-091`) en lugar de escribir un
   segundo mecanismo de cargo a cuenta corriente.

## Decisión de diseño: esquema y movimientos

Tres tablas nuevas en el esquema `plans` (RLS estándar por `tenant_id`, mismo patrón que cualquier
otro módulo):

- **`plans.plan_definition`** — el catálogo (`PLN-01`): `name`, `total_units`, `validity_days`
  (nullable = no vence; la vigencia es un plazo desde la emisión, no una fecha fija — más simple y
  cubre el caso real), `branch_ids uuid[]` (nullable = todas las sucursales), `allows_transfer
  boolean` (columna ya presente para cuando se construya `PLN-08`, sin lógica todavía),
  `unit_value_minor bigint` (valor de una unidad, solo se usa para calcular la deuda de `PLN-09`),
  `active boolean`. Un plan inactivo no se puede emitir (`PLN-01`, criterio de aceptación).
- **`plans.plan`** — el plan ya emitido a un cliente (`PLN-02`/`03`): `patient_id`,
  `plan_definition_id`, y una **copia** de `total_units`/`branch_ids`/`unit_value_minor` tomada
  de la definición al momento de emitir (si el catálogo cambia después, los planes ya emitidos no
  cambian con él — mismo criterio que el precio con vigencia de `catalog`), `issued_at`,
  `expires_at` (calculado, nullable), `source_type` (`'sale' | 'manual'`), `source_id` (nullable),
  `status` (`'active' | 'expired' | 'frozen'` — los dos últimos valores quedan reservados para
  `PLN-07`/`10`, hoy todo plan nace y queda en `'active'`).
- **`plans.plan_movement`** — el historial (`PLN-05`): `plan_id`, `kind` (**columna `text`, sin
  `CHECK` que la límite a los tres valores de hoy** — `'grant' | 'consumption' | 'reversal'` —
  para que agregar `'expiration'`/`'transfer'`/`'freeze'` en `PLN-07`/`08`/`10` sea código nuevo,
  no una migración que toque el tipo de columna; condición permanente de diseño pedida por el
  usuario, "escalable y abierto a cambios"), `units` (entero con signo: `+N` alta, `-1` consumo,
  `+1` reversa), `appointment_id`/`professional_id` (nullable, solo en consumos), `reversal_of`
  (nullable, apunta al movimiento que revierte), `reason` (nullable salvo en `reversal`),
  `idempotency_key` (único, nullable), `created_at`/`created_by`.

El saldo (`PLN-06`) nunca es una columna: siempre `SELECT sum(units) FROM plans.plan_movement
WHERE plan_id = $1 [AND created_at <= $2]` — la segunda forma, con fecha de corte, es lo que pide
el criterio de aceptación de `PLN-05` ("reconstruir el saldo en cualquier fecha pasada").

## Gherkin

```gherkin
Escenario: un plan inactivo no se puede emitir
  Dado un plan del catálogo marcado inactivo
  Cuando se intenta emitirlo a un cliente
  Entonces la emisión se rechaza

Escenario: alta de un plan a un cliente
  Dado un plan activo del catálogo
  Cuando se emite a un cliente, por venta o por asignación manual
  Entonces el plan aparece en la ficha del cliente con saldo igual al total de unidades otorgadas

Escenario: el detalle coincide con los movimientos
  Dado un plan con algunos consumos
  Cuando se consulta su detalle
  Entonces las unidades disponibles que muestra son el total otorgado menos lo consumido, y
   coinciden con la suma de los movimientos

Escenario: no se puede consumir un plan vencido
  Dado un plan cuya vigencia ya pasó
  Cuando se intenta consumir una sesión
  Entonces el consumo se rechaza

Escenario: no se puede consumir en una sucursal no habilitada
  Dado un plan habilitado solo para una sucursal
  Y un turno atendido en otra sucursal
  Cuando se intenta consumir ese turno contra el plan
  Entonces el consumo se rechaza

Escenario: el consumo queda vinculado al turno y al profesional
  Dado un plan con saldo y un turno atendido
  Cuando se consume una sesión contra ese turno
  Entonces el movimiento registra el turno y el profesional que atendió

Escenario: dos consumos simultáneos sobre la última unidad disponible
  Dado un plan con una sola unidad disponible
  Cuando dos consumos llegan al mismo tiempo sobre turnos distintos
  Entonces solo uno se acepta y el otro se rechaza por falta de saldo

Escenario: reintentar el mismo consumo no lo duplica
  Dado un consumo ya aplicado sobre un turno
  Cuando se reintenta la misma operación sobre el mismo turno
  Entonces no se genera un segundo movimiento

Escenario: consumir sin saldo, sin el permiso de excepción
  Dado un plan sin unidades disponibles
  Y un usuario sin el permiso de excepción
  Cuando intenta consumir una sesión
  Entonces el consumo se rechaza

Escenario: consumir sin saldo, con el permiso de excepción
  Dado un plan sin unidades disponibles
  Y un usuario con el permiso de excepción
  Cuando consume una sesión indicando la excepción y su motivo
  Entonces el consumo se registra
  Y la cuenta corriente del cliente refleja la deuda por el valor de la unidad

Escenario: reversa de un consumo
  Dado un consumo ya aplicado
  Cuando se revierte con un motivo
  Entonces el saldo vuelve a incluir esa unidad
  Y el movimiento original queda intacto, la reversa es un movimiento nuevo

Escenario: alcance de cartera
  Dado un usuario con alcance de cartera sobre `plans.plan.read`/`write`
  Y un cliente que no es suyo
  Cuando consulta, emite o consume un plan de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: el catálogo no cambia con el alcance
  Cuando un usuario con alcance de cartera lista o crea planes del catálogo
  Entonces ve y puede operar sobre lo mismo que con cualquier otro alcance
```

## Qué se construye

- **Migraciones** en `packages/modules/plans/migrations/`: las tres tablas de la Decisión de
  diseño, con RLS por `tenant_id` (patrón estándar del proyecto).
- **`domain/plan.ts`**: invariantes puros — `balanceFromMovements(movements, asOf?)`,
  `assertNotExpired`, `assertBranchAllowed`, `assertActive` (para la emisión). Sin SQL, sin
  Fastify, mismo principio de siempre ("el dominio no conoce frameworks").
- **`application/catalog.ts`**: `createPlanDefinition`, `updatePlanDefinition` (incluye
  desactivar), `listPlanDefinitions` — tenant-wide, sin `restrictToOwner`, mismo criterio que
  `catalog.service`.
- **`application/plan.ts`**:
  - `issuePlan(context, { patientId, planDefinitionId, sourceType, sourceId?, unitsOverride? })` —
    valida `active` de la definición, copia sus campos al plan nuevo, calcula `expiresAt` desde
    `validityDays`, inserta el movimiento `'grant'`, publica `plans.plan.issued`.
  - `planDetail(context, planId, restrictToOwner?)` — `assertPatientInCartera` antes de leer;
    devuelve vigencia, unidades otorgadas/consumidas/disponibles (derivadas), sucursales
    habilitadas, estado.
  - `planMovements(context, planId, { limit, asOf? }, restrictToOwner?)`.
  - `consumeSession(context, planId, { appointmentId, allowDebt? }, restrictToOwner?)` — lee
    `scheduling.appointment` directamente dentro de la misma transacción de tenant para obtener
    `patient_id`/`professional_id`/`branch_id`/`status` (mismo patrón que
    `engagement.sendSatisfactionSurvey` con `survey.ts`, sin importar la capa de aplicación de
    `scheduling`), hace `SELECT ... FOR UPDATE` sobre la fila del plan, calcula el saldo vigente
    dentro de la transacción, valida vencimiento y sucursal, y:
    - con saldo: inserta el movimiento `'consumption'` con clave de idempotencia
      `appointment:${appointmentId}`.
    - sin saldo y `allowDebt`: inserta el movimiento igual, y llama a
      `finance.chargePenalty` por `unitValueMinor` con `sourceType: 'plans.consumption_override'`.
    - sin saldo y sin `allowDebt`: `PRECONDITION_FAILED`.
  - `reverseConsumption(context, planId, movementId, { reason }, restrictToOwner?)` — inserta el
    movimiento `'reversal'`, exige `reason`.
- **`interface/routes.ts`**:
  - `GET/POST /v1/plans/catalog`, `PATCH /v1/plans/catalog/:id` → `plans.catalog.read`/`write`.
  - `GET/POST /v1/plans/patients/:patientId/plans` → `plans.plan.read`/`write`.
  - `GET /v1/plans/:id`, `GET /v1/plans/:id/movements` → `plans.plan.read`.
  - `POST /v1/plans/:id/consume` → `plans.plan.write`, y además `plans.consumption.override`
    cuando el cuerpo trae `allowDebt: true` (la ruta decide qué permiso pedir antes de llamar a
    `consumeSession`).
  - `POST /v1/plans/:id/movements/:movementId/reverse` → `plans.consumption.reverse`.
  - Todas las rutas de `plans.plan.*` leen `authed.iamEffectiveScope`/`iamUserId` y pasan
    `restrictToOwner` igual que el resto de los módulos desde `HU-087`.
- **Permisos nuevos en `packages/modules/iam/src/domain/iam.ts`**: `plans.catalog.read`/`write`
  (`scope: "tenant"`), `plans.plan.read`/`write` (`scope: "cartera"`),
  `plans.consumption.override` (`scope: "cartera", sensitive: true`),
  `plans.consumption.reverse` (`scope: "cartera", sensitive: true`).
- **Eventos**: `plans.plan.issued`, `plans.plan.consumed`, `plans.plan.reversed` — documentados en
  `docs/estado.md` junto con el resto del catálogo de eventos.

## Supuestos

- La emisión "a partir de una venta" (`PLN-02`) se expone como capacidad del módulo
  (`sourceType: 'sale'`, `sourceId` opcional), pero el enganche automático desde
  `sales.createSale` queda afuera: tocar `sales` es otro módulo y otra historia (regla 1,
  "un cambio, una rama, una historia"). Por ahora quien cobra la venta emite el plan a mano, con
  el `saleId` a la vista.
- `unit_value_minor` (el valor de una unidad para la deuda de `PLN-09`) se fija en el catálogo, no
  se deriva del precio real cobrado en la venta que originó el plan — simplificación deliberada,
  anotada por si en el futuro hace falta que la deuda refleje lo pagado realmente.
- La vigencia es siempre un plazo desde la emisión (`validityDays`), no una fecha de calendario
  fija — cubre el caso real descrito y evita dos mecanismos para lo mismo.

## Cómo verificar

```bash
pnpm --filter plans test
pnpm --filter api test -- --run plans.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Un plan inactivo del catálogo no se puede emitir (`PLN-01`).
- [ ] Un plan emitido aparece en la ficha del cliente con su saldo inicial (`PLN-02`).
- [ ] El detalle de un plan (vigencia, otorgadas/consumidas/disponibles, sucursales, estado)
      coincide con la suma de sus movimientos (`PLN-03`).
- [ ] No se puede consumir una sesión de un plan vencido ni de una sucursal no habilitada; el
      consumo queda vinculado al turno y al profesional que atendió (`PLN-04`).
- [ ] El historial de movimientos (alta, consumo, reversa) permite reconstruir el saldo en
      cualquier fecha pasada (`PLN-05`).
- [ ] Dos consumos simultáneos sobre la última unidad disponible dejan uno solo exitoso; reintentar
      el mismo consumo sobre el mismo turno no lo duplica (`PLN-06`).
- [ ] Sin el permiso de excepción, consumir sin saldo se rechaza; con el permiso, se registra y la
      cuenta corriente del cliente refleja la deuda (`PLN-09`).
- [ ] Con alcance de cartera, un plan de un cliente ajeno no se puede consultar, emitir ni
      consumir; el catálogo no cambia con ningún alcance.
- [ ] `pnpm verify` completo en verde salvo la deuda ya conocida (`check:boundaries` por versión de
      Node, el lint de Markdown de historias viejas, y las pruebas dependientes del reloj
      anotadas desde `HU-096`).

## Fuera de alcance

- **`PLN-07` (vencimiento con aviso previo)** — necesita una ejecución programada (mismo mecanismo
  que `HU-038`) que recorra planes vencidos, genere el movimiento correspondiente y dispare el
  aviso; el campo `expires_at` y el bloqueo de consumo post-vencimiento ya están cubiertos acá,
  falta el barrido automático y el aviso.
- **`PLN-08` (transferencia entre sucursales o clientes)** — `allows_transfer` ya existe en el
  catálogo, sin lógica. Necesita decidir cómo se traza el par de movimientos entre dos planes (o
  dos clientes) antes de escribir código.
- **`PLN-10` (congelamiento)** — el valor `'frozen'` de `status` ya existe, sin lógica. Necesita
  decidir cómo se extiende la vigencia (el criterio de aceptación pide que quede como movimiento,
  no como edición de la fecha original — mismo principio que ya usa esta historia para todo lo
  demás).
- Enganche automático `sales` → `plans.issuePlan` — ver Supuestos.
