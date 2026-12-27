# HU-146 · Vencimiento automático de planes con aviso previo (PLN-07)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLN       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`PLN-07` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:724-725`): "El plan puede vencer por
fecha o por plazo desde la emisión, con aviso previo." → Aceptación: "al vencer, las unidades no
consumidas dejan de estar disponibles y queda el registro."

Parcial detectado en la auditoría de `docs/cobertura-requisitos.md` (2026-12-26): el vencimiento
por plazo desde la emisión ya existía (`issuePlan` calcula `expiresAt` desde `validityDays`) y el
bloqueo de consumo por fecha vencida también (`assertNotExpired`, en `consumeSession`). Lo que
faltaba era el registro explícito del vencimiento (el `status` de `plans.plan` tenía `'expired'`
reservado desde `0002-plan-emitido.sql`, pero ninguna función lo usaba) y el aviso previo. No
requirió relevamiento de SIAP: es deuda técnica ya documentada.

## Decisión de diseño

**El bloqueo de consumo no cambia — se agrega el registro que faltaba al lado.** `assertNotExpired`
ya impedía consumir un plan vencido comparando contra `expires_at` directamente; eso queda igual.
Lo nuevo es `expirePlans`, un trabajo programado que pasa `status` a `'expired'` en los planes
activos ya vencidos, emite `plans.plan.expired` y deja bitácora (`record`) — así "queda el
registro" se cumple con algo consultable (`status`, bitácora, evento), no solo con la ausencia de
saldo disponible.

**El aviso previo es un mensaje transaccional, no una promesa de marketing.** Usa el mismo
`enqueueMessage` que ya manda el presupuesto por correo (`VTA-13`) o el recordatorio de turno:
transaccional, no sujeto a consentimiento de marketing, porque es información sobre algo que el
cliente ya compró. Se manda una sola vez por plan (`expiry_notice_sent_at`), y solo si todavía
quedan unidades sin consumir — avisar que "está por vencer" un plan ya agotado no aporta nada.

**Los 7 días de aviso previo son un valor por defecto del dominio, no configuración de negocio.**
El requisito pide "aviso previo" sin especificar el plazo, y no hay una dimensión de
país/moneda/impuesto detrás (la regla de `AGENTS.md` de no hardcodear aplica a eso, no a una
constante de producto). Queda como parámetro de la función (`sendExpiryNotices(context,
daysBefore)`), con `7` de default — si en el futuro hace falta por negocio, se convierte en una
fila de `app.setting` sin tocar la firma.

**Dos trabajos programados separados, no uno.** `plans.send_expiry_notices` (aviso) y
`plans.expire` (vencimiento) corren por separado, en ese orden conceptual: un plan que ya venció
no necesita el aviso, necesita el paso siguiente. Separarlos evita que un bug en uno bloquee al
otro.

## Supuestos

- `daysBefore` (ventana del aviso previo) es `7` por defecto, parámetro de la función — no hay
  fila de configuración por negocio todavía (ver "Decisión de diseño").
- El aviso se manda por `email` únicamente. El resto de reglas de canal (preferencia del cliente,
  `COM`) queda igual que en cualquier otro mensaje transaccional — no se agregó lógica nueva de
  selección de canal.
- Un plan sin `expires_at` (vigencia indefinida) nunca vence ni recibe aviso — comportamiento ya
  existente, no tocado.

## Gherkin

```gherkin
Escenario: un plan vencido queda registrado como tal
  Dado un plan activo cuya fecha de vencimiento ya pasó
  Cuando corre el trabajo de vencimiento
  Entonces su estado pasa a "expired", con evento y bitácora

Escenario: aviso previo, una sola vez
  Dado un plan activo con unidades disponibles que vence pronto
  Cuando corre el trabajo de aviso dos veces seguidas
  Entonces el mensaje se envía solo la primera vez

Escenario: sin unidades disponibles, no hay aviso
  Dado un plan activo ya agotado que vence pronto
  Cuando corre el trabajo de aviso
  Entonces no se envía ningún mensaje
```

## Qué se construyó

- **`packages/modules/plans/migrations/0004-vencimiento.sql`**: columna
  `expiry_notice_sent_at` en `plans.plan`.
- **`packages/modules/plans/src/application/plan.ts`**: `expirePlans` (vence por fecha, evento
  `plans.plan.expired`, bitácora) y `sendExpiryNotices` (aviso transaccional único por plan,
  solo con saldo disponible).
- **`apps/worker/src/index.ts`**: dos tareas programadas, `plans.send_expiry_notices` y
  `plans.expire`, recorriendo cada negocio activo igual que el resto de los trabajos del
  worker.

## Cómo verificar

```bash
pnpm --filter @aurea/module-plans typecheck
pnpm --filter @aurea/module-plans test -- run
pnpm --filter @aurea/worker typecheck
node_modules/.bin/vitest run apps/api/src/plans.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un plan vence por fecha o por plazo desde la emisión (ya existía) y, al vencer, su estado
      queda registrado como `expired`, con evento y bitácora.
- [x] Las unidades no consumidas dejan de estar disponibles al vencer (ya existía,
      `assertNotExpired`).
- [x] Hay aviso previo, una sola vez por plan, solo si hay saldo disponible.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Configurar el plazo del aviso previo por negocio (hoy es un parámetro con default `7`, ver
  supuestos).
- `PLN-08`/`PLN-10` (transferencia, congelamiento): siguen diferidos por `ADR-028`.
