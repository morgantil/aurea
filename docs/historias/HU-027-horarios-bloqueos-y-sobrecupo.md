# HU-027 — Horarios de atención, bloqueos, feriados y sobrecupo

**Módulo**: AGE · **Prioridad**: Must · **Estado**: lista
**Cubre**: AGE-06 (disponibilidad y huecos), AGE-18 (bloqueos y feriados), AGE-19 (sobrecupo con
permiso), del análisis funcional.

## Propósito

Que la disponibilidad que se ofrece sea real: ningún hueco libre cae fuera del horario de la
sucursal, encima de un bloqueo del profesional/recurso, o en un feriado. Y que, cuando hace falta
romper esa regla a propósito (una urgencia, un pedido especial), sea una excepción explícita con
permiso y motivo, no un agujero en la validación.

## El hueco

`availability()` (`packages/modules/scheduling/src/application/appointment.ts`) solo mira los
turnos ya agendados contra la ventana `dayStart`/`dayEnd` que manda quien llama — no existe ningún
concepto de horario de atención, bloqueo ni feriado en el esquema. `createAppointment` tampoco los
valida: hoy se puede agendar un turno a cualquier hora, cualquier día, aunque la sucursal esté
cerrada o el profesional tenga el día bloqueado.

## Contrato propuesto

```http
POST /v1/scheduling/business-hours
{ "branchId": "…", "weekday": 1, "opensAt": "09:00", "closesAt": "18:00" }

GET /v1/scheduling/business-hours?branchId=…

POST /v1/scheduling/holidays
{ "branchId": "…", "date": "2026-12-25", "name": "Navidad" }

GET /v1/scheduling/holidays?branchId=…

POST /v1/scheduling/blocks
{ "branchId": "…", "professionalId": "…", "startsAt": "…", "endsAt": "…", "reason": "licencia" }

GET /v1/scheduling/blocks?branchId=…

POST /v1/scheduling/appointments
{ ..., "overbookReason": "pedido urgente del médico" }   // solo si hay conflicto Y permiso
```

## Escenarios

```gherkin
Escenario: huecos respetan el horario de la sucursal
  Dado un horario de 09:00 a 18:00 para la sucursal
  Cuando pido la disponibilidad del día
  Entonces no aparece ningún hueco antes de las 09:00 ni después de las 18:00

Escenario: huecos respetan un bloqueo del profesional
  Dado un bloqueo del profesional de 10:00 a 12:00
  Cuando pido su disponibilidad
  Entonces no aparece ningún hueco dentro de ese rango

Escenario: huecos respetan un feriado de la sucursal
  Dado un feriado cargado para la sucursal en una fecha
  Cuando pido la disponibilidad de ese día
  Entonces no hay ningún hueco disponible

Escenario: agendar sobre un bloqueo se rechaza sin permiso
  Dado un bloqueo vigente en ese horario
  Cuando intento agendar un turno sin el permiso de sobrecupo
  Entonces se rechaza y el aviso dice que hay un bloqueo

Escenario: sobrecupo con permiso y motivo
  Dado el mismo bloqueo
  Cuando agendo con el permiso de sobrecupo y un motivo
  Entonces el turno se crea y el motivo queda guardado

Escenario: sin horario configurado, no se frena nada
  Dado que la sucursal no tiene horario cargado
  Cuando agendo un turno a cualquier hora
  Entonces se acepta igual — la ausencia de configuración no es una restricción
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Sin horario configurado, la sucursal está abierta siempre.** El análisis funcional no dice qué
  pasa antes de configurar nada; se elige no frenar, mismo criterio que ya usa `billing.assertCanAdd`
  cuando no hay plan: una ausencia de configuración nunca es una restricción sorpresa.
- **El feriado es por sucursal entera**, no por profesional: bloquea el día completo para
  cualquiera que atienda en esa sucursal.
- **El bloqueo es flexible en su alcance**: con `professionalId` bloquea solo a esa persona; con
  `resourceId` solo ese recurso; sin ninguno de los dos, bloquea toda la sucursal (un cierre
  extraordinario, por ejemplo).
- **El motivo del sobrecupo se guarda en el turno** (`overbook_reason`), no en una tabla aparte:
  es un dato chico y no tiene vida propia fuera del turno que lo originó.
- **El permiso de sobrecupo se verifica como un hecho, no como un gate de toda la ruta**: la ruta
  de alta de turno sigue abierta a quien tenga `scheduling.appointment.write`; el permiso de
  sobrecupo (`scheduling.overbook`) solo importa si de verdad hay un conflicto que superar.

## Casos límite

| Caso                                          | Qué debería pasar                                 |
| ---------------------------------------------- | -------------------------------------------------- |
| Turno que empieza antes y termina dentro del bloqueo | se rechaza: hay superposición parcial        |
| Dos horarios para la misma sucursal y día      | el segundo reemplaza al primero (upsert)           |
| Sobrecupo con permiso pero sin motivo           | se rechaza: el motivo es obligatorio               |
| Bloqueo de sucursal entera (sin profesional ni recurso) | afecta a todos los turnos de esa sucursal   |

## Cómo verificar

1. Cargar un horario de sucursal y pedir disponibilidad fuera de ese rango: no aparece.
2. Cargar un bloqueo y repetir: el hueco bloqueado no aparece.
3. Intentar agendar sobre el bloqueo sin permiso: rechazado. Con permiso y motivo: se crea.

## Criterios de aceptación

- `availability()` nunca ofrece un hueco que caiga fuera de horario, sobre un bloqueo o un feriado.
- `createAppointment` rechaza un conflicto sin el permiso de sobrecupo, y lo acepta con permiso y
  motivo, guardando ese motivo.
- Pruebas de dominio (cálculo puro) y de aceptación (contra Postgres real) para los seis escenarios.

## Fuera de alcance

- Pantalla propia en la interfaz para configurar horarios/bloqueos/feriados (por ahora, API only).
- Series y recurrencias de bloqueos (AGE-12, historia aparte).
- Feriados nacionales cargados automáticamente desde un calendario externo.
