# HU-081 · Invitaciones y recuperación de contraseña

| Campo         | Valor                |
| ------------- | -------------------- |
| **Módulo**    | IAM (IAM-08, IAM-09) |
| **Prioridad** | Must                 |
| **Estado**    | lista                |

## Propósito

Primera de las cuatro piezas que la revisión de `IAM` encontró sin construir. Las dos comparten
el mismo mecanismo (enlace de un solo uso por correo, con vencimiento), así que se construyen
juntas: `IAM-08` (alta por invitación) e `IAM-09` (recuperación de contraseña).

## IAM-08 — Invitaciones (Must)

```gherkin
Escenario: alta por invitación
  Cuando un administrador invita a un correo nuevo
  Entonces el usuario queda en estado "invited" y recibe un enlace de un solo uso
  Y al usarlo, define su propia contraseña y queda "active"

Escenario: un enlace usado o vencido no permite el alta
  Dado un enlace ya usado, o uno vencido
  Cuando se intenta usar de nuevo
  Entonces se rechaza

Escenario: reenviar la invitación invalida la anterior
  Dado una invitación sin usar
  Cuando se vuelve a invitar al mismo correo
  Entonces el enlace viejo deja de servir; solo el nuevo funciona
```

## IAM-09 — Recuperación de contraseña (Must)

```gherkin
Escenario: circuito por correo
  Cuando alguien pide recuperar su contraseña
  Entonces le llega un enlace de un solo uso con vencimiento corto
  Y al usarlo, define una contraseña nueva

Escenario: el token no se puede reutilizar
  Dado un enlace ya usado
  Cuando se intenta usar de nuevo
  Entonces se rechaza

Escenario: no revela si el correo existe
  Cuando se pide la recuperación con un correo que no existe
  Entonces la respuesta es igual a cuando sí existe
```

## Qué se construyó

- **Una sola tabla para los dos mecanismos** (`iam.action_token`): token de un solo uso, con
  `kind` (`invite`/`password_reset`), vencimiento y `used_at`. Son el mismo mecanismo con
  distinto propósito, no dos conceptos — separarlos en dos tablas hubiera duplicado sin motivo.
- `inviteUser`: si el correo no existe, crea el usuario en `invited` (el estado que `IAM-01` ya
  tenía en el esquema desde el principio, sin usarse nunca). Si ya existe un usuario **invited**
  con ese correo, lo trata como reenvío: invalida el token anterior y emite uno nuevo. Si el
  correo ya es de un usuario activo, rechaza.
- `redeemInvite`: valida el token (sin usar, sin vencer), crea la credencial con la contraseña
  que elige la persona, y pasa el usuario a `active`.
- `requestPasswordReset`: busca un usuario activo con ese correo; si no lo encuentra, **no hace
  nada y no falla** — misma respuesta para los dos casos, así no se puede usar para averiguar
  qué correos existen. Si lo encuentra, invalida cualquier token de recuperación anterior sin
  usar y emite uno nuevo.
- `redeemPasswordReset`: valida el token, cambia la contraseña, y **revoca todas las sesiones
  abiertas de ese usuario** — si alguien más tenía acceso con la contraseña vieja, queda afuera.
- **El envío de correo no vive en `iam`.** `iam` no puede depender de `comms` (`comms` ya
  depende de `iam`, sería circular) — `inviteUser`/`requestPasswordReset` publican un evento
  (`iam.user.invited` / `iam.password_reset.requested`) con el enlace ya armado, y
  `apps/worker` (que ya depende de `comms` y ya tenía manejadores triviales para
  `iam.user.created` en el mismo archivo) lo encola con `enqueueMessage` — mismo patrón que ya
  usa todo el resto del sistema para efectos secundarios de un evento.
- Rutas nuevas: `POST /v1/iam/invites` (requiere `iam.user.write`, igual que crear un usuario),
  `POST /v1/auth/invite/redeem` y `POST /v1/auth/password-reset/request` /
  `POST /v1/auth/password-reset/redeem` (sin sesión — es, literalmente, cómo alguien consigue
  una).

## Supuestos (regla 2 de `AGENTS.md`)

- **Vencimiento**: invitación 7 días, recuperación 1 hora — "vencimiento corto" para `IAM-09` se
  interpretó como horas, no días, porque es un circuito que se usa en el momento; una invitación
  puede esperar a que la persona tenga tiempo de revisar su correo.
- **El token viaja en el evento, en texto plano, una sola vez.** No es más sensible que lo que ya
  pasa hoy con cualquier plantilla de `comms`: el cuerpo ya renderizado (con el enlace adentro)
  queda en `comms.message.body`, en texto plano, apenas se encola — este token no es distinto.
- **La recuperación solo funciona sobre un usuario `active`.** Alguien `invited` todavía no tiene
  contraseña que recuperar — el camino correcto para esa persona es reenviarle la invitación, no
  "recuperar" algo que nunca existió.

## Cómo verificar

1. Invitar a un correo nuevo → el usuario queda `invited`; el mensaje encolado en `comms`
   contiene el enlace con el token.
2. Usar el enlace con una contraseña válida → el usuario pasa a `active` y puede loguearse.
3. Usarlo de nuevo → rechaza.
4. Invitar al mismo correo antes de que use el primer enlace → el primero deja de funcionar,
   solo el segundo sirve.
5. Pedir la recuperación con un correo que no existe y con uno que sí → misma respuesta en los
   dos casos.
6. Usar el enlace de recuperación, loguearse con la sesión vieja → ya no funciona.

## Criterios de aceptación

- Un enlace usado o vencido nunca permite el alta ni el cambio de contraseña.
- Reenviar una invitación invalida la anterior.
- Pedir la recuperación de un correo inexistente responde igual que uno existente.
- Cambiar la contraseña por este camino cierra todas las sesiones abiertas de esa cuenta.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de esta sesión).
- Límite de pedidos de recuperación por período (ej. "máximo 3 por hora") — no lo pide el
  criterio de aceptación.
