# HU-085 · Auditoría de eventos de IAM (login, logout, permisos)

| Campo         | Valor                 |
| ------------- | --------------------- |
| **Módulo**    | IAM (IAM-14) / AUD-01 |
| **Prioridad** | Must                  |
| **Estado**    | lista                 |

## Propósito

Continúa `HU-084`. `iam` ya publica `iam.login.failed`, `iam.user.logged_in` e
`iam.role.assigned` al outbox desde hace tiempo, pero nadie los consumía — la auditoría de
cobertura del 2026-12-06 encontró que `IAM-14` ("registro de accesos vía audit") era engañoso: no
se puede responder "quién inició sesión y cuándo" ni "qué intentos fallidos hubo".

El tercer ejemplo de `AUD-01`/`RT-08` ("se puede reconstruir la historia de ... un permiso") se
resuelve acá también, no en `HU-084`: `@aurea/module-audit` ya depende de `@aurea/module-iam`
(para `requirePermission` en sus propias rutas), así que `iam` no puede importar `audit`
directamente sin crear una dependencia circular. El proyecto ya resolvió este mismo problema antes
para `iam.user.invited`/`iam.password_reset.requested` (`iam` no puede depender de `comms`,
tampoco) consumiendo el evento en `apps/worker`, que sí puede depender de ambos. Esta historia
sigue el mismo camino.

## Gherkin

```gherkin
Escenario: un login exitoso queda auditado
  Cuando alguien inicia sesión correctamente
  Entonces la bitácora tiene una entrada de ese ingreso, con el usuario y si usó el segundo factor

Escenario: un intento de login fallido queda auditado
  Cuando alguien falla al iniciar sesión
  Entonces la bitácora tiene una entrada del intento, con los intentos acumulados

Escenario: otorgar un rol queda auditado
  Cuando se asigna un rol a un usuario
  Entonces la bitácora tiene una entrada de ese otorgamiento
```

## Qué se construyó

Tres manejadores nuevos en `apps/worker/src/handlers.ts`, registrados en `index.ts`:

- `handleUserLoggedIn` (`iam.user.logged_in`): `recordAccess` con `action: "iam.user.logged_in"`,
  `entityType: "iam.user"`, `entityId: userId`, `detail: { mfa }`.
- `handleLoginFailed` (`iam.login.failed`): `recordAccess` con `action: "iam.login.failed"`,
  mismo `entityType`/`entityId`, `detail: { attempts, lockedUntil }`.
- `handleRoleAssigned` (`iam.role.assigned`): `recordAccess` con `action: "iam.role.assigned"`,
  `detail: { roleId, branchId }`.

Los tres usan `recordAccess` (no `record`), porque corren fuera de la transacción que originó el
evento — exactamente el mismo patrón que ya usa el resto del trabajador para las lecturas
auditadas de otros módulos.

## Supuestos

- La bitácora de estos eventos es _eventual_, no atómica con el login/la asignación (el evento
  viaja por el outbox, que ya es la garantía de entrega del proyecto para todo lo demás). Si el
  trabajador está caído, el inicio de sesión funciona igual y la auditoría llega cuando el
  trabajador vuelve — mismo comportamiento que ya tienen los recordatorios y el devengo de
  comisiones.
- No se audita `iam.user.created` (ya tiene su propio manejador, solo loggea a consola) ni
  `iam.user.invited` (ya maneja el envío del correo) — están fuera del alcance literal de
  `IAM-14` (accesos), no se agrega nada ahí.

## Cómo verificar

```bash
pnpm --filter @aurea/worker test
pnpm verify
```

## Criterios de aceptación

- [ ] Login exitoso, login fallido y asignación de rol dejan cada uno su entrada en `audit.log`,
      probado con los puertos simulados (mismo patrón que el resto de `handlers.test.ts`).
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `AUD-06`/`AUD-07`/`AUD-08` (integridad encadenada, purga, exportación de la bitácora) no se
  tocan acá.
- No se agrega ninguna pantalla para ver esta bitácora nueva — ya existe `GET
  /v1/audit/entity/:type/:id`, consistente con el resto del proyecto (API primero, pantalla
  después).
