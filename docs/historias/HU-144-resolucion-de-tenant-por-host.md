# HU-144 · Resolución del negocio por host en el pipeline de requests (PLT-03)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`PLT-03` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:168-171`): "La petición se enruta al
negocio según el subdominio o dominio propio, con caché invalidable por evento." → Aceptación:
"dos negocios en el mismo proceso no comparten contexto; un host desconocido devuelve error claro
sin filtrar la existencia de otros negocios."

Gap técnico, no funcional: no requirió relevamiento de SIAP (SIAP no tiene este problema — es
mono-negocio por instalación). `resolveTenantByHost` (`packages/modules/platform`) ya existía,
con caché de 30s e invalidación en `changeTenantStatus`/`closure.ts`, y ya estaba conectado a
`GET /v1/tenant/resolve` (lo usa el frontend para ubicar el negocio antes del login). Lo que
faltaba: el guardián de sesión real (`apps/api/src/server.ts`, el `preHandler` que corre en
**cada** request autenticado) nunca lo llamaba — confiaba en el header `x-tenant-id` tal cual lo
mandara el cliente, sin cruzarlo contra el host real de la petición. Dos negocios en el mismo
proceso sí comparten contexto si quien llama puede mentir sobre cuál es.

## Decisión de diseño

**Cruce, no reemplazo.** La alternativa de fondo — resolver el tenant _solo_ por host y sacar
`x-tenant-id` del contrato — es un cambio mucho más grande (toca cada test, cada integración, cada
llamador existente) para un beneficio que el cruce ya cubre. En cambio, cuando el host de la
petición tiene una ruta registrada en `platform.tenant_route`, el negocio que indica esa ruta
tiene que coincidir con el `x-tenant-id` declarado — ya no alcanza con mandar el header de
cualquier negocio para entrar a otro usando su propio subdominio.

**Sin ruta para el host, se seguía confiando en el header — igual que antes.** Llamar a la API
directo por IP, desde un entorno de prueba, o un negocio sin subdominio asignado todavía no tiene
nada contra qué cruzar `x-tenant-id`. En esos casos el guardián no cambia de comportamiento: la
petición sigue su camino de siempre. Esto es justamente lo que mantiene sin romper la batería de
pruebas de aceptación existente, que usa tenants sintéticos (UUIDs inventados, sin fila en
`platform.tenant` ni ruta) para aislar cada módulo sin tener que dar de alta un negocio completo
por cada prueba.

**Mismatch, no ausencia, dispara el rechazo.** Un host desconocido (`NOT_FOUND` de
`resolveTenantByHost`) no es un error de seguridad — es la ausencia de información, y se trata
igual que no tener ruta: se sigue el camino de siempre. Lo que sí se rechaza, con `403`, es un
host que **sí** resuelve a un negocio y ese negocio **no** es el que dice el header. Ningún caso
devuelve detalle del negocio ajeno (ni su nombre, ni su id): el mensaje es genérico.

**No se tocó la caché ni su invalidación.** `resolveTenantByHost` ya invalida por evento
(`clearTenantCache()` en `changeTenantStatus` y `closure.ts`) y no cachea negativos (una ruta
recién creada se resuelve de inmediato, sin esperar el TTL de 30s a que expire una entrada
"no existe" que nunca se guardó). Ese comportamiento ya cumplía la letra de "caché invalidable
por evento"; esta historia solo conecta la función al pipeline real de requests.

## Supuestos

- `PLT-02` (subdominio único, lista de reservados, validación de formato) ya estaba construido
  (`assertSubdomain`, `provisionTenant`) antes de esta historia — no requirió cambios.
- El cruce vive en el primer `preHandler` del guardián de sesión (`apps/api/src/server.ts`), antes
  de resolver la sesión: un mismatch de host se rechaza aunque el token sea válido.
- No se agregó ninguna ruta nueva ni se cambió el contrato de ninguna existente: `x-tenant-id`
  sigue siendo obligatorio y es lo que cada módulo usa para scopear sus consultas.

## Gherkin

```gherkin
Escenario: el host coincide con el negocio declarado
  Dado un negocio con una ruta registrada para su host
  Cuando se pide cualquier ruta autenticada con ese host y el x-tenant-id de ese negocio
  Entonces la petición sigue normalmente

Escenario: el host no coincide con el negocio declarado
  Dado dos negocios, cada uno con sesión propia
  Y una ruta registrada que asocia un host al primer negocio
  Cuando se pide una ruta autenticada con ese host pero el x-tenant-id del segundo negocio
  Entonces la respuesta es 403, sin filtrar nada del negocio ajeno

Escenario: el host no tiene ninguna ruta registrada
  Cuando se pide una ruta autenticada con un host sin ruta
  Entonces la petición sigue confiando en x-tenant-id, igual que antes
```

## Qué se construyó

- **`apps/api/src/server.ts`**: el guardián de sesión, dentro del mismo `preHandler` que valida
  `x-tenant-id`/`Authorization`, ahora llama a `resolveTenantByHost(request.headers.host)` cuando
  hay host. Si resuelve y el `tenantId` no coincide con el declarado, responde `403` ("Negocio
  incorrecto") y corta. Si no resuelve (host sin ruta) o lanza cualquier otro error, no cambia
  nada — sigue el camino anterior.

## Cómo verificar

```bash
pnpm --filter api typecheck
node_modules/.bin/vitest run apps/api/src/platform.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Dos negocios en el mismo proceso no comparten contexto: un negocio no puede usar el host
      registrado de otro para operar bajo su identidad.
- [x] Un host sin ruta registrada no rompe nada existente (tenants sintéticos de prueba, llamadas
      directas por IP).
- [x] El rechazo no filtra la existencia ni el nombre del negocio dueño real del host.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (circular de `comms`).

## Fuera de alcance

- Sacar `x-tenant-id` del contrato y resolver _solo_ por host: cambio mayor, no es lo que este
  gap pedía resolver (ver "Decisión de diseño").
- `PLT-02` (ya construido antes de esta historia).
