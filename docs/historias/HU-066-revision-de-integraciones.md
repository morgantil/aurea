# HU-066 · Revisión del módulo de integraciones (INT)

| Campo         | Valor                                   |
| ------------- | --------------------------------------- |
| **Módulo**    | integrations                            |
| **Prioridad** | Must (bug de seguridad) / investigación |
| **Estado**    | lista                                   |

## Propósito

`INT` quedó marcado 🔴 en `cobertura-requisitos.md` ("puertos definidos, adaptadores simulados;
webhooks sin consumidores") desde que se escribió esa evaluación. Al revisarlo hoy, en modo
autónomo, contra el código real: esa evaluación miraba solo el módulo genérico `integrations`
(`packages/modules/integrations/`) y no los adaptadores reales que se construyeron después en
otros módulos. Esta historia es la revisión, no una reescritura — documenta lo que ya está hecho
(aunque viva en otro lado), corrige un bug de seguridad real que encontró la revisión, y dice con
precisión qué de `INT` sigue sin construir y por qué.

## Hallazgo: dos sistemas de integración paralelos

El proyecto tiene, hoy, **dos** maneras de "hablar con un proveedor externo":

1. **La real**: cada módulo de negocio tiene su propio puerto y su propio adaptador —
   `payments` (Mercado Pago real + simulado, `HU-053`/`HU-062`), `comms` (Twilio + SendGrid +
   simulado, `HU-054`/`HU-064`). Cada uno resuelve su credencial por negocio, cae a un simulado
   si no hay nada configurado, y nunca mezcla las dos cosas.
2. **La genérica, sin usar**: el módulo `integrations` (`connect`/`disconnect`/`chargeSale`/
   `sendWhatsApp`/`syncAppointment`/`issueFiscal`, con sus propios `FakePayments`/`FakeMessaging`/
   `FakeFiscal`/`FakeCalendar`). Nada del flujo real de la aplicación lo llama — ni `scheduling`
   dispara `syncAppointment` al crear un turno, ni `sales` llama a `chargeSale`, ni `comms` pasa
   por `sendWhatsApp`. Solo `apps/api/src/server.ts` registra sus rutas; nadie más lo importa.
   Es un diseño inicial que quedó reemplazado por los puertos específicos de cada módulo, sin que
   nadie lo retirara.

**No se tocó esta vez** (es una decisión de arquitectura, no un bug): si este módulo se retira,
se fusiona con los puertos reales, o se deja como una capa genérica para proveedores que todavía
no tienen su propio módulo (como el calendario, que hoy no tiene equivalente real en ningún
lado) es una decisión de los responsables del proyecto, no algo para resolver en silencio dentro
de una revisión.

## Bug de seguridad real, corregido

`GET /v1/integrations` (lista conexiones, **incluido `credentials_ref`**) y
`GET /v1/integrations/history` (historial de sincronización, con referencias a cobros y
mensajes) **no pedían ningún permiso** — alcanzaba con un `x-tenant-id` válido, sin sesión real
ni rol. Se agregó el permiso `integrations.connection.read` (sensible) y se exige en las dos
rutas. Se agregó a `GETS_SENSIBLES` en `tools/check-authz.mjs` para que una regresión futura la
detecte sola.

## `INT` requisito por requisito

- **`INT-05` · Exportación completa** — **ya satisfecho**, en otro lado: `exportTenantData`
  (`HU-037`, `PLT-11`) exporta todas las tablas de negocio de un tenant descubriéndolas por
  catálogo (no por una lista a mano), íntegro y solo de ese negocio. Cumple el criterio de
  aceptación tal cual está escrito. `cobertura-requisitos.md` nunca lo contó bajo `INT` porque
  vive en `platform`.
- **`INT-06` · Adaptadores de terceros detrás de puertos propios, con simulado** — **ya
  satisfecho**, en otro lado: `payments` y `comms` ya son exactamente ese patrón, y todo el
  sistema ya se opera en local sin credenciales reales (se viene haciendo toda esta sesión). El
  módulo genérico `integrations` también lo cumple por separado, pero sin uso real — ver el
  hallazgo de arriba.
- **`INT-03` · Credenciales de integración** (tokens con alcance y vencimiento, revocables, con
  registro de uso) — **no construido**. Es un concepto distinto al de `payments`/`comms` (esas
  son credenciales de AUREA _hacia_ un proveedor); esto es al revés: credenciales que AUREA
  _emite_ para que un tercero llame a la API de AUREA. Construir la emisión/revocación sin
  conectarla a ninguna ruta real que las use sería exactamente el tipo de implementación a medias
  que las reglas de este proyecto piden evitar — y qué rutas debería desbloquear es una decisión
  de producto (`INT-01`, API pública) que no está tomada.
- **`INT-01` · API pública versionada** — no construido. La API ya usa `/v1/...`, pero no hay
  contrato publicado ni política de versionado como entregable: es trabajo de documentación y de
  producto, no una historia de código de una sentada.
- **`INT-02` · Webhooks salientes** (AUREA notificando a un tercero, con firma/reintento/
  registro) — no construido. Lo que existe (`handleWebhook`) es la dirección contraria: AUREA
  _recibiendo_ webhooks de Mercado Pago/Twilio, ya cubierto en sus propios módulos.
- **`INT-04` · Importación de datos** — no construido.
- **`INT-07` · Sincronización de calendario** (_Could_) — no construido de verdad: el único
  camino es el módulo genérico sin uso real de arriba.

## Supuestos (regla 2 de `AGENTS.md`)

- No se construyó nada de `INT-01`/`02`/`03`/`04`/`07` esta vez: cada uno necesita una decisión
  de producto o de arquitectura que no está en los documentos fuente (qué contrato publicar, a
  quién se le emite un token y para qué, qué formato de importación). Inventarlas habría sido
  exactamente lo que la regla 2 prohíbe.
- El hallazgo del sistema paralelo sin uso se deja anotado, no resuelto: retirar código o
  fusionar dos diseños es una decisión de los responsables del proyecto (regla 9).

## Cómo verificar

1. `GET /v1/integrations` y `GET /v1/integrations/history` sin el permiso
   `integrations.connection.read` devuelven 403.
2. `apps/api/src/integrations.test.ts` sigue en verde con esa prueba nueva.
3. `node tools/check-authz.mjs` ya no deja esas dos lecturas afuera de `GETS_SENSIBLES`.

## Criterios de aceptación

- Las dos rutas de lectura de `integrations` exigen `integrations.connection.read`.
- `cobertura-requisitos.md` refleja que `INT-05`/`INT-06` ya están satisfechos en otros módulos.
- Lo que falta de `INT` queda escrito con la razón precisa de por qué no se construyó, no solo
  que falta.
