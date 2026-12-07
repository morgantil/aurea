# HU-096 · Cifrado de campo del contenido clínico (RT-14)

| Campo         | Valor                                                   |
| ------------- | ------------------------------------------------------- |
| **Módulo**    | HC / RET (hallazgo de seguridad, no un `XXX-NN` propio) |
| **Prioridad** | Must                                                    |
| **Estado**    | lista                                                   |

## Propósito

`records` controla bien quién puede acceder a una ficha (relación asistencial, motivo de
excepción, auditoría), pero el contenido mismo (`records.record.content` y
`records.record_version.content`) se guarda como `jsonb` plano: motivo de consulta, alergias,
diagnóstico, todo legible por cualquiera que pueda leer la base directamente (un dump, una
réplica, un acceso de infraestructura). La única función de cifrado de campo del repo
(`payments/src/application/credential-encryption.ts`, AES-256-GCM) es para credenciales de
pasarela, no para datos de salud, y no hay ninguna que se pueda reusar tal cual.

Esta historia cierra `RT-14`: generaliza ese mismo modelo de cifrado en `@aurea/kernel` (que no
conoce ningún módulo de negocio, así que es el lugar correcto para una primitiva que van a usar
`records` y `retention`) y lo aplica al contenido clínico, migrando también lo que ya existe.

## Decisiones (confirmadas con el usuario)

- **Clave simple, sin versión todavía**: una sola clave (`RECORDS_ENCRYPTION_KEY`), igual que el
  modelo de `payments` hoy. Si en el futuro hace falta rotarla, va a exigir re-cifrar todo de una
  vez — se acepta esa limitación ahora a cambio de no construir versionado sin un segundo caso de
  uso real. La función de descifrado no asume ningún formato con prefijo, así que agregar
  versionado después no rompe lo ya cifrado con este diseño.
- **Migración en dos pasos, con guarda de seguridad**: el contenido se trata como un bloque
  opaco (confirmado: ninguna consulta en todo el repo filtra por un campo _dentro_ de `content`),
  así que la columna puede pasar de `jsonb` a `text` sin romper ninguna lectura estructurada. Pero
  el entorno de desarrollo ya tiene datos de prueba reales en esas tablas (339 fichas, 349
  versiones a la fecha de esta historia) — no es un ejercicio teórico — así que la migración no
  puede simplemente cambiar el tipo de columna sin cifrar antes lo que ya existe.

## Gherkin

```gherkin
Escenario: el contenido se guarda cifrado, no en texto plano
  Dado que se crea una ficha con contenido clínico
  Cuando se consulta la columna `content` directamente en la base
  Entonces no contiene el JSON original ni ningún campo suyo en texto plano

Escenario: el cifrado es transparente para quien usa la API
  Dado una ficha creada, firmada y luego enmendada
  Cuando se la lee por la API (abrir, ver historial)
  Entonces el contenido se ve igual que antes de esta historia

Escenario: la versión firmada reutiliza el mismo cifrado, no cifra de nuevo
  Dado que se firma una ficha
  Cuando se compara el valor cifrado de `records.record.content` en ese momento
   con el de `records.record_version.content` recién creado
  Entonces son exactamente el mismo texto cifrado

Escenario: la exportación de datos del cliente devuelve contenido legible
  Dado un cliente con fichas firmadas
  Cuando se exporta todo lo que el negocio tiene de él (`retention.exportPatient`)
  Entonces el contenido de cada ficha aparece descifrado, no como texto cifrado

Escenario: la migración no pierde ni corrompe datos existentes
  Dado contenido ya existente en `jsonb` plano antes de esta historia
  Cuando se corre el script de backfill y después la migración que cambia el tipo de columna
  Entonces todo el contenido anterior sigue siendo legible por la aplicación, ya cifrado
  Y si la migración de cierre corriera sin haber hecho el backfill, falla con un mensaje claro
   en vez de borrar o corromper algo
```

## Qué se construye

- **`packages/kernel/src/field-encryption.ts`** (nuevo): generaliza
  `credential-encryption.ts` — mismo AES-256-GCM, mismo formato guardado
  (`iv(12) + authTag(16) + cifrado`, todo en base64) — pero recibe el nombre de la variable de
  entorno como parámetro (`encryptField(texto, "RECORDS_ENCRYPTION_KEY")`), para que cualquier
  módulo tenga su propia clave sin que `kernel` conozca ningún nombre de negocio. No se toca
  `payments/credential-encryption.ts`: queda una duplicación mínima y deliberada (ver Fuera de
  alcance), no vale la pena el riesgo de tocar un cifrado de pagos que ya funciona solo para
  ahorrarse 30 líneas.
- **`.env.example`**: nueva variable `RECORDS_ENCRYPTION_KEY`, mismo formato y comentario que
  `CREDENTIALS_ENCRYPTION_KEY`.
- **`packages/modules/records/src/application/record.ts`**: `startRecord`, `saveDraft` y
  `amendRecord` cifran el contenido antes de escribirlo. `signRecord` descifra el contenido ya
  guardado para validarlo contra la plantilla (`assertContentValid` necesita el objeto, no el
  texto cifrado) y copia el mismo texto cifrado — sin volver a cifrar — al insertar
  `records.record_version`. `openRecord` descifra antes de devolver la ficha al llamador.
  `recordHistory`, `accessTrail` y `assertSignedIntact` no tocan `content`, no cambian.
- **`packages/modules/retention/src/application/retention.ts`**: `exportPatient` descifra el
  `content` de cada fila de `records.record` antes de incluirla en el export — si no, el export
  (un derecho del titular) entregaría texto cifrado ilegible.
- **Migración de esquema, en dos pasos** (`packages/modules/records/migrations/`):
  - `0064-...sql`: agrega `content_cifrado text` (nullable, sin default) a `records.record` y
    `records.record_version`. No modifica ni borra nada existente — se puede aplicar en cualquier
    entorno sin riesgo.
  - **Backfill** (`tools/db/cifrar-fichas-clinicas.mjs`, script manual, no parte de
    `tools/db/migrate.mjs`): recorre ambas tablas, cifra `content` con `RECORDS_ENCRYPTION_KEY` y
    lo guarda en `content_cifrado` donde todavía esté en `NULL`. Idempotente: correrlo de nuevo no
    cambia las filas ya migradas.
  - `0065-...sql`: primero verifica con un `DO` que no quede ninguna fila con
    `content_cifrado IS NULL` — si queda alguna, lanza un error explicando que hace falta correr
    el backfill antes de reintentar, sin tocar nada más. Si no queda ninguna, borra la columna
    vieja `content` (`jsonb`), renombra `content_cifrado` a `content` y la deja `NOT NULL`.
- **Pruebas que se actualizan por el cambio de tipo de columna**: `apps/api/src/records.test.ts`
  tiene una prueba que hace `UPDATE records.record SET content = '...'::jsonb WHERE id = $1` para
  comprobar que el trigger `prevent_signed_edit` rechaza editar una ficha firmada — pasa a usar un
  valor `text` plano (el trigger compara igual, no le importa el contenido).

## Supuestos

- Rotación de clave (versionado del sobre cifrado) queda fuera de esta historia por decisión
  explícita: "arrancamos con la simple". Ver Decisiones arriba.
- Refactorizar `payments/credential-encryption.ts` para que reuse la primitiva nueva de `kernel`
  no es parte de esta historia — es una mejora de cohesión, no algo que esta historia necesite
  para cumplir su propósito.
- El backfill corre manualmente en cada entorno que lo necesite (no hay CD automático en este
  repo todavía). En un entorno sin filas existentes (como un test fresco), las dos migraciones se
  pueden aplicar una tras otra sin correr el script, porque la guarda de `0065` pasa vacía por
  definición.

## Cómo verificar

```bash
pnpm db:migrate
node tools/db/cifrar-fichas-clinicas.mjs
pnpm db:migrate
pnpm --filter api test -- --run records.test.ts
pnpm --filter module-retention test
pnpm --filter kernel test
pnpm verify
```

## Criterios de aceptación

- [ ] El contenido de `records.record` y `records.record_version` se guarda cifrado; una consulta
      SQL directa a la columna no devuelve el JSON original.
- [ ] La API se comporta exactamente igual que antes para quien la usa (crear, firmar, enmendar,
      abrir, ver historial).
- [ ] Al firmar, `record_version.content` es el mismo texto cifrado que `record.content` en ese
      momento, no un cifrado nuevo.
- [ ] `retention.exportPatient` devuelve el contenido de las fichas descifrado.
- [ ] El backfill es idempotente y la migración de cierre falla en vez de perder datos si se corre
      sin backfillear antes.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries` y las pruebas intermitentes ya
      anotadas, ninguna relacionada).

## Fuera de alcance

- Rotación/versionado de clave de cifrado.
- Refactor de `payments/credential-encryption.ts` para reusar la primitiva de `kernel`.
- `ORG-08`, `CLI-09` — ya postergados, sin relación con esta historia.
