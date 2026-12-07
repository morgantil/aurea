# HU-095 · Alcance "cartera" real en agenda, fichas, mensajería, portal y cuenta corriente

| Campo         | Valor                                                                     |
| ------------- | ------------------------------------------------------------------------- |
| **Módulo**    | AGE / HC / COM / POR / FIN (hallazgo de seguridad, no un `XXX-NN` propio) |
| **Prioridad** | Must                                                                      |
| **Estado**    | lista                                                                     |

## Propósito

`HU-087` (CLI-08) y `HU-093` resolvieron el alcance `"cartera"` en `crm`, `sales` y `documents`.
La revisión exhaustiva de `HU-093` encontró que el mismo hueco seguía abierto en otros 5 permisos,
en 5 módulos distintos: `scheduling.appointment.write`, `records.record.write`/`sign`/`amend`/
`read` (son el mismo permiso base en 4 acciones), `comms.message.send`, `portal.token.write` y
`finance.account.read`. Un rol con alcance `"cartera"` sobre cualquiera de estos podía, en los
hechos, operar sobre cualquier cliente del negocio — no solo los propios.

Esta historia cierra los 5, repitiendo exactamente el patrón ya construido: `iamEffectiveScope`
leído en la ruta, `restrictToOwner` pasado al caso de uso solo cuando el alcance resuelto es
`"cartera"`, y `assertPatientInCartera` (exportada por `crm` desde `HU-087`) llamada antes de
escribir o leer nada, usando el `patientId` que cada acción ya puede resolver.

## Gherkin

```gherkin
Escenario: con alcance de cartera, agendar/reprogramar/cancelar un turno de otro cliente da "no existe"
  Dado un usuario con alcance de cartera sobre `scheduling.appointment.write`
  Y un cliente que no es suyo
  Cuando agenda, reprograma o cambia el estado de un turno de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, abrir o editar la ficha de otro cliente da "no existe"
  Dado un usuario con alcance de cartera sobre `records.record.write`/`sign`/`amend`/`read`
  Y un cliente que no es suyo
  Cuando crea, edita, firma, enmienda o lee la ficha de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, mandar un mensaje a otro cliente da "no existe"
  Dado un usuario con alcance de cartera sobre `comms.message.send`
  Y un cliente que no es suyo
  Cuando envía un mensaje o un recordatorio de turno a ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, emitir o revocar el enlace del portal de otro cliente da "no existe"
  Dado un usuario con alcance de cartera sobre `portal.token.write`
  Y un cliente que no es suyo
  Cuando emite o revoca un enlace de portal de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, ver la cuenta corriente de otro cliente da "no existe"
  Dado un usuario con alcance de cartera sobre `finance.account.read`
  Y un cliente que no es suyo
  Cuando consulta su cuenta corriente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de tenant o sucursal, nada cambia
  Cuando el mismo usuario con alcance amplio hace lo mismo
  Entonces la acción funciona igual que siempre
```

## Qué se construye, módulo por módulo

Todas ganan `@aurea/module-crm` como dependencia donde no la tenían, y usan
`assertPatientInCartera(context, patientId, restrictToOwner)`.

- **`scheduling`**: `createAppointment`, `createAppointmentSeries` y `joinWaitlist` ya reciben
  `patientId` directo. `changeAppointmentStatus`, `rescheduleAppointment`, `cancelSeries` y
  `cancelWaitlistEntry` identifican la acción por `appointmentId`/`seriesId`/`entryId`: cada una
  ya hace (o pasa a hacer) un `SELECT` que ahora también trae `patient_id` antes de escribir, para
  poder llamar `assertPatientInCartera` con ese valor.
- **`records`**: `startRecord` recibe `patientId` directo. `saveDraft`, `signRecord` y
  `amendRecord` ya traen la fila completa de `records.record` antes de escribir (`amendRecord` ya
  trae `patient_id`; `saveDraft` y `signRecord` suman `patient_id` a su `SELECT`, que no lo
  traían). `openRecord` ya trae `patient_id` de la ficha. `recordHistory` resuelve `patient_id` con
  un `JOIN` contra `records.record` antes de devolver el historial (hoy solo consulta
  `record_version`, que no tiene `patient_id`).
- **`comms`**: `enqueueMessage` recibe `patientId` directo (cubre tanto `POST /v1/comms/messages`
  como la respuesta de una conversación). `scheduleAppointmentReminder` ya trae `patient_id` del
  turno antes de llamar a `enqueueMessage`, así que el chequeo queda en el único lugar.
- **`portal`**: `issueToken` recibe `patientId` directo. `revokeToken` identifica el token por
  `tokenId`: suma `patient_id` a su `UPDATE ... RETURNING` para poder resolverlo.
- **`finance`**: `accountStatement` ya recibe el `patientId` como único parámetro — es el único
  uso de este permiso, no hay nada más que tocar en el caso de uso, solo la ruta.

Las rutas de los 5 módulos leen `request.iamEffectiveScope` igual que ya hacen `crm`/`sales`/
`documents`, y pasan `restrictToOwner` solo cuando el alcance resuelto es `"cartera"`.

## Supuestos

- **`comms.dispatchDue`** (el barrido que envía los mensajes ya encolados) no se restringe por
  cartera: no recibe ni decide sobre un `patientId` puntual, solo envía lo que ya fue encolado —
  y ese encolado (`enqueueMessage`) ya quedó restringido. Restringir el barrido mismo exigiría
  decidir qué significa "cartera" para una acción por lotes, igual que `engagement`/`copilot` en
  `HU-093` — queda fuera de esta historia por la misma razón.
- `records.recordHistory` devuelve solo números de versión y fechas, no contenido clínico; se
  restringe igual por consistencia con el resto de los accesos a una ficha ajena, no porque haya
  un dato sensible adicional en juego.

## Cómo verificar

```bash
pnpm --filter api test -- --run scheduling.test.ts records.test.ts comms.test.ts portal.test.ts finance.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Con alcance de cartera, agendar/reprogramar/cancelar un turno (o una serie, o una anotación
      en lista de espera) de un cliente ajeno da `NOT_FOUND`.
- [ ] Con alcance de cartera, crear/editar/firmar/enmendar/leer la ficha de un cliente ajeno da
      `NOT_FOUND`.
- [ ] Con alcance de cartera, enviar un mensaje o recordatorio a un cliente ajeno da `NOT_FOUND`.
- [ ] Con alcance de cartera, emitir o revocar un enlace de portal de un cliente ajeno da
      `NOT_FOUND`.
- [ ] Con alcance de cartera, ver la cuenta corriente de un cliente ajeno da `NOT_FOUND`.
- [ ] Con alcance de tenant o sucursal, nada cambia.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries` y las pruebas intermitentes ya
      anotadas, ninguna relacionada).

## Fuera de alcance

- `comms.dispatchDue`, `engagement` y `copilot` — ver Supuestos y `pendientes.md`.
