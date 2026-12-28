# HU-154 · Límite de solicitudes en los endpoints de autenticación

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`docs/seguridad.md` §1 (fila 4, "atacante externo") y §2.1 ("política: longitud mínima, lista de
comprometidas"; "sesiones revocables") dan por sentado un "límite de intentos" contra credenciales
filtradas o phishing. Lo único que existe es el bloqueo de _cuenta_ después de cinco intentos
fallidos (`MAX_ATTEMPTS_BEFORE_LOCK` en `packages/modules/iam/src/application/iam.ts`, línea
~650). Eso no frena:

- probar contraseñas contra **muchas cuentas distintas** (ninguna llega a acumular los cinco
  intentos que la bloquean);
- golpear `/v1/auth/password-reset/request` o `/v1/auth/invite/redeem`, que ni siquiera tienen
  noción de "intentos fallidos" por cuenta;
- agotar recursos del servidor por volumen puro.

No hay nada, a nivel de red o de aplicación, que limite el volumen de solicitudes a estos
endpoints sin sesión por IP. Encontrado en la misma auditoría de seguridad que `HU-152`/`HU-153`;
no es paridad SIAP.

## Decisión de diseño

**Límite por IP y por ruta, no `@fastify/rate-limit`.** Mismo motivo que `HU-152`: sin acceso de
red para instalar el paquete en este entorno. Se agrega `apps/api/src/rate-limit.ts`, un hook de
Fastify con una ventana deslizante simple en memoria (`Map`), aplicado solo a las rutas
auth-sensibles sin sesión — **no** al resto de la API, para no afectar tráfico autenticado normal
que no se analizó acá: `/v1/auth/login`, `/v1/auth/password-reset/request`,
`/v1/auth/password-reset/redeem`, `/v1/auth/invite/redeem`, `/v1/auth/passkey/options`,
`/v1/auth/passkey/verify`.

**10 solicitudes por minuto, por IP y por ruta.** Está en el rango habitual para un endpoint de
login (5-10/min es un default común contra fuerza bruta sin bloquear a un usuario real que se
equivoca de contraseña un par de veces). Se eligió el extremo alto del rango (10, no 5) a
propósito: dejar margen para un usuario real tipeando mal varias veces seguidas, sin regalarle
tanto margen a un atacante como para que el límite no sirva de nada.

**`login` y `passkey/verify` solo cuentan un 401 real, no cualquier respuesta distinta de 200.**
Esto no fue la decisión original: la primera versión contaba _toda_ respuesta que no fuera éxito,
y rompió una parte grande de la batería de aceptación (`apps/api/src/iam.test.ts`,
`engagement.test.ts`) — esos archivos ejercitan a propósito "requiere segundo factor" (`412`,
`PRECONDITION_FAILED` — la contraseña era correcta, falta el código) y "cuenta ya bloqueada"
(`403`, ya cubierto por el bloqueo de cuenta) muchas veces en el mismo archivo, desde la misma IP
de loopback que usa `app.inject`. Contar esos dos casos como "intento fallido" para este límite es
incorrecto por diseño, no solo inconveniente para la prueba: ninguno de los dos es alguien
probando una credencial que no tiene. Solo `401` (contraseña o email equivocados, o código de
segundo factor incorrecto) es la señal real de alguien adivinando. Las demás rutas limitadas
(`password-reset/*`, `invite/redeem`, `passkey/options`) cuentan **todo**, acierte o no: no tienen
una noción de "fallo de credencial" tan clara — `password-reset/request` contesta siempre igual,
exista o no el correo (`IAM-09`, no-enumeración), así que el volumen en sí es lo que importa ahí.

**Por qué no contar éxitos como intento, en ningún caso.** Un login o una redención de invitación
exitosos no son el riesgo que este control ataca — son exactamente lo que el sistema quiere que
pase. Limitarlos igual rompería cualquier escenario legítimo con más de diez logins por minuto
desde la misma IP (una oficina detrás de un NAT, o esta misma batería de pruebas).

## Supuestos

- La ventana es en memoria, por proceso: con más de una instancia de la API corriendo detrás de un
  balanceador, cada instancia lleva su propio contador — el límite real termina siendo
  `10 × instancias` por ventana, no 10 globales. Documentado como deuda: un límite distribuido
  (ej. contra Redis) necesitaría un almacén compartido, fuera de alcance de esta historia.
- No se instaló `@fastify/rate-limit` por falta de acceso de red — mismo supuesto que `HU-152`.
- El límite es independiente del aislamiento multi-tenant: es anterior a resolver `x-tenant-id`
  (corre en `onRequest`, antes que el guardián de sesión), así que es deliberadamente por IP sola,
  no por IP + negocio.

## Gherkin

```gherkin
Escenario: después de diez intentos de login fallidos desde la misma IP, el siguiente corta con 429
  Dado diez solicitudes de login con credenciales inválidas desde la misma IP en el último minuto
  Cuando llega una solicitud más a /v1/auth/login
  Entonces la respuesta es 429, con Retry-After, sin llegar a validar ninguna credencial

Escenario: el límite es por ruta, no global
  Dado que /v1/auth/login ya alcanzó su límite para una IP
  Cuando esa misma IP pide /v1/auth/password-reset/request
  Entonces esa solicitud se procesa normalmente
```

## Qué se construyó

- **`apps/api/src/rate-limit.ts`**: hook `onRequest` (corta con `429` si la ventana ya superó el
  límite) + hook `onResponse` (decide si esta solicitud suma al contador, según la ruta y el
  resultado — ver Decisión de diseño) para las seis rutas auth-sensibles sin sesión.
- **`apps/api/src/server.ts`**: registra el hook, justo después de la observabilidad.
- **`apps/api/src/rate-limit.test.ts`**: hamartea `/v1/auth/login` con credenciales inválidas
  doce veces seguidas y verifica que las primeras diez nunca den `429` y las dos siguientes sí, con
  `Retry-After`; y que el límite de login no afecta a otra ruta limitada distinta.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/rate-limit.test.ts
node_modules/.bin/vitest run apps/api/src/iam.test.ts apps/api/src/engagement.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Después de diez solicitudes a `/v1/auth/login` contadas (fallos de credencial reales) desde
      la misma IP en un minuto, la siguiente corta con `429` y `Retry-After`, sin tocar la lógica
      de negocio.
- [x] El límite es independiente por ruta: agotarlo en `login` no afecta `password-reset/request`.
- [x] Un login o una redención exitosos no consumen el límite de `login`/`passkey/verify`.
- [x] La batería completa de aceptación (incluida `iam.test.ts`, que ejercita a propósito muchos
      intentos fallidos de login desde la misma IP de prueba) sigue en verde.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- `@fastify/rate-limit` como paquete real (ver Supuestos).
- Un límite compartido entre instancias de la API (Redis u otro almacén externo) — el límite en
  memoria asume una sola instancia o acepta el múltiplo, ver Supuestos.
- Rate limiting en el resto de la API (rutas autenticadas): no se analizó ese tráfico, y aplicar un
  límite sin esa medición sería una decisión sin datos (`AGENTS.md`: "medir antes de optimizar").
