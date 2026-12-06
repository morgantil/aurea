# HU-080 · Desactivar el segundo factor (TOTP)

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | IAM (IAM-03) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

`IAM-03` (segundo factor) ya tenía `enrollTotp` y `confirmTotp`, pero ninguna forma de apagarlo
una vez confirmado. Una cuenta que lo activó para probarlo quedaba pidiendo el código para
siempre — sin una forma propia de sacárselo, solo quedaba como deuda manual en la base.

**Aclaración encontrada en el camino**: `IAM-03` dice "TOTP obligatorio para perfiles
administrativos", pero la implementación real nunca forzó la inscripción por rol — solo exige el
código a quien **ya confirmó** un factor (`login`: `if (mfa?.confirmed) { ... }`). No hay ninguna
pantalla ni regla que obligue a un administrador a inscribirse. Queda anotado como una
interpretación más floja que la del análisis funcional, no corregida en esta historia (ver
supuestos).

## Qué se construyó

- `disableTotp(context, userId)`: pone `confirmed = false` en el factor TOTP del usuario. El
  login deja de exigir el código de inmediato.
- `POST /v1/iam/mfa/disable`: autoservicio, igual criterio que `enroll`/`confirm` — el usuario
  actúa sobre su propio factor, sin permiso especial.
- Volver a activarlo después es el mismo `enrollTotp` que ya existía (genera un secreto nuevo,
  `ON CONFLICT ... DO UPDATE confirmed = false`) seguido de `confirmTotp` — no hizo falta tocar
  nada de eso.

## Supuestos (regla 2 de `AGENTS.md`)

- **No se corrige la brecha entre "obligatorio por rol" (lo que dice `IAM-03`) y "exigido solo si
  ya está confirmado" (lo que hace el código).** Es un hallazgo de esta sesión, pedido
  explícitamente por el usuario como "lo deshabilitamos ahora, lo agregamos después" — construir
  la obligatoriedad real por rol es una decisión de producto aparte (¿se fuerza en el primer
  login? ¿con qué período de gracia?) que no se tomó acá.
- **Desactivarlo no borra el secreto ni el historial de uso**, solo lo marca sin confirmar — así
  si se reactiva sin volver a escanear el QR (poco probable, pero posible) no hay sorpresas; en la
  práctica `enrollTotp` genera uno nuevo igual.

## Cómo verificar

1. Inscribir y confirmar un TOTP para un usuario; loguearse sin código → rechaza.
2. `POST /v1/iam/mfa/disable` con la sesión de ese usuario.
3. Loguearse sin código → entra.
4. Volver a inscribir y confirmar → vuelve a exigir el código.

## Criterios de aceptación

- Desactivar el segundo factor hace que el login deje de exigirlo en el acto.
- Se puede volver a activar después sin dejar la cuenta en un estado raro.

## Fuera de alcance

- Forzar la inscripción de TOTP por rol (la brecha encontrada arriba).
- Pantalla propia (ya existe `enroll`/`confirm` sin pantalla; esto sigue ese mismo criterio).
