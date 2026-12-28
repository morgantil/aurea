| Campo         | Valor                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Módulo**    | worker (`apps/worker`), con cambios en `comms`, `inventory` y `portal`                                                                                       |
| **Prioridad** | Should (deuda técnica transversal, documentada en `pendientes.md`)                                                                                           |
| **Estado**    | lista                                                                                                                                                        |
| **Cubre**     | tres deudas ya anotadas: consumo de inventario al atender, despacho de mensajes sin intervención manual, y cancelación de recordatorios al cancelar un turno |

## Propósito

Tres piezas de negocio ya existen y están probadas por su ruta manual, pero nadie las dispara
sola cuando el evento de negocio ocurre. El trabajador (`apps/worker`) ya escucha
`scheduling.appointment.status_changed` para devengar la comisión del profesional cuando el
turno queda `attended` (resuelto en una sesión anterior, ver `pendientes.md`, "Resueltos"). Esta
historia completa ese mismo mecanismo con lo que falta:

1. **Inventario**: al quedar `attended`, además de devengar la comisión, se descuenta el stock
   del tratamiento (`consumeForAppointment`, ya existe desde `HU-012`, solo falta engancharlo).
2. **Comunicación**: los mensajes en cola (`comms.message`, estado `queued` y ya vencidos) se
   despachan solos, sin que alguien llame `POST /v1/comms/dispatch` a mano.
3. **Comunicación**: si un turno se cancela, los recordatorios que ya estaban en cola para ese
   turno se cancelan con él, en vez de llegarle igual a un paciente cuyo turno ya no existe.

## Supuestos (regla 2 de `AGENTS.md`: no se pudo preguntar, quedan anotados)

- **Alcance de "cancelar" = solo cancelación, no reprogramación.** `pendientes.md` (2026-11-25,
  "Deuda técnica de comunicación") dice textualmente "si el turno se cancela, el mensaje
  programado sigue en cola" — no menciona reprogramación. Al investigar encontramos que
  `reprogram()` (en `scheduling` y en `portal`) tiene el mismo problema (el turno viejo queda
  `rescheduled` y su recordatorio sigue en cola para el horario que ya no existe), pero como no
  es lo que pide la deuda documentada, no lo tocamos acá — queda anotado como una entrada nueva
  en `pendientes.md`, no como código.
- **`portal.cancel()` no publicaba el evento — se corrige acá, porque sin eso el punto 3 no
  funciona para el caso más común.** Al revisar quién cancela turnos encontramos que
  `changeAppointmentStatus` (usado por el personal) sí publica `scheduling.appointment.status_changed`,
  pero `portal.cancel()` (el paciente cancelando desde el portal, `POR-03`) actualiza el estado
  con SQL directo y nunca publicó ese evento, desde que existe (`HU-021`). No es un cambio de
  alcance: sin él, la cancelación de recordatorios de esta historia simplemente no se dispararía
  nunca para una cancelación hecha por el paciente, que es el camino más común. Se corrige para
  que ambos caminos de cancelación se vean iguales desde el trabajador.
- **El despacho de mensajes corre cada minuto por defecto** (`COMMS_DISPATCH_INTERVAL_MS`,
  overridable), separado del intervalo general de una hora que ya usan `retention.sweep` y
  `platform.finalize_closures`. Antes, `schedule()` solo soportaba un intervalo global: se le
  agregó un intervalo por tarea porque despachar mensajes cada hora no cumple lo que pide la
  deuda ("cada minuto").
- **El consumo de inventario pasa a ser idempotente por `(tenant, turno)`.** No lo era:
  `consumeForAppointment` no verificaba si ya había descontado stock para ese turno. Mientras
  solo existía la ruta manual, llamarla dos veces era un error de quien operaba el sistema. Ahora
  que el trabajador también la puede disparar — y alguien podría además llamar la ruta manual
  por las dudas — hace falta la guarda para no descontar dos veces.

## Contrato

Sin rutas nuevas de cara al negocio. Los cambios son:

```
# comms: nueva columna, para poder cancelar por turno
ALTER TABLE comms.message ADD COLUMN appointment_id uuid;

# comms: nueva función interna (no HTTP), la usa el trabajador
cancelAppointmentReminders(context, appointmentId) → { appointmentId, cancelled: number }

# inventory: misma función de siempre, ahora idempotente
consumeForAppointment(context, appointmentId) → igual que antes, o
  { appointmentId, applied: [], missing: [], alreadyConsumed: true } si ya se había consumido
```

## Escenarios

```gherkin
Escenario: un turno atendido descuenta stock solo, sin llamar la ruta manual
  Dado un turno con un tratamiento que consume un insumo
  Cuando el turno pasa a "attended"
  Entonces el trabajador descuenta el stock automáticamente (mismo resultado que la ruta manual)

Escenario: llamar el consumo dos veces para el mismo turno no descuenta dos veces
  Dado un turno ya consumido
  Cuando se vuelve a pedir el consumo para ese turno
  Entonces no se mueve stock de nuevo y se informa que ya estaba consumido

Escenario: un mensaje vencido se despacha solo
  Dado un mensaje en cola con su hora ya pasada
  Cuando el trabajador corre su tarea de despacho
  Entonces el mensaje queda "sent" sin que nadie llame POST /v1/comms/dispatch

Escenario: cancelar un turno cancela su recordatorio en cola
  Dado un turno con un recordatorio programado y en cola
  Cuando el turno se cancela (desde el personal o desde el portal del paciente)
  Entonces el recordatorio queda "cancelled" y el despacho ya no lo toma
```

## Pruebas

- `apps/worker/src/handlers.test.ts` (nueva): verifica, con los puertos de `staff`, `inventory`
  y `comms` simulados (`vi.mock`), que el manejador llama lo que corresponde según el nuevo
  estado del turno — sin base de datos real, porque ningún manejador del trabajador tiene hoy
  cobertura contra una base viva (ver "Lo que no se prueba" más abajo).
- `apps/worker/src/scheduled.test.ts` (nueva): cada tarea programada puede tener su propio
  intervalo; si no lo tiene, usa el general.
- `apps/api/src/inventory.test.ts`: nueva prueba, pide el consumo dos veces para el mismo turno
  y confirma que el stock solo se descuenta una vez.
- `apps/api/src/comms.test.ts`: nueva prueba, programa un recordatorio para un turno real,
  cancela sus recordatorios con la función del módulo y confirma que queda "cancelled".
- `apps/api/src/portal.test.ts`: la prueba existente de cancelación ahora además confirma que
  queda un evento `scheduling.appointment.status_changed` en `events.outbox_event`.

## Lo que no se prueba (y por qué)

El enganche real dentro de `apps/worker/src/index.ts` — que el evento que llega del despachador
del outbox efectivamente dispare el manejador correcto — no tiene una prueba automatizada de
punta a punta. Es el mismo criterio ya aceptado para el devengo de comisiones (ver
`pendientes.md`, "Resueltos", 2026-11-29): el trabajador corre como proceso separado y no hay,
hoy, infraestructura de prueba que lo levante junto con la API para drenar el outbox de verdad.
Lo que sí se prueba es (a) que cada pieza de negocio funciona sola, con su prueba de aceptación
de siempre, y (b) que el manejador llama a la pieza correcta según el evento, con los puertos
simulados. Queda anotado como deuda transversal, no nueva de esta historia.

## Fuera de alcance (queda en `pendientes.md`)

- Cancelar el recordatorio también al reprogramar (no solo al cancelar).
- Webhooks de entrega de Twilio e inbox de conversación (`COM-08`).
- Una prueba de punta a punta que levante el trabajador real durante los tests.
