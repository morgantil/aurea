# HU-040 — Sesiones y dispositivos

**Módulo**: IAM · **Prioridad**: Must · **Estado**: lista
**Cubre**: IAM-05 del análisis funcional.

## Propósito

Ver desde dónde está conectada tu cuenta, y poder cortar una sesión puntual o todas de una — hoy
`iam.session` ya guarda `ip`, `user_agent` y `last_seen_at` para cada sesión, pero no hay ninguna
ruta que los muestre, ni forma de revocar una sesión que no sea la propia (solo existe
`/v1/auth/logout`, que revoca el token que mandás, no uno elegido de una lista).

## Contrato

```http
GET /v1/iam/sessions
→ 200 { sessions: [{ id, ip, userAgent, createdAt, lastSeenAt, current }, ...] }

DELETE /v1/iam/sessions/:id
→ 200 { id, revoked: true }

POST /v1/iam/sessions/revoke-all
→ 200 { revoked: <cantidad> }   -- todas menos la que hizo el pedido
```

## Escenarios

```gherkin
Escenario: se listan las sesiones activas con sus datos
  Dadas dos sesiones abiertas del mismo usuario
  Cuando pide su lista de sesiones
  Entonces ve las dos, con IP, user agent y último uso, y cuál es la actual

Escenario: revocar una sesión expulsa en la siguiente petición
  Dada una sesión ajena a la que hace el pedido
  Cuando se revoca por su id
  Entonces esa sesión ya no sirve para autenticar nada

Escenario: no se puede revocar la sesión de otro usuario
  Dada una sesión de otra persona
  Cuando se intenta revocar por id desde una cuenta distinta
  Entonces se rechaza como si no existiera

Escenario: revocación masiva no te desloguea a vos mismo
  Dadas tres sesiones del mismo usuario, una de ellas la que hace el pedido
  Cuando pide revocar todas
  Entonces las otras dos quedan revocadas y la propia sigue viva
```

## Supuestos (regla 2 de `AGENTS.md`)

- **No se usa `iam.device`**: la tabla existe desde el `0004-iam.sql` original pero nunca se
  conectó a nada — ni una fila, ni un `device_id` puesto en ninguna sesión. Agregar ahora un
  sistema de nombres de dispositivo sería una historia aparte; lo que pide IAM-05
  ("con dispositivo") ya lo resuelve el propio `user_agent` que la sesión guarda desde que existe.
- **La cookie de sesión suma `Secure` en producción** (`NODE_ENV === "production"`), no en
  desarrollo — un `Secure` en `http://localhost` rompe la cookie sin servir a nadie. Mismo
  criterio que ya usa `toProblem` para decidir cuánto detalle exponer en un error.
- **"Revocación masiva" nunca incluye la sesión que hace el pedido**: si lo hiciera, quien pide
  revocar todo quedaría deslogueado por su propia acción sin ningún aviso — un comportamiento
  sorpresa, no lo que alguien espera de un botón "cerrar las demás sesiones".

## Cómo verificar

1. Iniciar sesión dos veces (dos tokens).
2. `GET /v1/iam/sessions` con cualquiera de los dos: aparecen ambas, una marcada `current`.
3. Revocar la otra por su `id`: un pedido con ese token ya da 401.
4. `POST /v1/iam/sessions/revoke-all` con una tercera sesión activa: la propia sigue viva, las
   demás no.

## Criterios de aceptación

- El listado muestra IP, user agent, creación, último uso y cuál es la actual.
- Revocar por id expulsa esa sesión en la siguiente petición.
- No se puede revocar una sesión de otro usuario.
- Revocar todas nunca revoca la que hizo el pedido.
- La cookie de sesión lleva `Secure` en producción.

## Fuera de alcance

- Nombrar o reconocer dispositivos (pedía `iam.device`, nunca conectada): queda como mejora
  aparte si se la pide explícitamente.
