# HU-042 — Lista de espera

**Módulo**: AGE · **Prioridad**: Should · **Estado**: lista
**Cubre**: AGE-13 del análisis funcional (la mitad que no depende de mensajería).

## Propósito

Anotar a un cliente que quiere un horario que hoy no está libre, con sus preferencias de día y
franja, y poder consultar qué anotados encajan cuando se libera un hueco.

## El recorte frente a AGE-13/AGE-14

AGE-13 pide, además de anotar, que "al liberarse un hueco compatible, el sistema lo sugiera".
Esta historia resuelve la sugerencia como una **consulta** que el consultorio puede hacer (o
mostrar en una pantalla) cuando quiera — no como un aviso automático al cliente, que es
exactamente lo que pide **AGE-14** ("oferta automática... respeta la política de comunicación
del cliente") y que sí depende de un proveedor de mensajería todavía sin definir. Avisar al
cliente queda fuera de esta historia a propósito.

## Contrato

```http
POST /v1/scheduling/waitlist
{ "branchId", "patientId", "serviceId", "professionalId"?, "preferredWeekdays": [1,3,5],
  "preferredFrom": "09:00", "preferredTo": "13:00" }
→ 201 { id }

GET /v1/scheduling/waitlist?branchId=...
→ 200 { entries: [...] }       -- las abiertas, de esa sucursal

POST /v1/scheduling/waitlist/:id/cancel
→ 200 { id, status: "cancelled" }

GET /v1/scheduling/waitlist/matches?branchId=...&professionalId=...&startsAt=...&endsAt=...
→ 200 { matches: [...] }       -- anotados compatibles con ese hueco puntual
```

## Escenarios

```gherkin
Escenario: anotarse en la lista de espera
  Cuando un cliente se anota con sus preferencias de día y franja
  Entonces queda en la lista, abierta, de esa sucursal

Escenario: un hueco liberado encuentra a los anotados compatibles
  Dados varios anotados con preferencias distintas
  Cuando se consulta qué encaja con un horario puntual
  Entonces vienen solo los que tienen ese día de semana entre sus preferencias y esa hora
  dentro de su franja

Escenario: cancelar la anotación la saca de la lista
  Dado un anotado
  Cuando cancela su lugar
  Entonces ya no aparece en ninguna consulta de coincidencias
```

## Supuestos (regla 2 de `AGENTS.md`)

- **"Lo sugiere" es una consulta, no un aviso**: ver el recorte de arriba. El resultado de
  `/matches` es para que el consultorio decida a quién llamar o escribir — con el canal que
  tenga hoy, no uno que AUREA mande en su nombre.
- **El profesional es una preferencia opcional**, no un filtro obligatorio: alguien puede querer
  "cualquier profesional disponible esa franja". Si se especifica, solo matchea con huecos de
  ese profesional puntual.
- **Sin expiración automática**: una anotación queda abierta hasta que se cancela a mano o
  alguien la marca atendida desde otra vía. No hay un plazo que la cierre sola — no está pedido
  y hubiera sido inventar un requisito.

## Cómo verificar

1. Anotar a dos clientes con preferencias distintas (días y franjas que no se superponen).
2. Consultar `/matches` para un hueco puntual: aparece solo el que corresponde.
3. Cancelar uno: ya no aparece ni en el listado ni en ninguna consulta de coincidencias.

## Criterios de aceptación

- Anotarse en la lista guarda día(s) y franja preferida.
- `/matches` devuelve solo los anotados cuya preferencia incluye el día de semana y la franja
  del hueco consultado (y el profesional, si lo pidieron puntual).
- Cancelar sacа de la lista y de cualquier coincidencia futura.

## Fuera de alcance

- AGE-14 (oferta automática al primero de la lista): depende de mensajería, sin definir.
- Prioridad/orden de atención entre varios anotados compatibles con el mismo hueco (no está
  especificado; se devuelven todos, ordenados por antigüedad de la anotación).
