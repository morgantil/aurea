# ADR-014 · Sesión real para la consola de superadmin (PLT-12)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`PLT-12` pide que la consola de superadmin tenga una sesión real. Hoy (`operator-auth.ts`) cada
superadmin ya tiene su propio token (no uno compartido, eso ya se corrigió antes), guardado como
hash y resuelto a una persona concreta — pero ese token **no vence nunca** y no hay ningún login
con contraseña: es un secreto de larga vida que alguien le entrega a mano. Deuda conocida desde
2026-11-28, señalada otra vez en la auditoría del 2026-12-06. Faltaba decidir con qué mecanismo
reemplazarlo: ¿contraseña + sesión con vencimiento, lo mismo más TOTP obligatorio, o dejarlo como
está?

## Decisión

**Contraseña + sesión con vencimiento**, sin exigir TOTP para este caso particular.

- `platform.operator` gana una contraseña (hasheada igual que `iam.user`) y un flujo de login
  propio de la consola (no se reutiliza el login de `iam`: el superadmin no es un usuario de
  ningún tenant, es una identidad de plataforma aparte, como ya lo es `platform.operator`).
- El login devuelve un token de sesión con vencimiento (mismo mecanismo de expiración que ya usa
  `iam`), no el token estático de larga vida de hoy.
- El token estático actual (`token_hash` en `platform.operator`) se da de baja una vez migrado:
  no quedan las dos formas de entrar en paralelo.
- No se exige TOTP acá: queda cubierto por `ADR-015` solo para roles administrativos _de un
  negocio_, no para la plataforma. Si más adelante se quiere TOTP también para la consola, es una
  decisión aparte.

## Cuándo revisar esto

Si en algún momento se decide que la consola necesita doble factor (por ejemplo, tras un
incidente de seguridad o una auditoría externa), se revisa con su propio ADR — no se asume acá.

## Consecuencias

**Se gana**: la consola deja de depender de un secreto estático sin vencimiento, que es el tipo
de credencial más caro de rotar si se filtra.

**Se pierde / queda pendiente**: la historia que implemente esto tiene que decidir el detalle
operativo (¿hay un usuario "superadmin" por tenant especial, o una tabla propia de operadores de
plataforma?) — ese detalle no es parte de esta decisión, es diseño de implementación.
