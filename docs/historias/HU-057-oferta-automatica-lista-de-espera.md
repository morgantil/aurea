| Campo         | Valor                       |
| ------------- | --------------------------- |
| **Módulo**    | scheduling + comms (worker) |
| **Prioridad** | Could (`AGE-14`)            |
| **Estado**    | lista                       |
| **Cubre**     | `AGE-14`                    |

## Propósito

Cuando se libera un turno (se cancela), avisar solo, sin que nadie del consultorio tenga que
mirar la lista de espera, al primero de los anotados que coincide con ese hueco — respetando su
consentimiento de comunicación igual que cualquier otro mensaje.

`AGE-14` quedó bloqueada en `HU-042` y `HU-049` por "mensajería sin definir". Ya no lo está:
desde `HU-054` (adaptador real de Twilio), `HU-055` (despacho automático del trabajador) y
`HU-056` (webhook de entrega) el sistema puede mandar y confirmar un WhatsApp de punta a punta.

## Contrato

No hay contrato HTTP nuevo: esto pasa solo, del lado del trabajador, cuando llega el evento
`scheduling.appointment.status_changed` con `to: "cancelled"` — el mismo evento que ya dispara
`cancelAppointmentReminders` desde `HU-055`.

```
scheduling.appointment.status_changed { appointmentId, to: "cancelled" }
  → el trabajador busca los datos del turno liberado
  → busca en la lista de espera de esa sucursal quién coincide (día, franja, profesional si lo
    pidieron puntual, y el mismo servicio)
  → si hay alguien, le encola un mensaje con comms.enqueueMessage (plantilla
    "oferta-hueco-liberado", canal whatsapp) — que respeta consentimiento, supresión y cuota
    exactamente igual que cualquier otro mensaje
```

El negocio necesita haber creado la plantilla `oferta-hueco-liberado` (canal `whatsapp`) con
`POST /v1/comms/templates`, igual que ya necesita `recordatorio-turno` para los recordatorios de
`HU-055`. Si no la creó, no se manda nada y no es un error — es la misma decisión de diseño ya
usada para los recordatorios.

## Escenarios

```gherkin
Escenario: se libera un turno y el primero de la lista recibe la oferta
  Dado un turno agendado un lunes 10:00-10:30 con el profesional P y el servicio S
  Y un anotado en la lista de espera de esa sucursal que acepta lunes 09:00-13:00, sin profesional
    puntual, para el servicio S
  Y la plantilla "oferta-hueco-liberado" ya existe para whatsapp
  Cuando se cancela ese turno
  Entonces se encola un mensaje de whatsapp para ese anotado con la fecha y el servicio del hueco

Escenario: el hueco liberado no coincide con nadie
  Dado ningún anotado compatible con ese día y franja
  Cuando se cancela el turno
  Entonces no se encola ningún mensaje

Escenario: el anotado pidió otro servicio
  Dado un anotado con el mismo día y franja pero para un servicio distinto al que se liberó
  Cuando se cancela el turno
  Entonces no se le ofrece ese hueco

Escenario: hay varios anotados compatibles
  Dados dos anotados compatibles, uno anotado antes que el otro
  Cuando se libera el hueco
  Entonces se le ofrece solo al que se anotó primero

Escenario: no hay plantilla todavía
  Dado que el negocio nunca creó la plantilla "oferta-hueco-liberado"
  Cuando se libera un hueco con un anotado compatible
  Entonces no se manda nada y el resto del manejo del turno cancelado sigue funcionando
    (recordatorios cancelados, sin reventar)

Escenario: el hueco liberado ya pasó
  Dado un turno que se cancela después de su hora (una limpieza administrativa tardía, por
    ejemplo)
  Cuando se procesa el evento
  Entonces no se ofrece un hueco que ya no existe
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Alcance: avisar, no reservar.** El análisis funcional pide "oferta automática... al primero
  de la lista" y exige que respete la política de comunicación — no exige que el sistema reserve
  el turno solo cuando el paciente responda. Confirmar la reserva sigue siendo una llamada o un
  mensaje de vuelta que el consultorio atiende a mano (lo mismo que ya pasaba en `HU-042`); una
  respuesta automática por WhatsApp es `COM-08` (bandeja de conversaciones), fuera de esta
  historia.
- **Se agregó el filtro por servicio a `waitlistMatches`**, que `HU-042` no tenía (ahí era a
  propósito: una consulta manual donde el consultorio mira y decide). Automatizar sin ese filtro
  mandaría una oferta de un tratamiento que nadie pidió, sin que haya una persona revisándolo
  antes de salir. El filtro es opcional (`serviceId?`) y no cambia el comportamiento de la
  consulta manual existente (`GET /v1/scheduling/waitlist/matches`, que no lo manda).
- **Solo al primero de la lista**, no a todos los que coinciden — así lo pide el requisito
  («al primero»). Si no contesta o no le interesa, el consultorio puede seguir usando la consulta
  manual de `HU-042` para ofrecerlo a otro.
- **El anotado sigue en la lista después de recibir la oferta.** No hay forma de saber desde acá
  si la tomó o no (eso requeriría la respuesta del paciente, `COM-08`), así que sacarlo sería
  perder gente que en realidad no consiguió el turno. Puede recibir más de una oferta a lo largo
  del tiempo; es el mismo compromiso que ya acepta `HU-042` con "sin expiración automática".
- **No se ofrece un hueco que ya pasó.** Una cancelación tardía (turno ya vencido, limpieza
  administrativa) no genera una oferta sin sentido.
- **Canal fijo: `whatsapp`**, sin parámetro para elegir otro — mismo criterio que
  `scheduleAppointmentReminder` fija `email` sin opción.
- **Si falta la plantilla, no es un error del evento.** El resto del manejador (cancelar
  recordatorios) ya corrió y no hay que repetirlo; se captura puntualmente el `DomainError
  NOT_FOUND` de la plantilla y se sigue, en vez de dejar que el despachador reintente un evento
  que nunca va a progresar hasta que el negocio cree la plantilla.

## Cómo verificar

1. Crear la plantilla `oferta-hueco-liberado` para whatsapp (`POST /v1/comms/templates`).
2. Anotar a un paciente en la lista de espera con una franja que cubra un turno existente.
3. Cancelar ese turno.
4. Correr el manejador del trabajador (o esperar al despachador) y revisar
   `GET /v1/comms/patients/:id/messages` del paciente anotado: debe aparecer el mensaje encolado.
5. Repetir sin la plantilla creada: no debe aparecer nada y no debe haber error en el log del
   trabajador.

## Criterios de aceptación

- Cancelar un turno con al menos un anotado compatible (mismo día de semana, franja, profesional
  si lo pidió puntual, y mismo servicio) le encola una oferta por whatsapp, solo al primero por
  antigüedad de anotación.
- Un anotado con otro servicio no recibe la oferta.
- Sin anotados compatibles, o sin la plantilla creada, no se encola nada y no se rompe el resto
  del manejo del evento.
- Un turno liberado en el pasado no genera oferta.

## Fuera de alcance

- Reservar el turno automáticamente cuando el paciente contesta (`COM-08`).
- Avisar a más de uno, o reordenar/priorizar entre varios anotados empatados.
- Que el anotado salga de la lista después de una oferta.
- Elegir canal (SMS en vez de WhatsApp) o plantilla por configuración del negocio más allá del
  código fijo `oferta-hueco-liberado`.
