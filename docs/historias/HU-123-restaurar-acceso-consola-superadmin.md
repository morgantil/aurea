# HU-123 · Restaurar el acceso a la consola de superadmin (PLT-12)

| Campo         | Valor    |
| ------------- | -------- |
| **Módulo**    | platform |
| **Prioridad** | Must     |
| **Estado**    | lista    |

## Propósito

El usuario pidió explícitamente poder entrar como superadmin desde el navegador — y al buscarla
se encontró que la consola **ya existe** (`/admin`, `apps/web/src/admin/Admin.tsx`, bastante
completa: alta de negocios, planes, facturación de plataforma, sesiones de soporte), contrario a
lo que se había informado antes en esta misma conversación.

El problema real no es que falte la pantalla: es que quedó **rota** desde `HU-117`. Esa historia
(2026-12-08, `ADR-014`) dio de baja el token estático de `platform.operator` a favor de una
sesión real por contraseña (`loginOperator`/`authenticateOperator`, ver
`docs/historias/HU-117-sesion-real-superadmin.md`) — pero solo tocó el backend y sus pruebas. Se
olvidaron dos consumidores del viejo esquema:

- **`apps/web/src/admin/Admin.tsx`** (`Ingreso`): el formulario de entrada sigue pidiendo pegar un
  "Token de superadmin" de al menos 20 caracteres y lo manda directo como `Authorization: Bearer`
  — pero `authenticateOperator` ya no lee `token_hash`, solo sesiones reales de
  `operator_session`. Ese token nunca más se valida: la consola está inaccesible para cualquiera
  desde que se desplegó `HU-117`.
- **`tools/db/operator-add.mjs`**: sigue generando un token aleatorio y guardándolo en
  `token_hash` — la única herramienta para dar de alta un superadmin escribe en una columna que
  el código de autenticación ya no lee. Ni siquiera se puede arrancar de cero: no pide ni guarda
  una contraseña.

No es una historia de "construir pantalla nueva": es cerrar un cabo que `HU-117` dejó suelto.

## Qué se construye

- **`tools/db/operator-add.mjs`**: en vez de un token, genera una contraseña aleatoria (se
  muestra una sola vez, igual que antes) y la guarda hasheada en `password_hash` con el mismo
  algoritmo que el resto del sistema (`@node-rs/argon2`, argon2id, mismos parámetros que
  `hashPassword` de `iam` — no se reinventa, se replica porque el script corre con `node` plano,
  sin paso de compilación, y no puede importar un módulo de un paquete del workspace). Ya no
  toca `token_hash`.
- **`package.json`** (raíz): nueva `devDependency` `@node-rs/argon2`. No va en
  `tools/package.json` — ese archivo existe pero **no es miembro real del workspace pnpm**: el
  glob `tools/*` de `pnpm-workspace.yaml` matchea subcarpetas (`tools/db`, `tools/ci`, ...), no el
  `package.json` de `tools/` en sí. El patrón ya existente para scripts `node` planos de
  `tools/db/*.mjs` (como `pg`, `tsx`) es declarar la dependencia en la raíz.
- **`apps/web/src/admin/api-admin.ts`**: nueva función `loginOperador(email, password)` que llama
  a `POST /v1/platform/auth/login` (la misma ruta que ya usa el login real desde `HU-117`) y
  devuelve el token de sesión.
- **`apps/web/src/admin/Admin.tsx`** (`Ingreso`): el formulario pide correo y contraseña en vez
  de un token para pegar, llama a `loginOperador` y guarda el token de sesión que devuelve con
  el mismo `guardarToken` de siempre — el resto de la consola no cambia, porque ya recibía un
  token opaco y seguía usándolo igual.

## Gherkin

```gherkin
Escenario: un operador nuevo puede entrar a la consola desde cero
  Dado que se lo da de alta con "node tools/db/operator-add.mjs"
  Cuando entra a /admin con el correo y la contraseña que el script mostró
  Entonces ve la consola de superadmin, no un error de token inválido

Escenario: el viejo flujo de pegar un token ya no existe
  Cuando se abre /admin sin sesión
  Entonces el formulario pide correo y contraseña, no un token para pegar
```

## Supuestos

- No se agrega ruta de alta de operadores por API ni cambio de contraseña propio — sigue fuera de
  alcance, como ya fijó `HU-117`; esto solo arregla los dos consumidores que quedaron
  desincronizados con esa decisión.
- `token_hash` de `platform.operator` sigue sin borrarse de la tabla (igual que decidió `HU-117`,
  por si sirve para auditar), pero ahora tampoco ningún _tooling_ vuelve a escribirla.

## Cómo verificar

```bash
node tools/db/operator-add.mjs "Nombre de prueba" prueba@aurea.app
node_modules/.bin/tsc -p apps/web --noEmit
pnpm --filter api test -- platform
```

Manualmente: entrar a `/admin` con el correo y la contraseña que imprime el script.

No se corrió `pnpm verify` completo: sus pasos `lint` (biome) y `check:boundaries`
(`dependency-cruiser`) fallan en este entorno por motivos ya conocidos y ajenos a este cambio —
Node 20.20.2 no cumple el `^22||^24||>=26` que pide `dependency-cruiser`, y hay una base de
warnings de lint preexistente. Se corrieron por separado `tsc`, `test` y `biome check` sobre los
archivos tocados.

## Criterios de aceptación

- [x] `operator-add.mjs` genera y guarda una contraseña (`password_hash`), no un token estático.
- [x] La consola `/admin` se loguea con correo y contraseña contra `/v1/platform/auth/login`.
- [x] `tsc --noEmit` de `apps/web` en verde.
- [x] Verificado manualmente en el navegador: alta de operador + login + consola con datos reales.
- [x] Sin regresiones nuevas de lint en los archivos tocados (`biome check`).

## Fuera de alcance

Alta de operadores por API, cambio de contraseña propio, revocar una sesión antes de que venza —
los tres ya estaban fuera de alcance en `HU-117` y siguen estándolo acá.
