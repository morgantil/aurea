# HU-116 · Registro de errores por negocio (PLT-09, ADR-020)

| Campo         | Valor    |
| ------------- | -------- |
| **Módulo**    | platform |
| **Prioridad** | Must     |
| **Estado**    | lista    |

## Propósito

`PLT-09` (reporte de uso por negocio) debería mostrar "errores", pero no existía ningún registro
de errores por negocio en todo el proyecto. `ADR-020` (2026-12-08) definió qué cuenta como error
(5xx/excepciones no capturadas, no los rechazos de negocio esperables) y qué hace falta guardar
para diagnosticar rápido (ruta, método, código, mensaje, momento, identificador de la solicitud).
Esta historia lo construye.

## Hallazgo de paso: una pieza ya escrita, nunca conectada

`apps/api/src/observability.ts` ya tenía, desde antes de esta historia, el código para registrar
la causa y la traza de un 5xx (`const fallo = (reply as { error?: Error }).error`) — pero nada en
todo el proyecto asignaba nunca `reply.error`. Los 23 archivos `routes.ts` que convierten
cualquier error en `problem+json` (`fallo`/`fail`, duplicado idéntico en cada módulo) nunca
guardaban el error original en ningún lado antes de mandar la respuesta. Es el mismo patrón que
ya se vio con `audit.recordAccess` y `occupancyRate()`: una pieza construida, nunca conectada.

## Qué se construye

- **Los 23 `routes.ts`** (uno por módulo con rutas HTTP) agregan una línea a su función
  `fallo`/`fail`: `(reply as { error?: unknown }).error = error;`, antes de convertirlo a
  `problem+json`. Es el mismo cambio, mecánico, en cada archivo — no se tocó ninguna otra lógica.
- **`packages/modules/platform/migrations/0047-error-log.sql`**: `platform.error_log`
  (tenant-aislado por RLS, mismo patrón que cualquier otra tabla de negocio) con `method`,
  `route`, `status`, `code`, `message`, `request_id` y `occurred_at`.
- **`packages/modules/platform/src/application/error-log.ts`**: `recordError(tenantId, input)`
  inserta una fila; `countErrors(tenantId, from, to)` cuenta las del período (uso interno de
  `usage-report.ts`, mismo patrón que `countDistinctActors` de `audit`).
- **`packages/modules/platform/src/application/usage-report.ts`**: `UsageReport` gana `errors:
  number`, resuelto con `countErrors`.
- **`apps/api/src/observability.ts`**: el hook `onResponse` que ya existía, ahora que
  `reply.error` sí llega, llama `recordError` cuando `estado >= 500` **y** hay `x-tenant-id` en
  la solicitud (sin tenant no hay a quién atribuirle el error, y ningún reporte por negocio
  podría mostrarlo de todos modos). Si el registro mismo falla, no rompe la respuesta: se
  atrapa y se loguea aparte, nunca se deja sin responder al cliente por un problema de
  observabilidad.

## Gherkin

```gherkin
Escenario: un error inesperado queda registrado
  Cuando una ruta cualquiera responde con un 5xx
  Entonces queda una fila en el registro de errores de ese negocio, con ruta, método y mensaje

Escenario: un rechazo de negocio esperable no cuenta como error
  Cuando una ruta responde 400 por un dato inválido
  Entonces no se guarda ninguna fila nueva

Escenario: el reporte de uso del negocio muestra la cantidad de errores del período
  Dados errores registrados dentro y fuera del período pedido
  Cuando se pide el reporte de uso con ese período
  Entonces "errors" cuenta solo los que ocurrieron dentro
```

## Supuestos

- Sin `x-tenant-id` en la solicitud no hay registro: ese error no puede aparecer en ningún
  reporte por negocio porque no hay negocio al que atribuirlo.
- No se trunca ni se limita el tamaño de `message` — mismo criterio que el resto del proyecto,
  no se inventa una validación sin un caso real que la exija.
- El registro de errores es de solo lectura desde afuera (no hay ninguna ruta para borrar o
  editar una fila) — es un log técnico, no un dato que el negocio gestione.

## Cómo verificar

```bash
pnpm --filter api test -- --run platform.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un 5xx deja una fila en `platform.error_log` con ruta, método, código, mensaje y momento.
- [x] Un 4xx (`DomainError` esperable) no deja ninguna fila.
- [x] `GET /v1/platform/tenants/:id/usage` incluye `errors` con el conteo del período.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- Cualquier pantalla de superadmin para explorar el detalle de cada error — esta historia es la
  API y el almacenamiento, no la consola.
- Alertas o notificaciones cuando se acumulan errores — no lo pide `PLT-09`.
