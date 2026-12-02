# HU-041 — Series y recurrencias de turnos

**Módulo**: AGE · **Prioridad**: Should · **Estado**: lista
**Cubre**: AGE-12 del análisis funcional.

## Propósito

Generar varios turnos con un patrón (todas las semanas, cada dos semanas) de una sola vez, y
poder editar o cancelar uno sin tocar el resto. Hoy cada turno se crea de a uno.

## Contrato

```http
POST /v1/scheduling/appointments/series
{ "branchId", "patientId", "serviceId", "professionalId", "resourceId"?, "startsAt", "durationMinutes",
  "intervalWeeks": 1, "occurrences": 8 }
→ 201 { seriesId, created: [{ appointmentId, startsAt }], skipped: [{ startsAt, reason }] }

GET /v1/scheduling/appointments/series/:id
→ 200 { occurrences: [...] }

POST /v1/scheduling/appointments/series/:id/cancel
→ 200 { cancelled: <cantidad> }
```

Editar o cancelar **una sola** ocurrencia no es una ruta nueva: ya son
`/v1/scheduling/appointments/:id/{status,reschedule}`, que operan sobre un turno — la serie es
solo el vínculo (`series_id`) entre varios de esos turnos.

## Escenarios

```gherkin
Escenario: la serie genera una ocurrencia por semana
  Cuando se crea una serie semanal de 8 ocurrencias
  Entonces hay 8 turnos, cada uno 7 días después del anterior, todos con el mismo series_id

Escenario: una ocurrencia en conflicto no frena a las demás
  Dada una serie donde una de las fechas ya está ocupada
  Cuando se crea la serie
  Entonces las demás se crean igual, y la que chocó queda en "skipped" con el motivo

Escenario: cancelar una ocurrencia no cancela la serie
  Dada una serie de varias ocurrencias
  Cuando se cancela una por su propio id
  Entonces las demás siguen activas

Escenario: cancelar la serie cancela lo que falta, no lo que ya pasó
  Dada una serie con ocurrencias pasadas y futuras
  Cuando se cancela la serie
  Entonces solo las futuras y no canceladas cambian de estado
```

## Supuestos (regla 2 de `AGENTS.md`)

- **La creación es "lo mejor posible", no todo-o-nada**: si una fecha de la serie choca contra
  algo (otro turno, un bloqueo), esa ocurrencia se omite y el resto se crea igual — frenar las 8
  ocurrencias de una serie semanal porque una sola fecha, dentro de dos meses, tiene un conflicto
  sería peor que avisar cuál quedó afuera y seguir. No está escrito en AGE-12, es la lectura más
  razonable de "generación de varios turnos", y queda anotado acá por si alguien lo quiere de
  otra forma.
- **Cada ocurrencia pasa por las mismas reglas que un turno suelto** (horario, bloqueos,
  feriados, sobrecupo): la serie no es un atajo que las salte.
- **Reprogramar una ocurrencia conserva su `series_id`**: sigue siendo parte de la serie, solo
  cambió de horario — es la misma lógica que ya conserva recurso y profesional al reprogramar.
- **Sin patrón mensual ni "cada N días" distinto de semanas**: el análisis funcional no especifica
  qué patrones hacen falta; se implementa el caso de uso real de un consultorio (sesiones
  semanales o quincenales de un tratamiento), que es semanas con un intervalo configurable.

## Cómo verificar

1. Crear una serie semanal de 4 ocurrencias.
2. `GET` la serie: aparecen las 4, una semana de diferencia entre cada una.
3. Cancelar la segunda por su propio id: las otras tres siguen `scheduled`.
4. Cancelar la serie entera: las dos que quedan (no canceladas, futuras) pasan a `cancelled`.

## Criterios de aceptación

- `POST .../series` genera una ocurrencia por cada fecha del patrón, separada del resto si choca.
- `GET .../series/:id` lista todas las ocurrencias de la serie.
- Cancelar una ocurrencia por su id no afecta a las demás.
- Cancelar la serie cancela las futuras y no canceladas, no las pasadas ni las ya canceladas.

## Fuera de alcance

- Editar un campo de **todas** las ocurrencias futuras de una sola vez (por ejemplo, cambiar el
  horario de la serie completa) — hoy se edita una por una.
- Patrones mensuales o por día del mes.
