# HU-117 · Sesión real para la consola de superadmin (PLT-12, ADR-014)

| Campo         | Valor    |
| ------------- | -------- |
| **Módulo**    | platform |
| **Prioridad** | Must     |
| **Estado**    | lista    |

## Propósito

`PLT-12` pide que la consola de superadmin tenga una sesión real. Hoy cada operador tiene su
propio token (ya resuelto antes: no hay un secreto compartido), pero ese token **no vence
nunca** y no hay contraseña: es un secreto de larga vida entregado a mano. `ADR-014`
(2026-12-08) decidió el reemplazo: contraseña + sesión con vencimiento, sin TOTP.

## Qué se construye

- **`packages/modules/platform/migrations/0048-sesion-operador.sql`**: `platform.operator`
  gana `password_hash`; `token_hash` pasa a ser opcional (`DROP NOT NULL` — no se borra la
  columna, por si hace falta auditar o revertir, pero deja de ser el camino de entrada). Tabla
  nueva `platform.operator_session` (`operator_id`, `token_hash`, `expires_at`) — mismo patrón
  que `iam.session`, sin RLS porque, como el resto de `platform`, es de alcance global, no de un
  negocio.
- **`packages/modules/platform/src/application/operator-auth.ts`**:
  - `loginOperator(email, password)`: valida contra `password_hash` (reutiliza
    `verifyPassword` de `iam`, mismo algoritmo — argon2id — que cualquier contraseña del
    sistema, no se inventa uno nuevo), emite un token opaco y lo guarda hasheado en
    `operator_session` con vencimiento (`SESSION_TTL_MS` de `iam`, 12 horas: mismo criterio que
    cualquier sesión del proyecto).
  - `authenticateOperator(token)`: deja de comparar contra `operator.token_hash` — ahora valida
    contra una sesión viva en `operator_session` (sin vencer, operador activo). El viejo camino
    (token estático) queda dado de baja: no quedan las dos formas de entrar en paralelo, tal
    como pidió `ADR-014`.
- **`packages/modules/platform/src/interface/routes.ts`**: `POST /v1/platform/auth/login`
  (ya exenta del guardián de sesión de negocio: toda ruta bajo `/v1/platform/` ya lo está, por
  `tieneAutenticacionPropia` en `apps/api/src/server.ts`). `requireOperator` no cambia su forma
  de leer el header, solo lo que valida `authenticateOperator` por debajo.
- **Fixtures de prueba existentes** (`apps/api/src/platform.test.ts`,
  `apps/api/src/payments.test.ts`): las dos sembraban un operador insertando directo un
  `token_hash` y usándolo como bearer sin pasar por ningún login — ya no funciona, porque ese
  camino se dio de baja. Se cambiaron para sembrar `password_hash` y obtener el token real
  llamando a `/v1/platform/auth/login`, una vez, en su propio `beforeAll`.

## Gherkin

```gherkin
Escenario: un operador inicia sesión con contraseña y recibe un token que vence
  Dado un operador con contraseña configurada
  Cuando inicia sesión con esa contraseña
  Entonces recibe un token que funciona contra las rutas de plataforma

Escenario: una sesión vencida deja de funcionar
  Dado un token de sesión cuyo vencimiento ya pasó
  Cuando se usa contra cualquier ruta de plataforma
  Entonces se rechaza como si nunca hubiera iniciado sesión

Escenario: el viejo token estático ya no funciona
  Dado un operador con un `token_hash` cargado directo en la base (el mecanismo anterior)
  Cuando se manda ese valor como si fuera un token de sesión
  Entonces se rechaza: no es una sesión real, nunca se emitió por `loginOperator`
```

## Supuestos

- No se construye ninguna ruta para dar de alta operadores ni para que un operador cambie su
  propia contraseña: hoy no existe ninguna ruta de alta de operador (se provisionan directo en
  la base, igual que con el token) — fuera de alcance, nadie lo pidió.
- No se agrega revocación de sesión (cerrar sesión antes de que venza): no lo pide `PLT-12` ni
  `ADR-014`; si hace falta, es una pieza aparte.
- `token_hash` de `platform.operator` no se elimina de la tabla en esta historia (dato que
  puede servir para auditar la migración), pero ningún código lo vuelve a leer.

## Cómo verificar

```bash
pnpm --filter api test -- --run platform.test.ts payments.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `loginOperator` exige contraseña correcta y emite un token de sesión con vencimiento.
- [x] `authenticateOperator` solo acepta tokens emitidos por `loginOperator`, vigentes.
- [x] El viejo `token_hash` estático ya no autentica nada.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- TOTP para la consola (`ADR-014` lo descartó explícitamente para este caso).
- Alta de operadores o cambio de contraseña por API.
- Revocar una sesión antes de que venza.
