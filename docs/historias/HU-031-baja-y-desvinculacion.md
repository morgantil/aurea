# HU-031 — Baja y desvinculación

**Módulo**: RRH · **Prioridad**: Must · **Estado**: lista
**Cubre**: RRH-08 (baja y desvinculación) del análisis funcional.

## Propósito

Que dar de baja a alguien sea un hecho, no una ilusión: que de verdad no pueda seguir usando el
sistema (ni con la sesión que ya tenía abierta), y que sus turnos futuros no se pierdan en el
limbo de "asignados a alguien que ya no está".

## El hueco, y un bug real encontrado en el camino

No existía ningún camino para dar de baja a un usuario. Pero además, al investigar, apareció un
bug real: `iam.app_user.status` ya admite `'disabled'` desde el esquema original y `login()` ya
rechaza a un usuario que no está `'active'` — **pero `sessionUser()` (la que valida el token en
cada request) nunca mira el `status`**, solo si la sesión no está revocada y no expiró. Si alguien
deshabilitara un usuario a mano hoy, con la sesión que ya tenía abierta **seguiría pudiendo operar
hasta 12 horas** (la duración de la sesión) — "revoca accesos" no era cierto ni para el caso que
ya existía.

## Contrato propuesto

```http
POST /v1/iam/users/:id/offboard
{ "reason": "renunció" }
→ 200 { "userId": "…", "unassignedAppointments": 3 }

GET /v1/scheduling/appointments/unassigned?branchId=…
→ 200 { "appointments": [ { "id": "…", "startsAt": "…", "patientName": "…", "serviceName": "…" } ] }
```

## Escenarios

```gherkin
Escenario: no puede iniciar sesión nunca más
  Dado un usuario dado de baja
  Cuando intenta iniciar sesión
  Entonces se rechaza

Escenario: la sesión que ya tenía abierta también se corta
  Dado un usuario con una sesión activa
  Cuando se lo da de baja
  Entonces esa misma sesión deja de ser válida en el siguiente pedido

Escenario: sus turnos futuros quedan sin asignar
  Dado un profesional con turnos futuros agendados
  Cuando se lo da de baja
  Entonces esos turnos quedan sin profesional asignado
  Y aparecen en el listado de turnos sin asignar
  Y un turno ya atendido o cancelado no se toca

Escenario: no se da de baja al último administrador
  Dado que el usuario es el único administrador del negocio
  Cuando se intenta dar de baja
  Entonces se rechaza
```

## Supuestos (regla 2 de `AGENTS.md`)

- **"Reasigna cartera" queda fuera de esta historia.** No existe hoy ningún vínculo de
  "propiedad" entre un paciente y un asesor/profesional (el alcance de permiso `cartera` se
  resuelve siempre como si fuera de todo el negocio — otro hallazgo de hoy, pero resolverlo
  implica diseñar esa propiedad desde cero, no es parte de dar de baja a alguien). Lo que sí tiene
  un dato real para actuar — los turnos futuros de un profesional — se resuelve acá.
- **Solo se desasignan turnos *futuros* y en estado abierto** (`scheduled`, `confirmed`,
  `in_room`): uno ya `attended`, `no_show`, `cancelled` o `rescheduled` es historia, no se toca.
- **`professional_id` pasa a admitir nulo** en `scheduling.appointment`: antes de esta historia
  era obligatorio porque no existía ningún camino para que un turno se quedara sin profesional.
- **El propio dar de baja no revierte roles ni permisos**: la persona deja de poder entrar, pero
  sus asignaciones de rol quedan en el historial (consistente con "conserva el historial").
- **Reasignar el turno a otro profesional es una acción aparte**, no de esta historia: el listado
  de turnos sin asignar es el paso que hace falta antes; moverlos a alguien nuevo usa la reprogramación
  que ya existe (`HU-020`/reschedule), que puede necesitar admitir cambiar de profesional — se
  anota en `pendientes.md`, no se inventa acá.

## Casos límite

| Caso                                              | Qué debería pasar                                  |
| --------------------------------------------------| ---------------------------------------------------- |
| Dar de baja a quien no es profesional              | no hay turnos que desasignar, el resto funciona igual |
| Dar de baja dos veces                              | no falla, no vuelve a desasignar lo ya desasignado  |
| Turno ya atendido de un profesional dado de baja   | no se toca                                          |

## Cómo verificar

1. Crear un profesional con turnos futuros, iniciar sesión como él.
2. Darlo de baja.
3. Confirmar que su sesión ya no responde y que no puede loguearse de nuevo.
4. Confirmar que sus turnos futuros abiertos aparecen en el listado de sin asignar.

## Criterios de aceptación

- Un usuario dado de baja no puede iniciar sesión nueva ni seguir usando una sesión existente.
- Sus turnos futuros en estado abierto quedan sin profesional y aparecen en el listado.
- No se puede dar de baja al último administrador.

## Fuera de alcance

- Reasignación de cartera de pacientes (no existe el vínculo de propiedad; ver supuesto).
- Acción de reasignar un turno sin asignar a un profesional nuevo (listarlo sí, moverlo no).
- Pantalla propia en la interfaz.
