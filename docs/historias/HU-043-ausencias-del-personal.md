# HU-043 — Bloqueos y ausencias del personal

**Módulo**: RRH · **Prioridad**: Must · **Estado**: lista
**Cubre**: RRH-04 del análisis funcional (la parte que no depende de mensajería).

## Propósito

Cargar unas vacaciones o una licencia para un profesional y saber, **en el momento**, qué turnos
ya agendados quedan en conflicto — hoy `createBlock` ya existe (se usa desde `HU-027`), pero
inserta el bloqueo a ciegas: no mira si hay turnos ya confirmados en esa ventana, y nadie se
entera hasta que el paciente llega y el profesional no está.

## El recorte frente a RRH-04

RRH-04 pide también que la ausencia "notifique a los afectados". Esta historia identifica los
turnos en conflicto (lo que de verdad importa para decidir qué hacer) pero no manda ningún
aviso — eso depende de un adaptador de mensajería real, que todavía no está definido. Avisar
queda fuera, documentado, no inventado.

## Contrato

```http
POST /v1/scheduling/blocks
{ "branchId", "professionalId"?, "resourceId"?, "startsAt", "endsAt", "reason" }
→ 201 { id, conflicts: [{ appointmentId, startsAt, patientName, serviceName }, ...] }
```

No es una ruta nueva: `POST /v1/scheduling/blocks` ya existía (`HU-027`); ahora además identifica
y devuelve los turnos en conflicto en la misma respuesta.

## Escenarios

```gherkin
Escenario: cargar una ausencia sin turnos previos no encuentra nada
  Cuando se carga un bloqueo sobre una ventana sin turnos
  Entonces el bloqueo se crea con conflicts: []

Escenario: cargar una ausencia identifica los turnos ya agendados
  Dados turnos confirmados de un profesional dentro de la ventana que se va a bloquear
  Cuando se carga el bloqueo
  Entonces el bloqueo se crea igual, y la respuesta lista esos turnos como conflicto

Escenario: un turno cancelado no es un conflicto
  Dado un turno cancelado dentro de la ventana
  Cuando se carga el bloqueo
  Entonces ese turno no aparece entre los conflictos

Escenario: el bloqueo no cancela ni reasigna los turnos en conflicto
  Cuando se carga un bloqueo con turnos en conflicto
  Entonces esos turnos siguen existiendo, con su estado sin cambios — es una decisión del
  consultorio qué hacer con ellos, no algo automático
```

## Supuestos (regla 2 de `AGENTS.md`)

- **El bloqueo se crea igual, aunque haya conflictos**: la historia pide *identificarlos*, no
  impedir la ausencia porque haya turnos encima — quien carga la licencia ya sabe que existe el
  conflicto, lo que necesita es la lista para reasignar, no un bloqueo de la operación.
- **No se toca ningún turno**: ni se cancela, ni se reasigna, ni cambia de estado. Es información
  para que una persona decida, siguiendo el mismo criterio que ya usa `RRH-08` (desvincular a un
  profesional deja sus turnos "sin asignar" para que alguien los reasigne, no los cancela solo).
- **"Notifica a los afectados" queda fuera**: depende de un proveedor de mensajería real, todavía
  sin definir (mismo bloqueo que `AGE-14`, `COM`).

## Cómo verificar

1. Agendar un turno confirmado de un profesional, una semana a futuro.
2. Cargar un bloqueo para ese profesional que incluya esa fecha.
3. La respuesta trae ese turno en `conflicts`.
4. El turno sigue `confirmed` — no cambió de estado.

## Criterios de aceptación

- `POST /v1/scheduling/blocks` identifica los turnos (no cancelados) que se superponen con la
  ventana del bloqueo, para ese profesional o ese recurso.
- El bloqueo se crea siempre, con o sin conflictos.
- Ningún turno en conflicto cambia de estado por el solo hecho de crearse el bloqueo.

## Fuera de alcance

- Notificar a los afectados (depende de mensajería, sin definir).
- Reasignación automática o sugerida de los turnos en conflicto.
