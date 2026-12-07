# HU-092 · Automatizaciones por evento

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | COM (COM-03) |
| **Prioridad** | Must         |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `COM-03` no existía: lo construido eran
automatismos fijos y hardcodeados (recordatorio de turno, `HU-055`), no reglas que el negocio
pudiera activar o desactivar. Esta historia agrega el motor genérico que falta.

La condición se mantiene deliberadamente simple: un campo del payload del evento debe igualar un
valor (por ejemplo, `to = "attended"` para `scheduling.appointment.status_changed`). No es una
expresión arbitraria — el análisis funcional no describe un segundo caso de uso que pida más que
eso, y `AGENTS.md` pide no abstraer sin él.

## Gherkin

```gherkin
Escenario: una automatización desactivada no envía nada
  Dada una automatización inactiva para un evento
  Cuando ese evento ocurre
  Entonces no se encola ningún mensaje

Escenario: activarla no dispara retroactivamente
  Dado un evento que ya ocurrió antes de crear la automatización
  Cuando la automatización se crea después
  Entonces ese evento viejo no genera ningún mensaje — solo los que ocurran de ahí en más

Escenario: la condición filtra qué dispara la acción
  Dada una automatización con condición "to = attended"
  Cuando el evento llega con "to = cancelled"
  Entonces no se encola nada
  Cuando el evento llega con "to = attended"
  Entonces se encola el mensaje de la plantilla configurada
```

## Qué se construyó

- `comms.automation_rule` (migración `0062`): evento, condición opcional (`campo = valor`),
  canal, plantilla, activa/inactiva. Una restricción (`automation_rule_condition_shape`) impide
  guardar un campo de condición sin su valor o viceversa.
- `createAutomationRule`/`listAutomationRules`/`setAutomationRuleActive` en `comms`.
- `runAutomations(context, eventType, payload)`: busca las reglas activas para ese tipo de
  evento, evalúa la condición contra el payload, y si coincide (y el payload trae `patientId`)
  encola el mensaje con `enqueueMessage` — el mismo camino de siempre, así que hereda gratis
  consentimiento, supresión y cupo del plan, igual que ya hacían los recordatorios de turno.
- `apps/worker` registra `runAutomations` con `onEveryEvent` (el mismo mecanismo ya usado para
  repartir a webhooks salientes, `HU-077`/`INT-02`): cualquier evento, de cualquier tipo,
  entregado una sola vez por el propio despachador (`claimInbox` por índice de manejador, ya
  existente, sin código nuevo de idempotencia).
- **"Activarla no dispara retroactivamente" queda satisfecho por construcción**: el despachador
  solo procesa eventos nuevos del outbox hacia adelante, nunca reprocesa el historial — no hace
  falta ninguna lógica extra para este criterio.

## Supuestos

- Si el payload del evento no tiene `patientId`, la regla coincide pero no hay a quién
  mandarle nada — se omite sin error (mismo criterio defensivo que el resto del trabajador).
- No se valida que las variables de la plantilla existan en el payload del evento — eso es
  `COM-04` (variables y validación), historia distinta.
- El canal y la plantilla son fijos por regla (no "el canal que el paciente prefiera") — el
  requisito no pide resolución de preferencia acá, y ya existe aparte (`POR-08`).

## Cómo verificar

```bash
pnpm db:migrate
pnpm --filter @aurea/module-comms test
pnpm --filter api test -- --run comms.test.ts
pnpm --filter @aurea/worker test
pnpm verify
```

## Criterios de aceptación

- [ ] Una regla inactiva no encola nada aunque el evento ocurra.
- [ ] Una regla con condición solo dispara cuando el campo indicado coincide.
- [ ] Una regla sin condición dispara para todo evento de ese tipo.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries` y las pruebas intermitentes ya
      anotadas en `pendientes.md`, ninguna relacionada con esto).

## Fuera de alcance

- `COM-04` (variables y validación de plantilla) no se toca acá.
- Constructor visual de reglas — API primero, pantalla después.
