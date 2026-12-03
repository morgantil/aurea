| Campo         | Valor                     |
| ------------- | ------------------------- |
| **Módulo**    | AGE                       |
| **Prioridad** | Must (`AGE-10`, `AGE-11`) |
| **Estado**    | lista                     |
| **Cubre**     | `AGE-10`, `AGE-11`        |

## Propósito

Marcar la llegada de un cliente (con turno o sin él) a la sala de espera, y una pantalla pública
en la sucursal que muestra a quién se está llamando y quiénes siguen — sin sesión, actualizada
sola cada pocos segundos.

Estas dos quedaron fuera del alcance de `HU-049` por una lectura apresurada ("necesitan
arquitectura en tiempo real"): releyendo el criterio de aceptación real de `AGE-11` — "se
actualiza en pocos segundos" —, alcanza con que la pantalla pública vuelva a pedir los datos cada
pocos segundos. No hace falta un socket ni un proveedor nuevo.

## Contrato

```http
POST /v1/scheduling/checkins
{ "branchId", "patientId", "appointmentId"? }
→ 201 { id, ticketNumber }

GET /v1/scheduling/checkins?branchId=...
→ 200 { entries: [{ id, patient_name, appointment_id, kind, ticket_number, status, checked_in_at, called_at }, ...] }

POST /v1/scheduling/checkins/:id/call
→ 200 { id, status: "called" }

POST /v1/scheduling/checkins/:id/complete
→ 200 { id, status: "done" }

GET /v1/scheduling/checkins/public?branchId=...
→ 200 { current: { ticketNumber } | null, next: [{ ticketNumber }, ...] }
```

## Escenarios

```gherkin
Escenario: un cliente con turno llega y se lo registra en la sala de espera
  Dado un turno agendado o confirmado
  Cuando se registra su llegada
  Entonces el turno pasa a "en sala" (el mismo estado que ya existía) y aparece en la sala de
    espera con un número de turno

Escenario: un cliente sin turno (espontáneo) llega
  Cuando se lo registra sin indicar un turno
  Entonces queda en la sala de espera igual, identificado como espontáneo

Escenario: llamar a alguien lo saca de "esperando" y lo pone en la pantalla pública
  Cuando se llama a quien está primero en la cola
  Entonces la pantalla pública (sin sesión) muestra su número como "llamado actual"

Escenario: terminar la atención lo saca de la sala de espera
  Cuando se marca como atendido
  Entonces deja de aparecer en la lista de espera y en la pantalla pública

Escenario: la pantalla pública no expone datos del cliente
  Cuando se consulta la pantalla pública
  Entonces solo se ven números de turno, nunca nombres — ver Supuestos
```

## Supuestos (regla 2 de AGENTS.md)

- **Qué es "actualizada en pocos segundos"**: se interpretó literal — la pantalla pública vuelve a
  pedir los datos por polling cada pocos segundos (ya es el patrón que usa el resto de `apps/web`,
  por ejemplo la agenda con su botón "Actualizar"). No se construyó un canal en tiempo real
  (WebSocket/SSE): el criterio de aceptación no lo exige, solo pide que se actualice rápido.
- **La pantalla pública no muestra nombres**: el análisis funcional no lo dice explícitamente, pero
  es una pantalla sin sesión, visible por cualquiera en la sala de espera — mostrar el nombre
  completo de un paciente ahí sería exponer un dato de salud/identidad sin necesidad. Se generó un
  número de turno correlativo por sucursal y por día en su lugar; el nombre completo solo lo ve el
  staff autenticado en la lista interna.
- **Quién define el número de turno**: correlativo por sucursal, reiniciado cada día
  (`row_number()` sobre los check-ins del día), no editable a mano.
- **Reutiliza el estado `in_room` que ya existía** (`APPOINTMENT_STATUSES`) para quien tiene turno
  — "registrar la llegada" transiciona el turno al mismo estado que ya marcaba "en sala"; no se
  inventó un estado nuevo paralelo. La fila de `scheduling.checkin` es la cola unificada (turno +
  espontáneo) que necesita la pantalla pública, no un reemplazo de ese estado.
- **Un espontáneo sigue siendo un paciente dado de alta**: "cliente sin turno" se interpretó como
  "sin turno agendado", no "sin ficha en el sistema" — se le pide elegir o dar de alta el paciente
  (como en cualquier otra pantalla), no se inventó un modo anónimo.

## Cómo verificar

1. Agendar un turno, registrar su llegada → el turno pasa a "en sala"; aparece en la sala de
   espera con un número de turno.
2. Registrar la llegada de un paciente sin turno → aparece igual, marcado "espontáneo".
3. Llamar al primero de la cola → la pantalla pública (sin headers de sesión) muestra ese número
   como "llamado actual" y dos siguientes en espera.
4. Marcar como atendido → desaparece de la sala de espera y de la pantalla pública.
5. Confirmar que la pantalla pública nunca devuelve `patient_name` en su respuesta.

## Criterios de aceptación

- Un cliente con turno y uno sin turno se pueden registrar en la sala de espera.
- Existe una vista pública, sin sesión, que muestra el llamado actual y los siguientes, pensada
  para refrescarse sola cada pocos segundos.
- La vista pública no expone datos identificatorios del cliente.

## Fuera de alcance

- Múltiples "boxes"/consultorios llamando en paralelo (una sola cola por sucursal).
- Reordenar manualmente la cola o dar prioridad.
- Sonido o animación en la pantalla pública (eso es presentación, no esta historia).
- Notificación al celular del cliente cuando lo llaman (necesitaría mensajería, fuera de alcance
  igual que `AGE-14`).
