# HU-142 · Cola de reintentos fiscales (COB-10)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | COB       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`COB-10` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:880-882`): "Cola de comprobantes
pendientes, con reintentos y estado visible por documento." → Aceptación: "un comprobante
rechazado se puede reintentar sin duplicar el número."

Es un gap técnico, no funcional: no requirió relevamiento de SIAP (confirmado en
`docs/cobertura-requisitos.md`, `ADR-029`). Hoy `issueFiscalInvoice` (`COB-08/09`, `HU-120`) es
una llamada sincrónica al proveedor fiscal: si `FiscalPort.issueInvoice` rechaza, el error se
propaga y no queda nada persistido — ni un registro de que se intentó, ni una forma de
reintentar sin repetir manualmente la venta.

## Decisión de diseño

**Una tabla nueva (`finance.fiscal_invoice_attempt`), no una columna de estado en
`finance.fiscal_invoice`.** `fiscal_invoice` representa un comprobante ya emitido: `provider_
number` y `cae` son `NOT NULL` a propósito, porque antes de tener esos dos datos no hay
comprobante, solo un intento. Mezclar ambos conceptos en una tabla obligaría a volver nullable lo
que hoy es una garantía (todo lo que hay en `fiscal_invoice` tiene número y CAE reales).

**El reintento es la misma acción que emitir, no una ruta nueva.** `POST
/v1/finance/sales/:id/fiscal-invoice` ya decide "¿ya está emitida? → 409" antes de llamar al
proveedor; si no está emitida, intentarlo de nuevo es exactamente lo que había que hacer. Lo único
que faltaba es que, al fallar, quede un registro del rechazo en vez de perderse. Por eso no hay
`POST .../retry`: reintentar es volver a llamar la misma ruta.

**Sin duplicar el número, por construcción, no por detección.** El número y el CAE los asigna el
proveedor fiscal únicamente cuando `issueInvoice` devuelve éxito; mientras eso no pase, no hay
número que pueda duplicarse. La restricción `UNIQUE (tenant_id, sale_id)` que ya tenía
`fiscal_invoice` (`HU-120`) seguía siendo la que impide un segundo comprobante por venta aun si
dos reintentos llegaran a emitir "al mismo tiempo" — esta historia no toca esa garantía, solo
agrega visibilidad de los rechazos previos.

**Error nuevo `PROVIDER_REJECTED` (502), no se reutiliza `PRECONDITION_FAILED`.** Ese código ya
significa "falta un certificado vigente" (`HU-120`); un rechazo del proveedor fiscal durante la
emisión misma es una categoría distinta (upstream caído o rechazando), y el cliente necesita
poder distinguir "arreglá el certificado" de "reintentá en un rato".

**El conteo de intentos vive en la fila, no en el evento.** `finance.fiscal_invoice.rejected` se
publica en cada rechazo (para quien escuche), pero `attempts` se lee de la tabla, no se reconstruye
sumando eventos — es el mismo criterio que ya usa `cash_session.version` en este módulo: el
estado vigente vive en una columna, el evento es la notificación de que cambió.

## Supuestos

- "Estado visible por documento" se resuelve con un endpoint de consulta nuevo
  (`GET /v1/finance/sales/:id/fiscal-invoice/status`) que nunca devuelve 404: responde `issued`,
  `rejected` (con `attempts` y `lastError`) o `none` (nunca se intentó). El endpoint existente
  (`GET .../fiscal-invoice`, sin `/status`) se deja intacto — sigue siendo "dame el comprobante
  emitido o 404" para no romper al código que ya lo usa así (`listFiscalInvoicesForPatient` y la
  pantalla de cuenta del cliente).
- No hay límite de reintentos ni backoff automático: el requisito pide que se pueda reintentar,
  no que el sistema reintente solo. Un reintento automático programado queda fuera de alcance,
  documentado en `pendientes.md`.
- La fila de intento se borra al emitir con éxito (no queda un historial de rechazos pasados una
  vez resuelto) — el requisito pide ver el estado de un comprobante _pendiente_, no un historial
  completo de reintentos de uno ya resuelto.

## Gherkin

```gherkin
Escenario: el proveedor fiscal rechaza la emisión
  Dado una venta con certificado fiscal vigente
  Y un proveedor fiscal que rechaza la próxima emisión
  Cuando se intenta emitir el comprobante
  Entonces la respuesta es un rechazo del proveedor (502)
  Y el estado de la venta queda "rejected" con el motivo y un intento

Escenario: reintentar sin duplicar el número
  Dado una venta con un intento rechazado
  Y el proveedor fiscal ahora acepta la emisión
  Cuando se vuelve a pedir la emisión del comprobante
  Entonces se emite con éxito, con un único número
  Y el estado de la venta pasa a "issued"
  Y no queda ningún registro de intento rechazado

Escenario: una venta nunca intentada no tiene estado pendiente
  Dado una venta sin ningún comprobante fiscal intentado
  Cuando se consulta su estado
  Entonces el estado es "none"
```

## Qué se construyó

- **`packages/modules/finance/migrations/0015-cola-reintentos-fiscales.sql`**: tabla
  `finance.fiscal_invoice_attempt` (`sale_id` único por tenant, `attempts`, `last_error`,
  `updated_at`), con RLS igual al resto del esquema `finance`.
- **`packages/kernel/src/result.ts` / `problem.ts`**: código nuevo `PROVIDER_REJECTED` → 502.
- **`packages/modules/finance/src/application/fiscal-invoice.ts`**:
  - `issueFiscalInvoice` ahora atrapa el rechazo del proveedor, hace upsert del intento
    (`attempts + 1`, `last_error`), publica `finance.fiscal_invoice.rejected` y relanza
    `PROVIDER_REJECTED`. Al emitir con éxito, borra el intento si había uno.
  - `fiscalInvoiceStatus(context, saleId)` nuevo: `{ status: "issued", ... }` |
    `{ status: "rejected", attempts, lastError }` | `{ status: "none" }`.
- **Ruta nueva** (permiso `finance.fiscal_invoice.read`, ya existente):
  `GET /v1/finance/sales/:id/fiscal-invoice/status`.

## Cómo verificar

```bash
pnpm --filter @aurea/kernel test -- run
node_modules/.bin/vitest run apps/api/src/finance.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un comprobante rechazado por el proveedor queda con estado visible (`rejected`, con
      `attempts` y `lastError`) en vez de perderse.
- [x] Se puede reintentar (misma ruta de emisión) sin duplicar el número: la restricción
      `UNIQUE (tenant_id, sale_id)` de `fiscal_invoice` ya lo garantizaba; el número solo existe
      tras el éxito.
- [x] Una venta sin ningún intento fiscal responde `none` en el endpoint de estado, no un error.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Reintento automático programado (cron/worker) — el requisito pide poder reintentar, no que el
  sistema lo haga solo. Documentado en `pendientes.md`.
- Historial de intentos rechazados ya resueltos (se borra el intento al emitir con éxito).
- El adaptador real de AFIP: sigue bloqueado por falta de CUIT/certificado reales (`pendientes.md`
  ya lo documentaba desde `HU-120`).
