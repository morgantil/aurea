# HU-021 — Portal del paciente

**Módulo**: PRT · **Prioridad**: Must · **Pantalla pública**: `/?portal=<token>`

## Propósito

Que el paciente vea sus turnos y reserve uno sin llamar ni descargar nada: el enlace que le manda la
clínica **es** su acceso, sin contraseña.

## Escenarios

```gherkin
Escenario: abrir el portal con el enlace
  Cuando abro el enlace que me mandó el consultorio
  Entonces veo mi nombre
  Y mis próximos turnos
  Y mi saldo

Escenario: saldo a favor
  Dado que pagué de más
  Entonces la etiqueta dice "Saldo a favor"
  Y el importe se muestra en positivo

Escenario: reservar un turno
  Cuando elijo tratamiento, profesional, fecha y hora
  Y confirmo
  Entonces veo "Turno reservado. Te esperamos."
  Y el turno aparece en mis próximos turnos

Escenario: cancelar un turno
  Cuando toco "Cancelar" en un turno con más de 24 horas
  Entonces el turno queda cancelado
  Y veo la confirmación

Escenario: cancelar fuera de plazo
  Dado un turno que empieza en menos de 24 horas
  Entonces el portal no permite cancelarlo
  Y sugiere llamar al consultorio

Escenario: enlace vencido o inválido
  Cuando abro un enlace vencido
  Entonces veo un mensaje claro y no una pantalla vacía

Escenario: reprogramar un turno
  Cuando toco "Reprogramar" en un turno con más de 24 horas
  Y elijo una fecha y hora nueva
  Entonces el turno queda en el horario nuevo, no se crea uno aparte
  Y veo la confirmación

Escenario: reprogramar fuera de plazo
  Dado un turno que empieza en menos de 24 horas
  Entonces el portal no permite reprogramarlo
  Y sugiere llamar al consultorio

Escenario: el horario nuevo ya está ocupado
  Cuando elijo una hora que el profesional ya tiene tomada
  Entonces se rechaza y el turno original sigue como estaba
```

## Ampliación (agregado 2026-11-29): reprogramación

`POR-03` (`docs/source/AUREA-Analisis-Funcional-v1.0.md`) pide ver, reprogramar y cancelar; acá solo
estaban ver y cancelar. `POR-04` (pago online) queda **correctamente pospuesto**: es `Should`, no
`Must`, y depende del módulo de pasarela de pagos (`packages/modules/payments`), que hoy es un
esqueleto vacío — no es un recorte de esta historia, es orden de Anillo.

### Supuestos (regla 2 de `AGENTS.md`)

- Misma ventana que cancelar: menos de 24 horas, no se puede (se reusa `canCancelFromPortal`).
- Mismo mínimo de anticipación que reservar para el horario nuevo: al menos 2 horas (se reusa
  `assertBookable`).
- Se reprograma el turno existente (mismo `id`, misma ficha de evolución si la hubiera): no se
  cancela uno y se crea otro. El historial de estados queda la traza de cuándo y desde cuándo.
- Solo se puede reprogramar un turno `scheduled` o `confirmed`; uno ya cancelado, atendido o
  ausente no.
- La duración se mantiene (el fin se recalcula con el mismo largo), no se permite cambiar el
  servicio desde acá.

### Criterios de aceptación

- El turno reprogramado conserva su `id`.
- Un horario ya ocupado por el mismo profesional rechaza el cambio y el turno original no se toca.

### Estado: ✅ terminado 2026-11-29

`POST /v1/portal/appointments/:id/reschedule`, botón «Reprogramar» en `/?portal=<token>`.
Migración `0034-portal-activity-reschedule.sql` (la bitácora de actividad del portal necesitaba
admitir la acción nueva). 5 pruebas de aceptación nuevas, verificadas contra Postgres real (467 →
470 de 473 en verde).

`POR-04` (pago online) sigue correctamente pospuesto: depende del módulo `payments`, hoy vacío.

## Casos límite

| Caso                        | Qué debería pasar                  |
| --------------------------- | ---------------------------------- |
| Enlace de otro paciente     | no muestra datos ajenos            |
| Reserva en el pasado        | se rechaza con mensaje claro       |
| Límite de turnos activos    | dice que alcanzó el máximo         |
| Paciente deshabilitado      | el enlace no funciona y se explica |
| Recarga después de reservar | el turno sigue listado             |

## Cómo verificar

1. Desde `#/pacientes`, generar el enlace de un paciente.
2. Abrirlo en una pestaña privada.
3. Reservar para mañana y comprobar el aviso.
4. Evidencia: capturas del portal y de la reserva confirmada.

## Criterios de aceptación

- Sin contraseña: el enlace es la credencial y vence.
- El paciente nunca ve datos de otro paciente.
- `pnpm e2e` abre el enlace en otra pestaña y verifica la reserva o el límite.

## Ampliación (agregado 2026-11-30): la reserva y la reprogramación pasan a respetar las reglas del negocio (AGE-17)

**Hallazgo serio**: `portal.book()` insertaba el turno directo contra la base, sin pasar por
`scheduling.createAppointment`. Eso significaba que un paciente podía reservar **fuera del
horario de atención, sobre un bloqueo o un feriado, o para un servicio que el profesional no
tiene habilitado** — ninguna de las reglas de `HU-027`/`HU-030`/`HU-032` lo frenaba, aunque esas
mismas reglas sí se exigían del lado del negocio. `AGE-17` pide explícitamente "reserva por el
cliente final... **respetando reglas del negocio**": no se cumplía.

`portal.reschedule()` tenía el mismo problema, y al corregirlo apareció un segundo bug, más viejo
y sin relación con el portal: `scheduling.rescheduleAppointment` (el que usa el negocio también)
**nunca atrapaba la superposición de horario** al insertar el turno nuevo — a diferencia de
`createAppointment`, que sí lo hace. Reprogramar a un horario ya ocupado tiraba un error crudo de
Postgres (500), no un `409` entendible. Corregido en la raíz, beneficia a los dos caminos.

### Supuestos (regla 2 de `AGENTS.md`)

- **El paciente nunca tiene `allowOverbook` ni `allowServiceOverride`**: esos permisos son para
  cuando el propio negocio decide romper una regla a propósito; un paciente no tiene ese criterio
  ni ese permiso, así que cualquier conflicto se rechaza siempre, sin excepción posible.
- **`book()` ya no corre en una sola transacción**: delega la creación en
  `scheduling.createAppointment`, que abre la suya propia (anidar transacciones sobre conexiones
  distintas no es seguro). Queda una ventana de carrera muy chica entre el chequeo del cupo de
  turnos activos y el alta — aceptada a propósito: es un riesgo menor comparado con no validar
  nada de lo anterior, que es lo que había.
- **`reschedule()` sigue conservando el `id` del turno** (decisión de la ampliación anterior): en
  vez de delegar en `rescheduleAppointment` (que cambia el `id`), se agregó
  `scheduling.assertAppointmentBookable` — la misma validación, exportada para reusar sin heredar
  ese cambio de contrato.

### Criterios de aceptación

- Reservar o reprogramar sobre un bloqueo, un feriado, fuera de horario o para un servicio no
  habilitado se rechaza, sin ninguna excepción para el paciente.
- Reprogramar a un horario ya ocupado devuelve `409`, no un error interno.

### Estado: ✅ terminado 2026-11-30

`scheduling.createAppointment` ganó `assertAppointmentBookable` en su puerta pública, para reuso
desde otros módulos. 2 pruebas de aceptación nuevas en `apps/api/src/portal.test.ts` más 1 en
`apps/api/src/scheduling.test.ts` (para la reprogramación del lado del negocio), todas contra
Postgres real. 656 de 659 en verde.
