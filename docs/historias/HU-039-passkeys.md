# HU-039 — Passkeys: login sin contraseña

**Módulo**: IAM · **Prioridad**: Could · **Estado**: lista
**Cubre**: IAM-04 del análisis funcional.

## Propósito

Registrar un passkey (huella, cara, llave de seguridad) y poder entrar con él, sin contraseña.
IAM-04 pide exactamente eso: "un dispositivo registrado ingresa sin contraseña y puede
revocarse individualmente".

## Contrato

```http
POST /v1/iam/passkeys/register/options     (con sesión)   → { challengeId, options }
POST /v1/iam/passkeys/register/verify      (con sesión)   → 201 { id }
GET  /v1/iam/passkeys                      (con sesión)   → { passkeys: [...] }
DELETE /v1/iam/passkeys/:id                (con sesión)   → { id, revoked: true }

POST /v1/auth/passkey/options  { email }   (sin sesión)   → { challengeId, options }
POST /v1/auth/passkey/verify   { challengeId, response }  → 200 { token, userId }
```

## Escenarios

```gherkin
Escenario: registrar un passkey
  Dado un usuario con sesión
  Cuando completa la ceremonia de registro con su dispositivo
  Entonces el passkey queda asociado a su cuenta, con un nombre

Escenario: entrar sin contraseña
  Dado un passkey ya registrado
  Cuando se pide el login por correo y se completa la ceremonia
  Entonces se obtiene una sesión válida, igual que con contraseña

Escenario: revocar impide entrar con ese dispositivo
  Dado un passkey revocado
  Cuando se intenta usarlo para entrar
  Entonces se rechaza

Escenario: no se enumeran correos
  Cuando se pide el login para un correo inexistente, o uno que existe sin passkeys
  Entonces el mismo mensaje en los dos casos

Escenario: el desafío no se reutiliza
  Cuando se intenta verificar la misma respuesta dos veces
  Entonces la segunda vez se rechaza
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Tabla propia, no reutiliza `iam.mfa_factor`**: la forma de una credencial WebAuthn
  (`credential_id`, clave pública, contador) no tiene nada que ver con un secreto TOTP; forzarla
  en la misma tabla hubiera sido más confuso que una tabla nueva.
- **El desafío de cada ceremonia se guarda y se borra al usarse** (`iam.webauthn_challenge`, TTL
  de 5 minutos): nunca se reutiliza, ni por error ni por un intento de repetición.
- **Las acciones de "mis propios passkeys" no llevan permiso declarado**, igual que
  `enrollTotp`/`confirmTotp`: alcanza con la sesión, administrar tu propio segundo factor no es
  una acción que necesite autorización de otro.
- **El RP ID y los orígenes esperados se configuran por variable de entorno**
  (`WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS`), con default de desarrollo (`localhost`). En producción
  hace falta configurarlos al dominio real — no hay ningún valor por defecto que sirva ahí.
- **Verificación con la librería real** (`@simplewebauthn/server`), no reimplementada: WebAuthn
  es criptografía con muchas formas de hacerlo mal; una librería ya auditada es más confiable que
  código propio.
- **Sin interfaz para registrar un passkey**: no existe ninguna pantalla de autoservicio para
  segundo factor en este proyecto todavía (ni para TOTP, que lleva varias historias funcionando
  solo por API). Se agregó el botón de **entrar** sin contraseña en `Login.tsx`, porque es la
  mitad de la experiencia que de verdad importa (el login en sí); registrar uno se hace hoy por
  API directa, igual que enrolar TOTP.

## Cómo se probó (sin navegador real, con criptografía real)

Las pruebas de aceptación (`apps/api/src/passkeys.test.ts`) no usan un navegador: construyen la
ceremonia completa a mano (par de claves EC P-256, `authenticatorData`, CBOR, firma ECDSA) con
`webauthn-test-helpers.ts`, y esa construcción pasa por la verificación **real** de
`@simplewebauthn/server` — no hay ningún mock de la librería. Aparte, se probó a mano en un
navegador real (Chromium vía Playwright) que el botón nuevo de `Login.tsx` llega hasta el pedido
de opciones y muestra el error correcto cuando no hay passkey registrado; completar la ceremonia
de verdad necesita un autenticador real o uno virtual de CDP, que este entorno no permite abrir.

## Criterios de aceptación

- Registrar, listar y revocar un passkey, con sesión.
- Entrar sin contraseña con un passkey vigente.
- Un passkey revocado no permite entrar.
- Ningún mensaje distingue "correo inexistente" de "correo sin passkeys".
- Un desafío usado dos veces se rechaza la segunda vez.

## Fuera de alcance

- Pantalla de autoservicio para registrar/listar/revocar passkeys (queda por API, como TOTP).
- Passkeys como único método (sin contraseña en absoluto) — hoy convive con la contraseña, no la
  reemplaza.
