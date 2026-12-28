# HU-152 · Cabeceras HTTP de seguridad y detección de secretos en CI

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`docs/seguridad.md` §3 lista siete verificaciones que tienen que estar en verde antes de un
merge, entre ellas `check-headers` (falta CSP, HSTS o cookie mal configurada) y `check-secrets`
(credencial detectada en el repositorio). Una auditoría de seguridad encontró que ninguna de las
dos existe: `tools/` no tiene esos archivos, `pnpm verify` no las corre, y la API no manda ninguna
cabecera de seguridad — no hay `@fastify/helmet` ni nada equivalente. El documento describía un
control que no existía: exactamente lo que su propia regla de oro prohíbe ("un control que no se
prueba, no existe").

Esta historia no es paridad SIAP (no forma parte de `docs/cobertura-requisitos.md`): es deuda de
seguridad encontrada al auditar el propio documento.

## Decisión de diseño

**Cabeceras escritas a mano, no `@fastify/helmet`.** El entorno donde se construyó esta historia
no tiene acceso de red para instalar paquetes nuevos (confirmado: `pnpm install` solo resuelve
offline contra el store local, y ni `@fastify/helmet` ni `@fastify/rate-limit` están en ese
store). Se agrega un hook `onSend` en `apps/api/src/server.ts` que manda las cabeceras mínimas:
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Content-Security-Policy: default-src 'none'` (esto es una API JSON pura, nunca sirve HTML — el
CSP puede ser el más estricto posible) y `Strict-Transport-Security`. El contrato es el mismo que
pediría `@fastify/helmet`; si en algún momento hay acceso de red, cambiar la implementación por el
paquete no cambia ninguna prueba.

**`check-secrets` por heurística, no por lista fija.** Escanea `git ls-files` (el árbol actual, no
el historial de git — un escaneo de historial es un trabajo de otro alcance) buscando: claves de
AWS (`AKIA[0-9A-Z]{16}`), cabeceras de clave privada, archivos `.env*` rastreados que no sean
`.env.example`, y asignaciones a variables con nombre de credencial (`apiKey`, `secret`,
`password`, `token`) cuyo valor "parece real" (longitud, mezcla de letras/dígitos, sin marcas de
que es un valor de prueba). Los fixtures de este repo usan contraseñas con un símbolo insertado
para cumplir la política de complejidad (`"Pr#ueba-sesion-..."`) — la marca de descarte busca
`ueba` (no `prueba` literal) para no romperse con ese símbolo en el medio.

**Las credenciales de demostración documentadas no son un hallazgo.** `demo@aurea.local` /
`arbet-clinica-2026-ok` está publicado a propósito en `docs/runbook.md` y `docs/qa/protocolo.md`
para que cualquiera que siga el runbook local lo use — pedirle a `check-secrets` que lo bloquee
sería pedirle a la documentación que mienta. El chequeo lee esos dos documentos y descarta
cualquier valor que ya esté publicado ahí, en vez de tener una lista de excepciones fija que se
desactualiza.

**Un hallazgo real, corregido en esta misma historia.** `scripts/forma-detalle.mjs` (un script de
diagnóstico, no probado por nadie desde que se escribió) tenía un token de sesión real hardcodeado
en el código, a diferencia de `scripts/forma-centros.mjs` (mismo propósito, mismo tipo de script)
que ya lo recibía por `process.argv[2]`. Se corrigió con el mismo patrón.

## Supuestos

- No se instaló `@fastify/helmet` ni `@fastify/rate-limit` por falta de acceso de red en este
  entorno — ver Decisión de diseño. Queda documentado en `pendientes.md` como mejora cuando haya
  acceso de red: reemplazar el hook manual por el paquete no cambia el contrato ni las pruebas.
- `check-secrets` escanea el árbol de trabajo actual, no el historial de git. Un secreto que ya
  fue commiteado y después borrado del árbol actual no se detecta — está fuera de alcance de esta
  historia (sería una auditoría completa del historial, trabajo propio y mayor).
- `Strict-Transport-Security` se manda siempre, incluso sin TLS directo (el entorno de pruebas es
  HTTP plano) — es inofensivo: un cliente sin TLS simplemente la ignora, y en producción (detrás
  de un proxy con TLS) es donde cumple su función.

## Gherkin

```gherkin
Escenario: toda respuesta de la API trae las cabeceras de seguridad mínimas
  Dado cualquier endpoint de la API
  Cuando se pide una respuesta
  Entonces trae X-Content-Type-Options, X-Frame-Options, Content-Security-Policy y HSTS

Escenario: check-secrets no bloquea una credencial de prueba obviamente ficticia
  Dado un archivo de prueba con una contraseña de fixture como "Pr#ueba-sesion-2026"
  Cuando se corre check-secrets
  Entonces no se reporta como hallazgo

Escenario: check-secrets bloquea una credencial que parece real
  Dado un archivo con una variable `apiKey` asignada a un valor con forma de clave real (no un
    placeholder, no una palabra que delate que es de prueba)
  Cuando se corre check-secrets
  Entonces se reporta el archivo y la línea, y el proceso termina con código 1
```

## Qué se construyó

- **`apps/api/src/server.ts`**: hook `onSend` que manda `X-Content-Type-Options`,
  `X-Frame-Options`, `Content-Security-Policy` y `Strict-Transport-Security` en toda respuesta.
- **`tools/check-headers.mjs`**: levanta `buildServer()` con `app.inject`, pide `/health` y
  verifica que las cabeceras estén presentes con el valor esperado.
- **`tools/check-secrets.mjs`**: escanea `git ls-files` buscando claves de AWS, cabeceras de
  clave privada, archivos `.env*` rastreados y credenciales asignadas a variables sospechosas que
  "parecen reales" (ver Decisión de diseño).
- **`scripts/forma-detalle.mjs`**: ya no tiene un token hardcodeado; lo recibe por argumento, como
  `scripts/forma-centros.mjs`.
- **`apps/api/src/observability.test.ts`**: nueva prueba que verifica las cuatro cabeceras en una
  respuesta real.
- **`package.json`**: nuevos scripts `check:headers` (corre con `tsx`, porque el servidor es
  TypeScript con sintaxis que el _type-stripping_ nativo de Node no soporta) y `check:secrets`,
  ambos agregados a `verify`.
- **`docs/seguridad.md`** §3: corregido para reflejar que `check-headers` y `check-secrets` ahora
  existen y están en CI (antes el documento los daba por hechos sin que existieran).

## Cómo verificar

```bash
node tools/check-secrets.mjs
pnpm check:headers
node_modules/.bin/vitest run apps/api/src/observability.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Toda respuesta de la API trae `X-Content-Type-Options`, `X-Frame-Options`,
      `Content-Security-Policy` y `Strict-Transport-Security`.
- [x] `pnpm check:headers` falla si alguna cabecera falta (probado localmente comentando el hook).
- [x] `pnpm check:secrets` no reporta ningún hallazgo sobre el árbol actual del repositorio.
- [x] `pnpm check:secrets` reporta una credencial que "parece real" cuando se la agrega a propósito
      (probado localmente con un archivo temporal, no commiteado).
- [x] Ambos chequeos están dentro de `pnpm verify`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- `@fastify/helmet` y `@fastify/rate-limit` como paquetes reales (ver Supuestos) — cuando haya
  acceso de red, reemplazar el hook manual sin cambiar el contrato.
- Escaneo del historial de git (secretos commiteados y después borrados).
- El resto del checklist de `docs/seguridad.md` §5 (penetración externa, simulación de brecha,
  validación de esquema sistemática por ruta) — explícitamente fuera de alcance de esta ronda, ver
  `pendientes.md`.
