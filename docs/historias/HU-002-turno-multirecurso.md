# HU-002 · Turno con varios recursos

## Identificación

| Campo      | Valor                                      |
| ---------- | ------------------------------------------ |
| ID         | `HU-002`                                   |
| Título     | Turno que reserva varios recursos a la vez |
| Estado     | `lista`                                    |
| Prioridad  | Must                                       |
| Dueño      | —                                          |
| Rama       | `hu/002-turno-multirecurso`                |
| Estimación | 3 días                                     |

## La historia

**Como** recepcionista
**quiero** asignar un turno que ocupe al profesional, el equipo y el consultorio en una sola
operación
**para** que no haya dos pacientes reservados sobre el mismo aparato a la misma hora.

## Por qué ahora

En estética el recurso escaso no es la persona: es el equipamiento. Un turno de HIFU necesita el
aparato y la cabina, no solo a la profesional. Si el sistema agenda por persona, el conflicto se
descubre en el pasillo.

## Requisitos que satisface

- `AGE-04` — Reserva atómica de varios recursos _(pendiente de numeración)_
- `AGE-05` — Exclusión de superposición
- `ORG-04` — Zona horaria por sucursal
- `RT-07` — Eventos de dominio

## Permisos involucrados

| Acción                  | Permiso                         | Alcance  |
| ----------------------- | ------------------------------- | -------- |
| Crear turno             | `scheduling.appointment.create` | sucursal |
| Reasignar turno         | `scheduling.appointment.update` | sucursal |
| Agenda fuera de horario | `scheduling.overbook`           | sucursal |

## Criterios de aceptación

**CA-01 · Reserva atómica**

- **Dado** un turno que requiere profesional, equipo y consultorio
- **Cuando** alguno de los tres no está disponible
- **Entonces** no se reserva **ninguno** y el turno no se crea

**CA-02 · Conflicto explicado**

- **Dado** que el equipo ya está ocupado en ese horario
- **Cuando** se intenta confirmar
- **Entonces** se rechaza indicando **cuál** recurso está en conflicto, con quién y en qué horario,
  y se sugieren dos horarios alternativos

**CA-03 · No superposición por recurso**

- **Dado** dos turnos que comparten un recurso
- **Cuando** se intenta guardar el segundo con horarios superpuestos
- **Entonces** la base rechaza la operación, aunque la validación de la aplicación haya fallado

**CA-04 · Fuera de horario**

- **Dado** un usuario sin permiso de sobrecupo
- **Cuando** intenta agendar fuera del horario de la sucursal
- **Entonces** se rechaza con el horario de atención como referencia

**CA-05 · Zona horaria**

- **Dado** dos sucursales en zonas horarias distintas
- **Cuando** se agenda a la misma hora local en cada una
- **Entonces** cada turno se muestra en su hora local correcta, incluido el cambio estacional

**CA-06 · Concurrencia**

- **Dado** dos recepcionistas que confirman el mismo recurso y horario al mismo tiempo
- **Cuando** ambas operaciones llegan juntas
- **Entonces** una prospera y la otra recibe el conflicto; nunca quedan dos turnos superpuestos

## Casos borde

- [ ] Recurso desactivado entre la selección y la confirmación
- [ ] Turno en el pasado — se rechaza salvo permiso
- [ ] Turno que cruza el cambio de horario estacional
- [ ] Paciente con dos turnos a la misma hora con recursos distintos
- [ ] Turno que requiere un cuarto recurso opcional (insumo) — no participa de la atomicidad
- [ ] Cancelación del turno libera los tres recursos

## Datos de prueba

Dos sucursales en zonas distintas, tres equipos, dos consultorios y un profesional con horario
reducido. Semana con un turno ya reservado en el equipo principal.

## Fuera de alcance

- Series y recurrencias (historia aparte)
- Lista de espera
- Recordatorios automáticos
- Arrastrar y soltar en la agenda (historia de interfaz)

## QA manual

1. Crear un turno con profesional, equipo y consultorio libres → se crea y ocupa los tres.
2. Intentar otro turno con el mismo equipo y horario → rechazo que nombra el recurso en conflicto.
3. Intentar agendar fuera del horario de atención → rechazo con el horario.
4. Agendar en la segunda sucursal a la misma hora local → se muestra en su hora local.
5. Cancelar el turno → los tres recursos quedan libres.
6. Revisar la auditoría → figura creación y cancelación con usuario y fecha.

## Notas y decisiones

- La garantía de no superposición vive en la **base** (restricción de exclusión), no solo en la
  aplicación. Es la única forma de que dos peticiones simultáneas no la violen.
- Los recursos opcionales no participan de la atomicidad: si faltan, el turno se crea con aviso.
- **Implementado 2026-12-01.** `scheduling.appointment_resource` es la tabla nueva: una fila por
  recurso ocupado, con su propia restricción de exclusión (`EXCLUDE USING gist`). El turno sigue
  guardando un `resource_id` único (el primero de la lista) para no romper las pantallas que ya lo
  leen; la lista completa vive en la tabla nueva.
- **Supuesto no confirmado (regla 2 de AGENTS.md):** CA-02 pide que, ante un conflicto, se
  "sugieran dos horarios alternativos". Se implementó la mitad verificable de la historia — el
  rechazo nombra el recurso ocupado — pero la sugerencia de horarios alternativos es un algoritmo
  distinto (buscar un hueco libre simultáneo en N recursos) y queda **fuera de esta entrega**,
  anotado en `docs/pendientes.md`. Se siguió sin esperar confirmación porque bloquear toda la
  historia por esa única cláusula, cuando el resto es verificable y de valor inmediato, no
  compensaba la demora.
- Reprogramar (`rescheduleAppointment`) arrastra todos los recursos del turno original, leídos de
  `appointment_resource` (no solo el primero).

## Definición de terminado

- [x] CA-01, CA-03, CA-04, CA-05 y CA-06 automatizados (`apps/api/src/scheduling.test.ts`,
      describe "reserva con varios recursos")
- [~] CA-02: el conflicto nombra el recurso ocupado; la sugerencia de dos horarios alternativos
      queda pendiente (ver nota arriba y `pendientes.md`)
- [x] Restricción de exclusión en la base, verificada por una prueba que la escribe directo y sin
      pasar por la aplicación
- [ ] Eventos `AppointmentScheduled` y `AppointmentCancelled` documentados — ya existían como
      `scheduling.appointment.created`/`.cancelled` antes de esta historia; no se agregó ninguno
      nuevo específico para multirrecurso
- [x] `estado.md` y `pendientes.md` actualizados
- [ ] QA manual registrado — pendiente de una pasada manual en el navegador; la pantalla de agenda
      todavía no tiene selector de varios recursos en la interfaz (API lista, UI no)
