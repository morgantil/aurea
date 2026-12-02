# HU-037 — Cierre de cuenta con período de gracia y exportación completa

**Módulo**: PLT · **Prioridad**: Should · **Estado**: lista
**Cubre**: PLT-11 del análisis funcional.

## Propósito

Hoy cerrar un negocio (`POST /v1/platform/tenants/:id/status` con `status: "closed"`) es
inmediato e irreversible — pasa a `closed`, que no tiene ninguna transición de salida. PLT-11
pide un **período de gracia** (para poder arrepentirse) y una **exportación completa** de los
datos del negocio en formato abierto antes o durante ese período.

## Contrato

```http
POST /v1/platform/tenants/:id/request-closure
{ "graceDays": 30 }                      -- opcional, default 30
→ 200 { tenantId, status: "closing", closesAt: "2026-..." }

POST /v1/platform/tenants/:id/cancel-closure
→ 200 { tenantId, status: "active" }     -- solo si todavía no se cumplió el plazo

GET /v1/platform/tenants/:id/export
→ 200 { tenantId, exportedAt, tables: { "crm.patient": [...], "sales.quote": [...], ... } }
```

## Escenarios

```gherkin
Escenario: cerrar pide período de gracia, no cierra de una
  Cuando se solicita el cierre de un negocio activo
  Entonces pasa a "closing" con una fecha de cierre futura, no a "closed"

Escenario: cancelar el cierre dentro del plazo
  Dado un negocio en "closing"
  Cuando se cancela antes de la fecha de cierre
  Entonces vuelve a "active" y sigue operando

Escenario: el cierre se cumple solo
  Dado un negocio en "closing" cuya fecha de cierre ya pasó
  Cuando corre el trabajo programado
  Entonces pasa a "closed"

Escenario: la exportación trae todas las entidades
  Cuando se pide la exportación de un negocio
  Entonces vienen todas las tablas de negocio que tengan datos de ese tenant, en JSON

Escenario: el cierre de un negocio no afecta a otro
  Dados dos negocios distintos
  Cuando uno se cierra
  Entonces el otro sigue "active" sin cambios
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Son acciones del operador** (superadmin), igual que el resto de `/v1/platform/tenants/:id/*`
  en este módulo — no hay todavía una vía de autoservicio para que el propio negocio se cierre o
  se exporte a sí mismo; seguir la convención existente evita abrir un camino de permisos nuevo
  por una sola historia *Should*.
- **La exportación descubre las tablas dinámicamente**, con la misma introspección de catálogo
  que ya usa `tools/ci/check-rls.mjs` (esquemas de negocio, tablas con `tenant_id`) — así una
  tabla nueva entra sola, sin tener que acordarse de agregarla a una lista a mano.
- **El cierre efectivo lo cumple un trabajo programado nuevo en el worker** (no existía ninguno:
  el worker solo despachaba eventos del outbox). El mismo mecanismo queda disponible para la
  próxima historia de retención (`RET`), que necesita lo mismo.
- **Cerrado sigue siendo terminal**: una vez en `closed`, no hay vuelta (ya era así).

## Cómo verificar

1. `POST .../request-closure` sobre un negocio activo: pasa a `closing`.
2. `POST .../cancel-closure`: vuelve a `active`.
3. Pedir de nuevo el cierre con `graceDays: 0` (o forzar la fecha en la base) y correr el trabajo
   programado: pasa a `closed`.
4. `GET .../export` de un negocio con datos: la respuesta incluye sus pacientes, ventas, etc.

## Criterios de aceptación

- `request-closure` deja el negocio en `closing`, nunca directo en `closed`.
- `cancel-closure` solo funciona antes de la fecha de cierre.
- El trabajo programado cierra los que corresponden y no toca los demás negocios.
- La exportación trae todas las tablas de negocio con filas de ese tenant.

## Fuera de alcance

- Autoservicio (que el propio negocio pida su cierre o exportación sin un operador).
- Formato de exportación distinto de JSON (CSV, por ejemplo) — "formato abierto" ya se cumple con
  JSON, no se agregó otro por ahora.
