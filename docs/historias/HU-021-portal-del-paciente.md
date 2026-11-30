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
