# HU-118 · TOTP obligatorio para roles administrativos, con período de gracia (IAM-03, ADR-015)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | iam   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`IAM-03` dice "TOTP obligatorio para perfiles administrativos". `HU-080` ya construyó inscribir,
confirmar y desactivar el segundo factor, pero nunca forzó la inscripción por rol: el login solo
exige el código a quien **ya confirmó** un factor, nadie es empujado a inscribirse por tener un
rol administrativo. `ADR-015` (2026-12-08) decidió cómo cerrar esa brecha: forzar la inscripción
en el próximo login, con un margen de 7 días.

## Qué se construye

- **`packages/modules/iam/migrations/0050-totp-obligatorio.sql`**: `iam.app_user` gana
  `totp_grace_until`. Se hace un backfill: los administradores/owners ya existentes sin TOTP
  confirmado reciben el margen completo (7 días) desde el momento de aplicar la migración, no
  desde que recibieron el rol hace tiempo — nadie queda bloqueado el primer día.
- **`packages/modules/iam/src/domain/iam.ts`**: `ADMINISTRATIVE_ROLE_KEYS` (`admin`/`owner`,
  mismo criterio que ya usa `assertNotLastAdminForTenant`), `TOTP_GRACE_MS` y
  `totpEnrollmentOverdue({ confirmed, graceUntil, now? })` — función pura, con su propio archivo
  de pruebas de dominio (`iam.test.ts`, el primero del módulo: no existía ninguno).
- **`packages/modules/iam/src/application/iam.ts`**:
  - `ensureTotpGraceStarted`: la primera vez que un usuario recibe un rol administrativo y no
    tiene TOTP confirmado, le fija el margen — nunca lo reinicia después. Se llama desde
    `assignRole` (cualquier alta de rol posterior) y desde `bootstrapAdmin` (el primer usuario
    del negocio).
  - `login` devuelve ahora `totpEnrollmentDue` (tiene un margen corriendo, todavía sin
    confirmar) — para que el cliente pueda avisar antes de que venza, no solo bloquear después.
  - `assertTotpNotOverdue(context, userId)`: lanza `PRECONDITION_FAILED` si el margen venció sin
    TOTP confirmado. La usa el guardián global, no cada ruta por separado.
- **`apps/api/src/server.ts`**: un tercer `preHandler` global (mismo patrón que ya usa el cupo de
  usuarios del plan) llama `assertTotpNotOverdue` en cada solicitud con usuario resuelto, salvo
  `/v1/iam/mfa/enroll`, `/v1/iam/mfa/confirm` (el camino de salida) y `/v1/auth/logout` (cerrar
  una sesión bloqueada no debería quedar bloqueado también). Deliberadamente **no** exime
  `/v1/iam/mfa/disable`: dejarlo pasar sería la forma trivial de evitar la regla que esta
  historia agrega.

## Gherkin

```gherkin
Escenario: el login avisa que el margen de TOTP está corriendo
  Dado un administrador recién creado, sin TOTP confirmado
  Cuando inicia sesión con su contraseña
  Entonces el login responde con éxito y marca que el margen de TOTP está corriendo

Escenario: dentro del margen, todo funciona con normalidad
  Dado un administrador con el margen todavía vigente
  Cuando usa cualquier ruta de la API
  Entonces la ruta responde con normalidad

Escenario: vencido el margen, solo queda abierto el camino de inscripción
  Dado un administrador cuyo margen de TOTP ya venció, sin confirmar
  Cuando intenta usar una ruta cualquiera
  Entonces se rechaza, salvo que sea inscribirse, confirmar o cerrar sesión

Escenario: apagar el segundo factor no es una salida válida si el margen venció
  Dado el mismo administrador vencido
  Cuando intenta desactivar el segundo factor
  Entonces también se rechaza

Escenario: al confirmar, se destraba
  Dado el administrador vencido
  Cuando inscribe y confirma el segundo factor
  Entonces vuelve a poder usar cualquier ruta
```

## Supuestos

- "Rol administrativo" es `admin` u `owner` — el mismo criterio que ya usa
  `assertNotLastAdminForTenant` en este mismo módulo, no una lista nueva.
- El margen no se reinicia si el usuario recibe un segundo rol administrativo, ni si ya lo tenía
  vencido y se le asigna otro — una vez fijado, es fijo.
- No se construye ninguna pantalla en `apps/web` para el aviso ni para el bloqueo — es la API y
  el contrato (`totpEnrollmentDue` en el login, `412` en cualquier otra ruta); la interfaz queda
  fuera de esta historia.

## Cómo verificar

```bash
pnpm --filter @aurea/module-iam test
pnpm --filter api test -- --run iam.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] El primer administrador de un negocio recibe el margen al crearse (bootstrap).
- [x] Dentro del margen, cualquier ruta funciona con normalidad.
- [x] Vencido el margen sin TOTP confirmado, toda ruta se bloquea salvo inscribirse, confirmar y
      cerrar sesión — explícitamente incluyendo que desactivar el segundo factor también se
      bloquea.
- [x] Al confirmar TOTP, el bloqueo se levanta de inmediato.
- [x] `pnpm verify` completo en verde, sin ninguna regresión en el resto de la suite (una regla
      global que corre en cada solicitud exigía confirmarlo contra todo, no solo contra `iam`).

## Fuera de alcance

- Pantalla de aviso/bloqueo en `apps/web`.
- Revisar o ajustar el número de días del margen según uso real — queda en 7, documentado en
  `ADR-015` como un parámetro, no como el mecanismo.
