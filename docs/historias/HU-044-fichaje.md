# HU-044 — Fichaje del personal

**Módulo**: HR · **Prioridad**: Should · **Estado**: lista
**Cubre**: RRH-05 del análisis funcional.

Primera historia real del módulo `hr` — hasta ahora era un scaffold vacío (`MODULE_NAME = "hr"`,
sin ninguna tabla ni caso de uso).

## Propósito

Registrar entrada y salida de un profesional, y poder corregir un fichaje mal cargado sin perder
el dato original ni el motivo del cambio.

## Contrato

```http
POST /v1/hr/time-entries
{ "professionalId", "kind": "check_in" | "check_out", "recordedAt"? }
→ 201 { id }

GET /v1/hr/time-entries?professionalId=...&from=...&to=...
→ 200 { entries: [{ id, kind, recordedAt, status, corrects, correctionReason }, ...] }

POST /v1/hr/time-entries/:id/correct
{ "recordedAt", "reason" }
→ 201 { id }   -- el fichaje nuevo; el original queda, marcado "superseded"
```

## Escenarios

```gherkin
Escenario: fichar entrada y salida
  Cuando un profesional ficha su entrada y, más tarde, su salida
  Entonces quedan dos registros, cada uno con su hora

Escenario: corregir un fichaje conserva el original
  Dado un fichaje ya cargado
  Cuando se corrige con una hora distinta y un motivo
  Entonces el original sigue existiendo (marcado "superseded", con la hora que tenía) y el nuevo
  queda vinculado a él, con el motivo

Escenario: corregir sin motivo se rechaza
  Cuando se intenta corregir un fichaje sin explicar por qué
  Entonces se rechaza

Escenario: la corrección necesita autorización
  Cuando alguien sin el permiso de corrección intenta corregir un fichaje
  Entonces se rechaza, aunque pueda fichar entradas y salidas normalmente
```

## Supuestos (regla 2 de `AGENTS.md`)

- **`professionalId` es explícito en el pedido**, no se resuelve del usuario que fichó: el mismo
  criterio que ya usan comisiones y turnos (se opera sobre un profesional, no sobre "quien está
  logueado") — además permite que recepción fiche en un dispositivo compartido.
- **Corregir es un permiso distinto de fichar** (`hr.time_entry.correct`, separado de
  `hr.time_entry.write`): "corrección autorizada" implica que no cualquiera que puede fichar
  puede además reescribir el historial de alguien.
- **"Corregido" es un estado, no un borrado**: el fichaje original pasa a `superseded` pero
  conserva su `recorded_at` tal cual se cargó. El nuevo fichaje queda enlazado por `corrects_id`.
  Mismo patrón que ya usan `records.record` (enmiendas) y `documents.document` (versiones).
- **Sin cálculo de horas trabajadas ni alertas de llegada tarde**: RRH-05 pide registrar entrada,
  salida y corrección — no pide un reporte de horas ni políticas de puntualidad, y no se inventó
  ninguno de los dos.

## Cómo verificar

1. Fichar entrada y salida de un profesional.
2. `GET` sus fichajes: aparecen los dos, `status: "active"`.
3. Corregir la entrada con otra hora y motivo.
4. `GET` de nuevo: la entrada original aparece `"superseded"` con su hora vieja; hay un fichaje
   nuevo con la hora corregida, el motivo, y `corrects` apuntando al original.

## Criterios de aceptación

- Fichar entrada/salida crea un registro con su hora.
- Corregir sin motivo se rechaza.
- Corregir sin el permiso de corrección se rechaza.
- Corregir conserva el original (marcado, no borrado) y vincula el nuevo fichaje a él.

## Fuera de alcance

- Cálculo de horas trabajadas, llegadas tarde o reportes de asistencia.
- Fichaje biométrico o por geolocalización — es un registro manual con hora.
