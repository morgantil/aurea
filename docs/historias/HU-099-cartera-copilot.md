# HU-099 · Alcance "cartera" real en el copiloto (`copilot`)

| Campo         | Valor                                              |
| ------------- | -------------------------------------------------- |
| **Módulo**    | COP (hallazgo de seguridad, no un `XXX-NN` propio) |
| **Prioridad** | Must                                               |
| **Estado**    | lista                                              |

## Propósito

`copilot.ask` declara `scope: "cartera"` desde el principio, pero `HU-093`/`HU-095`/`HU-097` lo
dejaron afuera cada vez: "decidir primero qué es 'cartera' para una conversación con el
asistente". Con el código completo del módulo a la vista (`factsFor` en
`packages/modules/copilot/src/application/copilot.ts`), la decisión deja de ser ambigua — de los
10 intents cerrados que el copiloto resuelve, solo dos identifican a un cliente puntual:
`turnos_paciente` y `saldo_paciente`, los dos buscan al paciente por coincidencia difusa de nombre
antes de responder. Los otros ocho son agregados de todo el negocio (agenda de hoy/mañana,
ingresos del mes, servicio más vendido, clientes inactivos, inasistencias, stock bajo, comisiones
pendientes) — ninguno tiene un cliente al que anclar "cartera", mismo criterio ya usado para
excluir `comms.dispatchDue` (`HU-095`) y `campaign`/definiciones (`HU-097`).

## Decisión: cómo restringe, sin romper la conversación

El copiloto nunca convierte "no encontrado" en un error HTTP — ya tiene una rama para "no existe
ningún paciente con ese nombre" que responde en lenguaje natural. Agregar el filtro de cartera
**a la misma búsqueda por nombre** (`AND ($N::uuid IS NULL OR owner_user_id = $N)`, precedente:
`crm.searchPatients`) hace que un cliente ajeno caiga en esa misma rama — "no encontrado" — sin
necesitar un `assertPatientInCartera` que lanzaría un error y rompería la respuesta conversacional
por un 404. Es el mismo criterio que ya usan las búsquedas por lista (`HU-087`), aplicado a una
búsqueda de uno solo porque la coincidencia es difusa, no por id.

De paso, `GET /v1/copilot/conversations/:id` no tenía ningún `requirePermission` — cualquier
sesión válida, sin el permiso `copilot.ask`, podía leer el historial de cualquier conversación.
Se corrige en el mismo archivo que esta historia ya toca. No hace falta además restringir por
cartera ahí: con el filtro de arriba, ninguna respuesta guardada menciona nunca a un cliente
ajeno, así que no hay nada que filtrar al releerla.

## Gherkin

```gherkin
Escenario: con alcance de cartera, preguntar por un cliente ajeno responde "no encontrado"
  Dado un usuario con alcance de cartera sobre `copilot.ask`
  Y un cliente que no es suyo
  Cuando pregunta los turnos o el saldo de ese cliente
  Entonces el copiloto responde como si no existiera ningún cliente con ese nombre

Escenario: con alcance de cartera, preguntar por un cliente propio responde con sus datos
  Dado el mismo usuario
  Y un cliente que sí es suyo
  Cuando pregunta los turnos o el saldo de ese cliente
  Entonces el copiloto responde con los datos reales

Escenario: los agregados del negocio no cambian con el alcance
  Cuando el mismo usuario pregunta por la agenda de hoy, los ingresos del mes, el servicio más
   vendido, clientes inactivos, inasistencias, stock bajo o comisiones pendientes
  Entonces la respuesta es la misma que con alcance de tenant o sucursal

Escenario: leer el historial de una conversación exige el permiso del copiloto
  Dado un usuario sin el permiso `copilot.ask`
  Cuando pide el historial de una conversación
  Entonces la acción se rechaza
```

## Qué se construye

- **`packages/modules/copilot/src/application/copilot.ts`**: `ask`/`factsFor` ganan un parámetro
  `restrictToOwner?: string`. La consulta que busca al paciente por nombre (compartida por
  `turnos_paciente` y `saldo_paciente`) agrega `AND ($2::uuid IS NULL OR owner_user_id = $2)`; sin
  coincidencia, cae en la misma rama "no encontrado" que ya existía. Los otros ocho intents no
  cambian.
- **`packages/modules/copilot/src/interface/routes.ts`**: la ruta de `ask` lee
  `authed.iamEffectiveScope`/`iamUserId` y pasa `restrictToOwner`, igual que el resto de los
  módulos desde `HU-087`. La ruta de `conversations/:id` gana `requirePermission("copilot.ask")`
  (hallazgo de paso, ver Decisión).

## Supuestos

- La coincidencia de nombre sigue siendo difusa (`ILIKE`) y toma el paciente más reciente que
  matchea; el filtro de cartera se aplica sobre ese mismo criterio, no lo cambia.
- No se agrega alcance de cartera a `conversations/:id` más allá del permiso que le faltaba: el
  filtro en `ask` ya garantiza que ninguna conversación guardada reveló datos de un cliente ajeno.

## Cómo verificar

```bash
pnpm --filter api test -- --run copilot.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Con alcance de cartera, preguntar los turnos o el saldo de un cliente ajeno responde "no
      encontrado", igual que un nombre sin coincidencias.
- [ ] Con alcance de cartera, preguntar por un cliente propio responde con sus datos reales.
- [ ] Ningún agregado de negocio (agenda, ingresos, servicio top, inactivos, inasistencias, stock,
      comisiones) cambia con el alcance.
- [ ] `GET /v1/copilot/conversations/:id` exige el permiso `copilot.ask`.
- [ ] Con alcance de tenant o sucursal, nada cambia.
- [ ] `pnpm verify` completo en verde salvo la deuda ya conocida (`check:boundaries` por versión de
      Node, el lint de Markdown de historias viejas, y las pruebas dependientes del reloj
      anotadas desde `HU-096`).

## Fuera de alcance

- Cualquier cambio a qué intents existen o a cómo se clasifica la pregunta — eso es `COP`, no
  seguridad.
