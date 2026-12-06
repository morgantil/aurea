# HU-091 · Políticas de cancelación

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | AGE (AGE-15) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `AGE-15` no tenía código: lo que existía
(`payments.deposit_policy`, `COB-03`) es solo un monto fijo de seña, sin plazo mínimo ni
penalidad. El requisito pide las tres cosas juntas ("plazo mínimo, seña y penalidad"), pero la
seña ya está resuelta — esta historia agrega las dos que faltaban: plazo mínimo y penalidad.

## Gherkin

```gherkin
Escenario: cancelar dentro del plazo no penaliza
  Dado una política con plazo mínimo de 24 horas
  Cuando se cancela un turno con más de 24 horas de aviso
  Entonces no se cobra nada

Escenario: cancelar fuera de plazo aplica la penalidad
  Dado una política con plazo mínimo de 24 horas y penalidad de $1000
  Cuando se cancela un turno con menos de 24 horas de aviso
  Entonces se cobra la penalidad a la cuenta del cliente y queda registrada
```

## Qué se construyó

- `scheduling.cancellation_policy` (migración `0052`): mismo criterio que `deposit_policy`
  (`COB-03`) — una política general o puntual por servicio, la puntual gana.
- `setCancellationPolicy`/`listCancellationPolicies`/`deactivateCancellationPolicy`/
  `resolveCancellationPolicy` en `scheduling`, mismas firmas que sus pares de `payments`.
- `getAppointmentSlot` ganó `patientId` en lo que devuelve (antes no lo traía) — lo necesita el
  cobro de la penalidad.
- El manejador del trabajador para `scheduling.appointment.status_changed` (rama `to ===
  "cancelled"`, ya existía desde `HU-055`/`HU-057`) ahora también: resuelve la política del
  servicio, calcula el aviso real (`startsAt - ahora`) y, si quedó por debajo del plazo mínimo,
  llama `finance.postJournal` para cargar la penalidad a la cuenta del cliente — mismo mecanismo
  contable que cualquier otro cargo, con `sourceType: "cancellation_penalty"` e idempotencia por
  `appointmentId` (cancelar dos veces, si algo lo permitiera, no cobraría dos veces).
- `apps/worker` gana `@aurea/module-finance` como dependencia — no había ninguna antes porque
  nada en el trabajador tocaba la cuenta corriente directamente.

## Supuestos

- La penalidad es un importe fijo (`penalty_minor`), no un porcentaje del valor del servicio — el
  requisito dice "penalidad... configurable", no dice de qué se calcula el porcentaje si lo
  fuera. Un importe fijo es lo que ya hace `deposit_policy` para la seña, mismo criterio.
- Si no hay política activa para el servicio, cancelar nunca penaliza — no se inventa un plazo
  por defecto.
- No se valida que la penalidad sea menor que el precio del servicio ni se la compensa contra una
  seña ya pagada (si el cliente pagó seña y además debe penalidad, son dos cargos separados) — no
  está en el criterio de aceptación, y mezclar los dos conceptos sin que lo pida el requisito
  sería inventar una regla de negocio nueva.

## Cómo verificar

```bash
pnpm db:migrate
pnpm --filter @aurea/worker test
pnpm --filter api test -- --run scheduling.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Cancelar dentro del plazo no genera ningún cargo.
- [ ] Cancelar fuera de plazo carga la penalidad a la cuenta del cliente, con asiento balanceado.
- [ ] Sin política activa, cancelar nunca penaliza.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node,
      y la prueba intermitente de `copilot.test.ts` ya anotada en `pendientes.md`).

## Fuera de alcance

- Compensación entre seña pagada y penalidad — ver Supuestos.
- Pantalla para configurar la política — API primero, mismo patrón que el resto del proyecto.
