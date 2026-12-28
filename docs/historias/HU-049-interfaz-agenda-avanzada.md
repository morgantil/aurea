| Campo         | Valor                                         |
| ------------- | --------------------------------------------- |
| **Módulo**    | AGE (interfaz) + AGE-04 (recursos, backend)   |
| **Prioridad** | Should (`AGE-12`, `AGE-13`) / Must (`AGE-04`) |
| **Estado**    | lista                                         |
| **Cubre**     | `AGE-04`, `AGE-12`, `AGE-13`                  |

## Propósito

Reserva atómica de varios recursos (`AGE-04`), series de turnos (`AGE-12`) y lista de espera
(`AGE-13`) ya tenían API y base construidas (`HU-002`, `HU-041`, `HU-042`), pero ninguna tenía
pantalla: `apps/web` solo agendaba un turno simple. Esta historia agrega esas tres pantallas.

De las tres, `AGE-04` tenía además un hueco de backend: la tabla `scheduling.resource` (salas,
camillas, equipos) existía y ya se podía _referenciar_ al agendar (`resourceId`/`resourceIds`),
pero no había ninguna ruta para **darlos de alta ni listarlos** — nadie podía cargar un recurso
sin escribir SQL a mano, el mismo hueco que ya se había encontrado y cerrado para profesionales
(`HU-025`). Esta historia lo cierra igual.

## Contrato

```http
POST /v1/scheduling/resources
{ "branchId", "name", "kind": "room" | "equipment" | "chair" }
→ 201 { resourceId }

GET /v1/scheduling/resources?branchId=...
→ 200 { resources: [{ id, name, kind, active }, ...] }
```

El resto ya existía, sin cambios de forma:

- `POST /v1/scheduling/appointments` con `resourceIds: string[]` (`AGE-04`)
- `POST /v1/scheduling/appointments/series`, `GET .../series/:id`, `POST .../series/:id/cancel` (`AGE-12`)
- `POST /v1/scheduling/waitlist`, `GET /v1/scheduling/waitlist`, `GET /v1/scheduling/waitlist/matches`, `POST /v1/scheduling/waitlist/:id/cancel` (`AGE-13`)

## Escenarios

```gherkin
Escenario: se da de alta un recurso y queda disponible para agendar
  Cuando se crea un recurso ("Camilla 1", tipo "equipment") de una sucursal
  Entonces aparece en la lista de recursos de esa sucursal

Escenario: agendar con dos recursos a la vez es atómico
  Dado un turno que necesita una camilla y un equipo de depilación
  Cuando se agenda eligiendo los dos recursos
  Entonces el turno se crea solo si los dos están libres en ese horario; si uno está ocupado,
    no se agenda ninguno

Escenario: se arma una serie de turnos semanales
  Cuando se completan paciente, tratamiento, profesional, primer horario, intervalo y cantidad
  Entonces se crean los turnos de la serie, y se puede cancelar la serie completa desde la pantalla

Escenario: se anota a alguien en lista de espera y se consultan coincidencias
  Cuando no hay horario disponible y se anota al paciente con sus franjas preferidas
  Entonces queda en la lista de espera de la sucursal; al liberarse un horario compatible,
    aparece como candidato en "coincidencias" (no se le avisa solo, eso es `AGE-14`, fuera de
    alcance, bloqueado por mensajería)
```

## Supuestos (regla 2 de AGENTS.md)

- **Alta de recursos**: se construyó con el mismo criterio que `HU-025` (alta de profesionales) —
  nombre y tipo (`room`/`equipment`/`chair`, los tres que ya admite la tabla), sin más campos. No
  se agregó baja/edición: no está pedida y el turno ya se resuelve sin ella.
- **Selector de recursos en el alta de turno**: opcional y oculto si la sucursal no tiene recursos
  cargados — la mayoría de los turnos de un centro de estética no necesitan reservar una sala o
  equipo aparte, así que no se le agrega un campo más al flujo más frecuente de la agenda.
- **Serie de turnos**: el intervalo es semanal con una cantidad de semanas fija (igual que ya
  define `createAppointmentSeries` en `HU-041`) — la pantalla no inventa una recurrencia mensual o
  diaria porque la API no la tiene.
- **Lista de espera**: la pantalla de "coincidencias" es una consulta manual (quien atiende la
  mira y decide a quién llamar) — no se construyó ningún envío automático, eso es `AGE-14`,
  explícitamente bloqueado por mensajería sin definir desde `HU-042`.

## Cómo verificar

1. Cargar un recurso nuevo desde la agenda → aparece en el selector al agendar un turno.
2. Agendar un turno eligiendo dos recursos a la vez; intentar agendar otro turno superpuesto
   usando uno de esos dos recursos → se rechaza.
3. Crear una serie de 4 turnos semanales → aparecen los 4 en la agenda de sus respectivos días;
   cancelar la serie → los 4 se cancelan.
4. Anotar a un paciente en lista de espera; liberar un horario compatible (cancelar otro turno) y
   consultar "coincidencias" → aparece el paciente anotado.

## Criterios de aceptación

- Existe alta y listado de recursos por sucursal.
- Se puede agendar un turno eligiendo más de un recurso desde la pantalla, y la reserva es
  atómica (todo o nada).
- Se puede crear y cancelar una serie de turnos desde la pantalla.
- Se puede anotar, listar, cancelar y consultar coincidencias de la lista de espera desde la
  pantalla.

## Fuera de alcance

- Edición o baja de un recurso ya creado.
- Aviso automático a quien está en lista de espera (`AGE-14`).
- Recurrencias que no sean semanales.
- Sala de espera, check-in y pantalla de llamado (requieren una decisión de arquitectura en
  tiempo real, no solo pantalla).
