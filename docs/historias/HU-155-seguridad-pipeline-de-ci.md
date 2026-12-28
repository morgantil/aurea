# HU-155 · Pipeline de CI real (GitHub Actions)

| Campo         | Valor                                           |
| ------------- | ----------------------------------------------- |
| **Módulo**    | PLT                                             |
| **Prioridad** | Must                                            |
| **Estado**    | terminada (con una advertencia — ver Supuestos) |

## Propósito

`docs/seguridad.md` §3 habla de "siete verificaciones que bloquean el merge" como si corrieran en
CI. No existía ningún `.github/workflows/`: todo corría manual, a criterio de quien hiciera el
merge. `HU-152`/`HU-153`/`HU-154` construyeron las verificaciones que faltaban; esta historia es
la que finalmente las hace correr solas, en cada push y cada pull request, en vez de depender de
que alguien se acuerde de correr `pnpm verify` a mano.

## Decisión de diseño

**Un solo job, Postgres como servicio, sin Docker Compose.** `pnpm infra:up` levanta Postgres,
MinIO y Mailpit, pero ningún test real necesita MinIO ni Mailpit (los adaptadores de archivos y
correo se simulan por defecto — ver `AGENTS.md`, "proveedores externos detrás de puertos"; se
confirmó buscando `S3_ENDPOINT`/`SMTP_HOST` en toda la batería de pruebas: ninguna los usa de
verdad). Levantar los tres contenedores sería correcto, pero sería proteger un camino que no se
ejercita — se usa el servicio nativo de Postgres de GitHub Actions (`jobs.verify.services.postgres`),
más simple y más rápido que levantar `docker compose` completo.

**`infra/postgres/init.sql` corre a mano, no como volumen del servicio.** El Postgres de
desarrollo (`infra/docker-compose.yml`) monta ese archivo como script de inicialización
(`docker-entrypoint-initdb.d`); un servicio de GitHub Actions no soporta eso directamente. Se
corre como un paso explícito con `psql` apenas el servicio contesta sano — es idempotente
(`CREATE EXTENSION IF NOT EXISTS`, `IF NOT EXISTS` para los roles), así que no importa si alguna
vez se corre dos veces.

**Versión de Node y de pnpm, fijadas, no elegidas a mano.** `node-version-file: .node-version`
(ya fijaba `22.12.0`) y `corepack enable` (lee `packageManager` de `package.json`, hoy
`pnpm@12.21.0`) — la misma versión que usa cualquiera que clone el repo, no una elegida aparte
para CI que pueda divergir con el tiempo.

**Corre en cada push a `main` y en cada pull request, no en un cron ni manual.** Es lo mínimo para
que "sin estos siete en verde, no hay merge" (`docs/seguridad.md` §3) deje de ser aspiracional.

## Supuestos

- **El pipeline está agregado y es mecánicamente plausible, pero no está confirmado por una
  corrida real en GitHub Actions.** Se probó cada paso por separado, en este orden, contra un
  Postgres 17-alpine real corriendo en este entorno (no el servicio nativo de GitHub Actions, que
  no se puede invocar fuera de un workflow real): `psql -f infra/postgres/init.sql` (idempotente,
  confirmado corriendo dos veces), `pnpm db:migrate` (contestó "base al día", el mismo texto que
  documenta `docs/runbook.md`) y cada verificación de `pnpm verify` por separado. Lo que **no** se
  pudo probar es el YAML mismo ejecutándose de punta a punta dentro de GitHub Actions (sintaxis del
  servicio, `health-cmd`, orden real de arranque). **Quien lea esto: revisar la primera corrida
  real antes de confiar en que este pipeline protege algo.**
- **Hallazgo colateral, fuera de alcance de esta ronda: `pnpm lint` ya fallaba antes de esta
  historia, sin relación con seguridad.** Al validar `pnpm verify` completo se encontró que
  `biome check .` reporta **29 errores preexistentes** (principalmente formato de tablas Markdown
  en historias viejas — `HU-002`, `HU-026`, `HU-027`, `HU-029`, entre otras) que ya estaban en
  `main` antes de esta ronda de seguridad, confirmado corriendo `pnpm lint` sobre el commit base
  sin ninguno de los cuatro cambios de esta ronda. No es parte de la deuda conocida de `comms`
  (ese es un `check:boundaries`/`test` que falla distinto, documentado desde antes). **Esto
  significa que la primera corrida real de este pipeline en GitHub Actions casi con certeza sale
  roja en el paso de lint**, por una razón que no tiene nada que ver con las cuatro historias de
  esta ronda (`HU-152` a `HU-155`). No se corrigió acá: son ~29 archivos de documentación
  ajenos a esta historia, y corregirlos de paso rompería "un cambio, una rama, una historia"
  (`AGENTS.md`). Queda anotado en `pendientes.md` como la próxima tarea, con prioridad alta porque
  deja el pipeline nuevo inútil hasta que se resuelva.
- Se asume que el runner de GitHub Actions (`ubuntu-latest`) tiene `psql` disponible — es así en
  las imágenes estándar de Ubuntu de GitHub Actions, pero no se confirmó en una corrida real (ver
  el primer supuesto).

## Gherkin

```gherkin
Escenario: un push a main dispara la verificación completa
  Dado un commit nuevo en main
  Cuando GitHub Actions ejecuta el workflow `verify`
  Entonces levanta Postgres, migra el esquema y corre `pnpm verify`

Escenario: un pull request no se puede mergear si la verificación falla
  Dado un pull request cuyo `pnpm verify` termina con código distinto de cero
  Cuando se revisa el estado de los checks del pull request
  Entonces el check `verify` aparece en rojo
```

## Qué se construyó

- **`.github/workflows/verify.yml`**: un job (`verify`) con un servicio Postgres 17-alpine,
  que clona, instala Node (versión de `.node-version`) y pnpm (vía `corepack`, versión de
  `package.json`), instala dependencias (`--frozen-lockfile`), inicializa extensiones/roles
  (`infra/postgres/init.sql`), migra el esquema (`pnpm db:migrate`) y corre `pnpm verify`. Dispara
  en cada push a `main` y en cada pull request.
- **`docs/seguridad.md`** §3: la fila `test:isolation` y la nota general pasan de aspiracional a
  real, con la salvedad de la primera corrida sin confirmar (ver Supuestos).

## Cómo verificar

**Localmente (lo que sí se pudo probar en este entorno — ver Supuestos):**

```bash
# con un Postgres 17 corriendo en 127.0.0.1:5432, usuario aurea_migrator/dev_migrator_cambiar
psql -h 127.0.0.1 -U aurea_migrator -d aurea -f infra/postgres/init.sql
pnpm db:migrate     # debería contestar "base al día"
pnpm verify
```

**En GitHub Actions (pendiente de confirmar, ver Supuestos):** revisar la pestaña "Actions" del
repositorio después del primer push que incluya esta historia, y leer el resultado completo del
job `verify`, no solo el estado general.

## Criterios de aceptación

- [x] `.github/workflows/verify.yml` existe, con un servicio Postgres y los pasos documentados
      arriba.
- [x] Dispara en push a `main` y en pull request.
- [x] Cada paso se probó por separado contra un Postgres real equivalente (ver Supuestos) —
      **no** se confirmó la corrida completa dentro de GitHub Actions.
- [x] El hallazgo colateral (`pnpm lint` con 29 errores preexistentes, ajenos a esta ronda) está
      documentado en esta historia y en `pendientes.md`, no oculto.

## Fuera de alcance

- Corregir los 29 errores preexistentes de `pnpm lint` sobre historias viejas — tarea propia,
  documentada en `pendientes.md` con prioridad alta por dejar este pipeline en rojo hasta que se
  resuelva.
- Cachear `node_modules`/el store de pnpm entre corridas — optimización de velocidad, no de
  corrección; se puede agregar después sin cambiar el contrato de este workflow.
- Un segundo job que corra en otro sistema operativo o versión de Node distinta de la fijada —
  no hay ninguna razón hoy para sospechar que el comportamiento difiere entre plataformas.
