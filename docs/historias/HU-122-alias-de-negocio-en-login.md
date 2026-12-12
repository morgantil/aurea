# HU-122 · Alias de negocio en el login (IAM)

| Campo         | Valor          |
| ------------- | -------------- |
| **Módulo**    | iam / platform |
| **Prioridad** | Should         |
| **Estado**    | lista          |

## Propósito

Con AUREA desplegado para pruebas con colegas en un dominio único de Vercel (sin subdominio por
negocio todavía), el campo "Negocio" del login pedía tipear el UUID del tenant tal cual — un
identificador largo, nada memorable, pensado solo como atajo de desarrollo. El propio texto de
ayuda del campo ya decía "en producción se resuelve por el dominio": esta historia adelanta esa
resolución al login mismo, sin esperar a tener subdominios reales.

`platform.tenant_route` y el endpoint público `GET /v1/tenant/resolve?host=...`
(`resolveTenantByHost`) ya existen desde el aprovisionamiento de negocios — están pensados
exactamente para resolver un host a un tenant. No hacía falta ninguna decisión de producto nueva:
alcanza con que el login llame a ese mismo endpoint con lo que la persona tipeó antes de armar la
sesión.

## Qué se construye

- **`apps/web/src/paginas/Login.tsx`**: nueva función `resolverNegocio(entrada)` que llama a
  `GET /api/v1/tenant/resolve?host=<entrada>` antes de loguear (con contraseña y con passkey). Si
  hay una ruta con ese host/alias, usa el `tenantId` resuelto; si no (404, o sin conexión), asume
  que lo tipeado ya es el identificador — compatibilidad hacia atrás con quien sigue pegando el
  UUID directo.
- **Dato de prueba**: se agregó una fila en `platform.tenant_route` (`host = 'tienda1'`,
  `kind = 'custom'`) apuntando al negocio de demostración ya provisionado para que los colegas
  invitados a probar tipeen `tienda1` en vez del UUID. No es código, es un dato del entorno de
  pruebas — no se migra.

## Gherkin

```gherkin
Escenario: se ingresa con un alias de host en vez del UUID
  Dado un negocio con una ruta registrada de host "tienda1"
  Cuando se tipea "tienda1" en el campo Negocio y se envía el formulario
  Entonces la sesión se arma contra el negocio dueño de esa ruta

Escenario: se sigue admitiendo el identificador directo
  Dado un negocio sin ningún alias de host registrado
  Cuando se tipea su UUID en el campo Negocio
  Entonces la sesión se arma igual, como antes de esta historia
```

## Supuestos

- `kind = 'custom'` (ya permitido por el check existente de `platform.tenant_route`) es la
  categoría correcta para un alias de pruebas que no es un subdominio real.
- No se tocó ningún otro módulo: toda la resolución ya existía (`resolveTenantByHost`), esto solo
  la conecta desde la pantalla de login.
- El proyecto no tiene pruebas automatizadas de frontend (`apps/web` no corre `vitest`): la lógica
  nueva es un `fetch` de cuatro líneas sobre un endpoint ya probado en `platform`
  (`resolve-tenant.test.ts`), consistente con "la web solo muestra y envía" de `AGENTS.md`.

## Cómo verificar

```bash
node_modules/.bin/tsc -p apps/web --noEmit
pnpm verify
```

Manualmente: en https://aurea-web-mocha.vercel.app, tipear `tienda1` en "Negocio" y las
credenciales del negocio de demostración (entregadas al usuario en el chat, no en este
archivo — mismo criterio que la entrada de `pendientes.md` sobre el despliegue de pruebas).

## Criterios de aceptación

- [x] El login resuelve un alias de host antes de autenticar.
- [x] Un UUID directo sigue funcionando sin alias registrado.
- [x] `tsc --noEmit` de `apps/web` en verde.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

Subdominios reales por negocio (requiere dominio propio, no el compartido de Vercel) — queda
igual que antes, documentado como pendiente.
