# HU-138 · Integridad encadenada de la bitácora (AUD-06)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | AUD       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`AUD-06` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:380-382`): "Verificación periódica de
que la bitácora no fue alterada (encadenamiento de huellas)." → Aceptación: "un comando informa
si hay filas alteradas o faltantes."

No requiere relevamiento de SIAP: es un requisito de integridad técnica de AUREA mismo, no una
pantalla o flujo que SIAP tenga o no tenga.

## Decisión de diseño

Cada fila de `audit.log` lleva ahora su propia huella (`hash`) y la huella de la fila anterior
del mismo negocio (`prev_hash`) — un encadenamiento clásico tipo blockchain simplificado, sin
necesidad de nada más pesado: alterar el contenido de una fila, o borrarla, rompe la huella que
la fila siguiente esperaba, y eso es justamente lo que se verifica.

**Huella**: se reutiliza `fingerprint`/`stableStringify` de `@aurea/kernel` (ya existente para
idempotencia, `HU-0XX`) en vez de escribir una nueva función de hash — mismo criterio de
serialización estable ya probado.

**Encadenado en `record()`**: antes de insertar, se hace `SELECT hash FROM audit.log ORDER BY id
DESC LIMIT 1 FOR UPDATE` para tomar la huella anterior. El `FOR UPDATE` bloquea esa última fila
hasta que termine toda la transacción del hecho que originó el registro (no solo el INSERT): es
una decisión deliberada — sin ese bloqueo, dos inserciones concurrentes del mismo negocio podrían
encadenarse sobre la misma huella previa y bifurcar la cadena en vez de armar una sola. El costo
es aceptable porque escribir la bitácora es una inserción liviana, pero es una serialización real
de todas las transacciones que auditan algo del mismo negocio — documentado acá en vez de
medido, por ser la propiedad misma que pide `AUD-06` (regla "medir antes de optimizar": acá no
hay nada que optimizar, es el requisito).

**`id` generado por la aplicación, no por la base**: antes `audit.log.id` usaba
`gen_random_uuid()` (v4, no ordenable) como default. Ahora `record()` genera el `id` con
`uuidv7()` (como el resto del proyecto) y lo inserta explícito, porque el orden de la cadena
necesita ser el orden real de inserción, y un v4 no lo garantiza. `created_at` también pasa a
generarse en la aplicación (antes `now()` de la base) para poder incluirlo en el cálculo de la
huella antes de insertar la fila.

**Filas anteriores a esta migración**: quedan con `hash`/`prev_hash` en `NULL`. No se les inventa
una huella retroactiva (no hay forma de saber si fueron alteradas antes de que existiera este
mecanismo). `verifyChain` las trata como el cierre de una cadena vieja: la fila siguiente que sí
tiene huella arranca una cadena nueva, sin exigirle una huella previa que nunca existió.

**El "comando" del criterio de aceptación**: se construyó en dos formas, no una, porque sirven
para audiencias distintas:

- `GET /v1/audit/integrity` (permiso `audit.read`): un negocio puede verificar su propia
  bitácora, igual que cualquier otra lectura de auditoría.
- `node tools/audit/verify-integrity.mjs` (`pnpm audit:verify-integrity`): recorre **todos** los
  negocios de una conexión directa a la base (rol `aurea_migrator`), pensado para correr
  periódicamente (cron) — es el que de verdad cumple la palabra "periódica" del requisito. No
  puede importar `@aurea/kernel` ni `@aurea/module-audit` (los scripts de `tools/` no resuelven
  paquetes del workspace que no declaran como dependencia — mismo motivo documentado en
  `tools/db/cifrar-fichas-clinicas.mjs`), así que repite el algoritmo de huella y de verificación
  de cadena; un comentario en el archivo señala exactamente qué otros dos archivos tienen que
  cambiar junto con él si el algoritmo cambia.

**Permiso de `UPDATE` en `audit.log`**: `SELECT ... FOR UPDATE` exige el privilegio `UPDATE` en
Postgres aunque no modifique ninguna fila (es el mecanismo de bloqueo, no de escritura). Se
agregó el `GRANT` correspondiente; el disparador `audit_log_immutable` (`BEFORE UPDATE OR
DELETE`) sigue rechazando cualquier `UPDATE`/`DELETE` real, probado explícitamente en una prueba
nueva que se salta la aplicación por completo (conecta como superusuario y apaga el disparador
con `SET session_replication_role = replica`, que es literalmente lo único que puede alterar una
fila) para demostrar que la verificación detecta justo eso.

## Supuestos

- No se migran ni se les calcula huella a las filas ya existentes: no hay forma honesta de
  certificar que no fueron alteradas antes de que existiera este mecanismo.
- La cadena es por negocio (`tenant_id`), no global: dos negocios nunca comparten huella previa,
  consistente con que ya tienen RLS separado en todo lo demás.

## Gherkin

```gherkin
Escenario: una cadena sin alterar no tiene rupturas
  Dado varios eventos de auditoría registrados en orden
  Cuando se verifica la integridad de la bitácora
  Entonces no se reporta ninguna ruptura

Escenario: se detecta una alteración hecha directamente en la base
  Dado un evento de auditoría ya registrado
  Cuando alguien con acceso directo a la base cambia su contenido, saltando la aplicación
  Y se verifica la integridad de la bitácora
  Entonces se reporta esa fila como alterada
```

## Qué se construyó

- **`packages/modules/audit/migrations/0007-integridad-encadenada.sql`**: agrega `prev_hash` y
  `hash` a `audit.log`, y el `GRANT UPDATE` necesario para el bloqueo de fila.
- **`packages/modules/audit/src/domain/integrity.ts`**: `computeLogHash`, `verifyChain` (puras,
  sin base de datos).
- **`packages/modules/audit/src/application/audit.ts`**: `record()` encadena cada fila nueva;
  `verifyLogIntegrity(context)` recorre la cadena de un negocio y reporta rupturas.
- **Ruta nueva**: `GET /v1/audit/integrity` (permiso `audit.read`).
- **`tools/audit/verify-integrity.mjs`** (`pnpm audit:verify-integrity`): recorre todos los
  negocios desde una conexión directa, pensado para cron.

## Cómo verificar

```bash
pnpm --filter @aurea/module-audit test -- run
node_modules/.bin/vitest run apps/api/src/audit.test.ts
pnpm audit:verify-integrity
pnpm verify
```

## Criterios de aceptación

- [x] Un comando (`GET /v1/audit/integrity` o `pnpm audit:verify-integrity`) informa si hay
      filas alteradas o faltantes.
- [x] Una fila alterada directamente en la base (saltando la aplicación) se detecta.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Alertar automáticamente si la verificación periódica encuentra una ruptura (el script hoy sale
  con código de error, listo para que un cron/orquestador externo dispare la alerta — la alerta
  en sí no es parte de este requisito).
