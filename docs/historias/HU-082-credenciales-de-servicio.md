# HU-082 · Credenciales de servicio

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | IAM (IAM-13) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

Segunda de las cuatro piezas que la revisión de `IAM` encontró sin construir. Una integración que
llama a la API de AUREA desde afuera (no un navegador con sesión de una persona) necesita una
credencial propia: con un alcance declarado que limite qué puede hacer, y un vencimiento, para no
depender de que alguien se acuerde de revocarla.

Es la contraparte de entrada de lo que `HU-077` ya resolvió para la salida: ahí AUREA llama a un
webhook de un tercero con un secreto que AUREA emite; acá un tercero llama a la API de AUREA con
una credencial que AUREA emite.

## Gherkin

```gherkin
Escenario: crear una credencial con alcance y vencimiento
  Cuando un administrador crea una credencial de servicio con un alcance y un vencimiento
  Entonces recibe el token una sola vez
  Y la credencial puede usarse en lugar de una sesión para los permisos de su alcance

Escenario: el alcance limita lo accesible
  Dada una credencial cuyo alcance no incluye un permiso
  Cuando se la usa para llamar a una ruta que exige ese permiso
  Entonces se rechaza con 403

Escenario: revocar corta el acceso de inmediato
  Dada una credencial activa
  Cuando se la revoca
  Entonces deja de funcionar en la siguiente llamada

Escenario: vencida, deja de funcionar
  Dada una credencial cuyo vencimiento ya pasó
  Cuando se la usa
  Entonces se rechaza, igual que una revocada

Escenario: no puede escalar su propio alcance
  Cuando se intenta crear una credencial cuyo alcance incluye administrar credenciales de servicio
  Entonces se rechaza
```

## Qué se construyó

- **Una tabla nueva** (`iam.service_credential`): `name`, `token_hash`, `scope` (arreglo de
  permisos, reusando el mismo catálogo que ya usan los roles — `PERMISSIONS` en
  `domain/iam.ts`), `expires_at` (obligatorio), `revoked_at`, `last_used_at`.
- **El alcance es, literalmente, una lista de los mismos permisos que ya existen** — no se inventó
  un sistema de alcance paralelo al de roles. `createServiceCredential` valida cada permiso del
  alcance contra `assertKnownPermission` (la misma función que ya usa `requirePermission` para que
  ninguna ruta declare un permiso que no existe).
- `requirePermission` (el middleware que ya usa toda la API) ahora prueba dos caminos: si el
  `Bearer` es una sesión real, revisa el rol como siempre; si no, prueba si es una credencial de
  servicio vigente y revisa si el permiso pedido está en su alcance. Una credencial de servicio
  nunca pasa por `authorizeForUser` ni por sucursal — su alcance es plano, por permiso, no por rol
  ni por sucursal.
- El guardián global (`apps/api/src/server.ts`) deja pasar una credencial de servicio igual que una
  sesión (sin eso, nunca llegaría a la ruta para que `requirePermission` evalúe su alcance), pero
  **no** fija `x-user-id` — no hay una persona detrás, así que no hay un autor humano que registrar
  en los campos `created_by` de lo que la integración haga.
- **Una credencial no puede incluir en su alcance el permiso que administra credenciales**
  (`iam.service_credential.write`) — si pudiera, una credencial filtrada podría crearse otras
  credenciales con más alcance del que su creador quiso darle.
- Rutas nuevas, todas bajo `iam.service_credential.write` (`Must` por diseño: crear o revocar una
  credencial de servicio es tan sensible como crear o revocar un rol):
  `POST /v1/iam/service-credentials` (crea, devuelve el token una sola vez),
  `GET /v1/iam/service-credentials` (lista, sin el token — nunca se puede volver a ver),
  `POST /v1/iam/service-credentials/:id/revoke`.

## Supuestos (regla 2 de `AGENTS.md`)

- **El vencimiento es obligatorio**, no un valor por defecto silencioso — el requisito dice
  explícitamente "con alcance _y_ vencimiento"; no se aceptó pedirlo sin uno.
- **Sin tope máximo de vencimiento.** El requisito no pide uno; no se inventó un límite arbitrario
  (ej. "máximo 1 año") sin que algo lo exigiera.
- **El alcance es una lista plana de permisos, sin sucursal.** Los permisos con `scope: "branch"`
  (ej. `finance.cash.close`) igual pueden declararse en el alcance de una credencial, pero esa
  credencial queda habilitada para **todas** las sucursales del negocio en ese permiso — no hay
  concepto de "credencial de esta sucursal". Si se necesita eso, es una historia aparte.
- **Un solo permiso para administrar credenciales** (`iam.service_credential.write`, cubre crear,
  listar y revocar), igual que `iam.role.write` ya cubre crear y asignar roles sin un permiso de
  lectura separado.

## Cómo verificar

1. Crear una credencial con un alcance de un solo permiso y un vencimiento corto → devuelve un
   token.
2. Llamar a una ruta que exige ese permiso con `Authorization: Bearer <token>` (sin sesión, sin
   `x-user-id` propio) → funciona.
3. Llamar a una ruta que exige un permiso fuera del alcance → `403`.
4. Revocarla y repetir el paso 2 → `401`.
5. Esperar a que venza (o crearla con un vencimiento ya pasado) y repetir el paso 2 → `401`.
6. Intentar crear una credencial con `iam.service_credential.write` en su alcance → se rechaza.

## Criterios de aceptación

- Un token revocado deja de funcionar de inmediato.
- El alcance declarado limita los endpoints accesibles: un permiso fuera del alcance es `403`.
- Una credencial vencida se trata igual que una revocada.
- El token completo solo se devuelve una vez, al crearla.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de esta sesión).
- Alcance por sucursal para permisos `scope: "branch"` (ver supuestos).
- Rotación de token sin cambiar de credencial (hoy, rotar es revocar y crear una nueva).
