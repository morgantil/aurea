# HU-032 — Horario propio del profesional, con excepciones por fecha

**Módulo**: RRH · **Prioridad**: Must · **Estado**: lista
**Cubre**: RRH-03 (horarios y disponibilidad) del análisis funcional.
**Se apoya en**: `HU-027` (horario de atención, bloqueos y feriados por sucursal).

## Propósito

Que la disponibilidad de un profesional refleje **su propio horario**, no el general de la
sucursal: alguien que solo atiende las tardes no debería ofrecer huecos a la mañana solo porque la
sucursal abre temprano para otros.

## El hueco

`HU-027` resolvió el horario **por sucursal**. No hay forma de que un profesional tenga su propio
horario distinto, ni de marcar una excepción puntual (por ejemplo, que un día específico entre más
tarde o no atienda).

## Contrato propuesto

```http
POST /v1/scheduling/business-hours
{ "branchId": "…", "weekday": 1, "opensAt": "09:00", "closesAt": "18:00", "professionalId": "…" }
→ si se manda professionalId, es la plantilla propia de ese profesional, no la de la sucursal

POST /v1/scheduling/schedule-exceptions
{ "professionalId": "…", "date": "2026-12-24", "opensAt": "09:00", "closesAt": "13:00" }
{ "professionalId": "…", "date": "2026-12-25", "closed": true }

GET /v1/scheduling/schedule-exceptions?professionalId=…
```

## Escenarios

```gherkin
Escenario: horario propio pisa el de la sucursal
  Dado que la sucursal abre de 09:00 a 20:00
  Y el profesional tiene su propia plantilla de 14:00 a 20:00 ese día de semana
  Cuando pido su disponibilidad
  Entonces no hay huecos antes de las 14:00, aunque la sucursal esté abierta

Escenario: sin plantilla propia, se usa la de la sucursal
  Dado un profesional sin ninguna plantilla propia declarada
  Cuando pido su disponibilidad
  Entonces se respeta el horario general de la sucursal, igual que antes de esta historia

Escenario: excepción puntual de horario
  Dado el profesional con su plantilla habitual
  Y una excepción cargada para una fecha puntual con otro horario
  Cuando pido su disponibilidad justo ese día
  Entonces se usa el horario de la excepción, no la plantilla habitual

Escenario: excepción de día no laborable
  Dado una excepción marcada "closed" para una fecha
  Cuando pido su disponibilidad ese día
  Entonces no hay ningún hueco, sin importar la plantilla ni el horario de la sucursal
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Orden de resolución, de más específico a más general**: excepción de la fecha puntual →
  plantilla propia del profesional para ese día de semana → plantilla de la sucursal → sin
  restricción. Mismo criterio que ya usa `AGE-18` para bloqueos: lo más específico gana.
- **La excepción es por profesional, no por sucursal**: una sucursal entera cerrada un día
  (feriado) ya lo resuelve `scheduling.holiday` de `HU-027`; esto es para cuando solo esa persona
  cambia su horario habitual.

## Casos límite

| Caso                                                                | Qué debería pasar                              |
| ------------------------------------------------------------------- | ---------------------------------------------- |
| Profesional con plantilla propia y feriado de sucursal el mismo día | gana el feriado: nadie atiende ese día         |
| Dos plantillas para el mismo profesional y día de semana            | la segunda reemplaza a la primera (upsert)     |
| Excepción para una fecha sin plantilla previa                       | se aplica igual, no depende de tener plantilla |

## Cómo verificar

1. Cargar una plantilla propia para un profesional, distinta a la de su sucursal.
2. Pedir su disponibilidad: respeta la propia, no la de la sucursal.
3. Cargar una excepción para una fecha puntual y repetir: usa la excepción.

## Criterios de aceptación

- Con plantilla propia, la disponibilidad del profesional ignora el horario de la sucursal.
- Sin plantilla propia, sigue usando el de la sucursal (no rompe `HU-027`).
- Una excepción de fecha puntual tiene prioridad sobre cualquier plantilla.

## Fuera de alcance

- Pantalla propia en la interfaz (API only).
- Notificar al profesional cuando se le carga una excepción.
