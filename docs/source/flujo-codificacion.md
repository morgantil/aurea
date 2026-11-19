# Flujo de codificación paso a paso con Codex o Claude Code

**Proyecto:** plataforma SaaS modular, multi-negocio y multi-sucursal (nombre de trabajo AUREA), primer pack de rubro: estética.
**Base documental:** *Análisis funcional v1.0* (22 módulos, 243 requisitos) y *Manual de arquitectura v1.0* (secciones 1 a 13).
**Objetivo de este documento:** que puedas ejecutar la construcción completa, un paso por vez, con un agente de código (Codex CLI o Claude Code), y terminar con el sistema **corriendo en tu máquina**: bases de datos, servicios de apoyo, aplicación web instalable (PWA) y un instalador local ejecutable.

---

## Índice

0. [Cómo usar este documento](#0-cómo-usar-este-documento)
1. [Requisitos de la máquina](#1-requisitos-de-la-máquina)
2. [Preparación del repositorio y de los documentos](#2-preparación-del-repositorio-y-de-los-documentos)
3. [Protocolo de trabajo con el agente](#3-protocolo-de-trabajo-con-el-agente)
4. [Mapa de pasos](#4-mapa-de-pasos)
5. [Fase 0 · Fundación](#5-fase-0--fundación)
6. [Fase 1 · Operación](#6-fase-1--operación)
7. [Fase 2 · Dinero](#7-fase-2--dinero)
8. [Fase 3 · Cobros y cumplimiento](#8-fase-3--cobros-y-cumplimiento)
9. [Fase 4 · Inteligencia y retención](#9-fase-4--inteligencia-y-retención)
10. [Fase 5 · Expansión](#10-fase-5--expansión)
11. [Pasos opcionales: lanzador de escritorio y nube](#11-pasos-opcionales)
12. [Prompts de apoyo](#12-prompts-de-apoyo)
13. [Checklist final: proyecto completo corriendo en local](#13-checklist-final)
14. [Solución de problemas frecuentes](#14-solución-de-problemas-frecuentes)

---

## 0. Cómo usar este documento

1. **Prepará la máquina y el repositorio** (secciones 1 y 2). Se hace una sola vez.
2. **Copiá el contenido de `AGENTS.md`** (sección 3.4) en la raíz del repositorio. Es la memoria permanente del agente.
3. **Recorré los pasos en orden** (sección 4). Para cada paso: abrí el agente en la raíz del repo, pegá el bloque **Prompt**, revisá el plan si el paso está marcado con ⚠, dejá que implemente, corré la **Verificación** y hacé el **commit**.
4. **No saltees pasos ni los reordenes.** Cada uno asume que los anteriores están en verde (`pnpm verify`).
5. **Al final de cada fase hay un hito** que deja el sistema ejecutable de punta a punta en tu máquina. Si el hito no funciona, no pases a la fase siguiente.

### Qué significa "instalable y ejecutable" en este proyecto

El producto es una aplicación web multi-negocio. "Instalable y ejecutable" se resuelve en tres capas, todas cubiertas en el flujo:

| Capa | Qué es | Dónde se construye |
|---|---|---|
| **Entorno de desarrollo** | `pnpm dev` con base de datos y servicios en contenedores | Paso 0.1 y siguientes |
| **Instalación local de usuario** | Un script (`install.sh` / `install.ps1`) que levanta todo con imágenes construidas, migra, carga datos de demostración y abre el navegador | Paso 0.13 (se actualiza en cada hito) |
| **Aplicación instalable** | PWA instalable desde el navegador (escritorio y celular) y, opcionalmente, un lanzador de escritorio | Pasos 0.10, 0.13 y 11.1 |

### Convenciones de este documento

- **⚠ Revisión humana obligatoria:** el paso toca seguridad, dinero, aislamiento o datos clínicos. Pedile al agente el plan, revisalo y recién ahí autorizá la implementación. Revisá a mano migraciones, permisos y pruebas.
- **Resultado visible local:** qué deberías poder ver o ejecutar al terminar el paso.
- **Servicios externos reales** (Mercado Pago, ARCA, WhatsApp, proveedor de IA): en local se usan **adaptadores simulados** que cumplen el mismo puerto. Las integraciones reales se prueban con cuentas de prueba cuando las tengas; el código ya queda listo.

---

## 1. Requisitos de la máquina

| Herramienta | Para qué | Cómo verificar |
|---|---|---|
| **Git** | Control de versiones | `git --version` |
| **Node.js LTS vigente** | Todo el código TypeScript | `node --version` |
| **pnpm** (vía Corepack) | Gestor de paquetes | `corepack enable && pnpm --version` |
| **Docker Desktop** (o Docker Engine + Compose v2) | PostgreSQL, almacenamiento, correo de prueba | `docker compose version` |
| **Un agente de código** | Codex CLI **o** Claude Code | `codex --version` o `claude --version` |
| **poppler-utils** (opcional) | Convertir los PDF a texto: `pdftotext` | `pdftotext -v` |
| **make** (opcional, Linux/macOS) | Atajos | `make --version` |

**Recursos recomendados:** 16 GB de RAM, 20 GB de disco libre, procesador de 4 núcleos o más. Con 8 GB se puede trabajar apagando servicios opcionales (ClamAV, Grafana).

**Puertos que se usan en local** (liberalos antes de empezar):

| Servicio | Puerto |
|---|---|
| Web (Next.js) | 3000 |
| API (Fastify) | 4000 |
| PostgreSQL | 5432 |
| PgBouncer (opcional) | 6432 |
| MinIO (almacenamiento S3 local) API / consola | 9000 / 9001 |
| Mailpit (correo de prueba) SMTP / interfaz | 1025 / 8025 |

**Subdominios locales:** los navegadores modernos resuelven `*.localhost` a tu máquina sin configuración. Se usan así:

- `admin.localhost:3000` → consola de operadores de plataforma
- `demo.localhost:3000` → negocio de demostración
- `<otro>.localhost:3000` → cualquier negocio nuevo

Si tu navegador no resuelve `*.localhost`, agregá las entradas a tu archivo `hosts` o usá el encabezado `X-Tenant` en modo desarrollo (lo implementa el paso 0.10).

---

## 2. Preparación del repositorio y de los documentos

Ejecutá esto **a mano**, una sola vez:

```bash
mkdir aurea && cd aurea
git init -b main
mkdir -p docs/source docs/adr docs/specs docs/runbooks

# Copiá los dos documentos aprobados y convertilos a texto para que el agente los lea mejor
cp /ruta/a/AUREA-Analisis-Funcional-v1.pdf docs/source/
cp /ruta/a/AUREA-Manual-Arquitectura-v1.pdf docs/source/
cp /ruta/a/AUREA-Flujo-Codificacion-Codex-Claude.md docs/source/flujo-codificacion.md   # este documento
pdftotext -layout docs/source/AUREA-Analisis-Funcional-v1.pdf docs/source/analisis-funcional.txt
pdftotext -layout docs/source/AUREA-Manual-Arquitectura-v1.pdf docs/source/manual-arquitectura.txt

# Opcional: la presentación y el relevamiento del sistema de referencia
cp /ruta/a/AUREA-Propuesta-v3.pptx docs/source/
cp /ruta/a/FUNCIONALIDADES-SIAP.md docs/source/

git add . && git commit -m "docs: documentos fuente del proyecto"
```

Si no tenés `pdftotext`, dejá solo los PDF: tanto Codex como Claude Code pueden leerlos, aunque el texto plano es más confiable para citar requisitos.

---

## 3. Protocolo de trabajo con el agente

### 3.1 Cómo abrir el agente

| Herramienta | Archivo de contexto que lee | Arranque |
|---|---|---|
| **Codex CLI** | `AGENTS.md` en la raíz | `codex` dentro de la carpeta del repo |
| **Claude Code** | `CLAUDE.md` en la raíz | `claude` dentro de la carpeta del repo |

Para que ambas herramientas compartan el mismo contexto, `CLAUDE.md` importa a `AGENTS.md` (ver 3.4). Así mantenés **un solo archivo de reglas**.

**Recomendaciones de uso (válidas para ambas):**

- Usá el modelo más capaz disponible en los pasos marcados con ⚠ y en las decisiones de arquitectura. En pasos mecánicos alcanza con uno más económico.
- Pedí el **plan antes del código** en los pasos ⚠. En Claude Code podés usar el modo de planificación; en Codex, pedí explícitamente "mostrá primero el plan y esperá mi OK".
- Mantené **una sesión por paso**. Si la conversación se alarga o el agente se desvía, cerrala y abrí otra con el *Prompt de reanudación* (sección 12).
- Revisá siempre los cambios con `git diff` antes de aceptar el commit.
- Concedé permisos de ejecución de comandos con criterio: permití `pnpm`, `docker compose` y `git`; evitá aprobar comandos destructivos sin leerlos.

### 3.2 Reglas de oro

1. **Contrato primero:** esquemas Zod y casos de aceptación antes que la implementación.
2. **Un paso, un módulo, una rama.** Lo que surja fuera de alcance se anota en `docs/pendientes.md`.
3. **Nada de atajos en aislamiento, dinero y auditoría.** Si un paso parece pedirlos, el prompt está mal: detenete y consultá.
4. **Verde antes de avanzar:** `pnpm verify` debe pasar completo.
5. **Las migraciones las revisa una persona.** Nunca se editan migraciones ya aplicadas.
6. **Cada decisión nueva deja una nota** en `docs/adr/`.
7. **Si el agente inventa requisitos, rechazá el cambio.** Los requisitos están en el Análisis funcional.

### 3.3 Protocolo de entrega (PE)

Todos los prompts de este documento terminan con "Seguí el Protocolo de entrega (PE)". Significa:

1. Leer `AGENTS.md` y las secciones indicadas de los documentos.
2. Si el paso es ⚠: presentar el **plan de archivos, tablas y pruebas** y **esperar aprobación**.
3. Escribir **primero las pruebas** (aceptación, propiedades, aislamiento) y verlas fallar.
4. Implementar en cambios pequeños, corriendo la verificación local tras cada bloque.
5. Ejecutar `pnpm verify` hasta que pase completo.
6. Actualizar documentación viva: catálogo de eventos (`docs/eventos.md`), permisos (`docs/permisos.md`), notas de decisión.
7. Hacer commits convencionales en la rama del paso.
8. Entregar un **informe final** con: qué se hizo, qué se probó, decisiones tomadas, pendientes, riesgos y **cómo probarlo localmente** (comandos y URL).

### 3.4 Contenido de `AGENTS.md` y `CLAUDE.md`

Estos dos archivos se crean en el paso 0.1, pero conviene tenerlos listos. Pedile al agente que cree `AGENTS.md` con este texto exacto (o pegalo vos):

````markdown
# AGENTS.md — Reglas permanentes del proyecto

## Qué es este proyecto
Plataforma SaaS modular, multi-negocio y multi-sucursal. Núcleo agnóstico de rubro + packs de rubro
(primero: Estética). Fuente de verdad: docs/source/analisis-funcional.txt (requisitos con IDs como AGE-12)
y docs/source/manual-arquitectura.txt (arquitectura, datos, seguridad, pasos).

## Stack fijo (no cambiar sin una nota en docs/adr)
- TypeScript estricto en todo. Node LTS. pnpm + Turborepo. Biome. Vitest. Playwright. fast-check.
- API: Fastify + Zod + OpenAPI 3.1 generado. Web: Next.js (solo UI; cero lógica de negocio).
- Base: PostgreSQL con RLS forzada. ORM: Drizzle. Migraciones: SQL revisado a mano.
- Asincronía: outbox transaccional + pg-boss. Tiempo real: SSE + LISTEN/NOTIFY.
- Archivos: API S3 (MinIO en local). Correo en local: Mailpit.

## Arquitectura (obligatoria)
- Monolito modular: apps/web, apps/api, apps/worker; módulos en packages/modules/<modulo>.
- Capas por módulo: domain, application, infrastructure, interface. index.ts = única superficie pública.
- Un módulo NO importa a otro salvo por su index.ts. dependency-cruiser lo verifica en CI.
- domain y application no importan frameworks, ORM ni HTTP.

## Reglas innegociables
1. Toda tabla de negocio: tenant_id uuid NOT NULL, clave primaria y foráneas compuestas con tenant_id,
   RLS habilitada y FORZADA, política estándar. Usar el generador defineTenantTable.
2. Todo acceso a datos pasa por withTenantTx y repositorios con alcance. Prohibido usar el pool directo.
3. Dinero: enteros (bigint) + moneda, tipo Money. Prohibido float. Prorrateo: función única del kernel.
4. Libro mayor, bitácora, movimientos de consumo y de stock: SOLO INSERT. Se corrige con reversas.
5. Todo comando: valida con Zod, declara permiso, emite eventos por outbox y deja auditoría.
   Toda escritura es idempotente (Idempotency-Key). Toda lectura sensible deja registro de acceso.
6. Cero texto de rubro en el núcleo: usar el diccionario de terminología y claves de traducción.
7. IDs UUIDv7. Fechas en UTC (timestamptz). Zona horaria por sucursal. Reloj inyectable (Clock).
8. Errores en problem+json con código estable. Paginación por cursor.
9. No agregar dependencias sin nota de decisión. Versiones fijadas (sin ^ ni ~).
10. No modificar migraciones ya aplicadas. Crear una nueva.
11. Servicios externos (pagos, fiscal, mensajería, IA) detrás de puertos. En local: adaptadores simulados.
12. No ampliar el alcance del paso. Lo que surja se anota en docs/pendientes.md.

## Comandos
- pnpm infra:up / infra:down / infra:reset   — servicios locales (Docker Compose)
- pnpm dev                                   — web + api + worker
- pnpm db:migrate / db:seed / db:reset       — base de datos
- pnpm verify                                — formato, tipos, bordes, pruebas, aislamiento, contrato
- pnpm test / test:isolation / e2e           — suites

## Definición de terminado
Criterios de aceptación automatizados y en verde; pruebas de aislamiento y permisos por endpoint nuevo;
auditoría y eventos documentados; OpenAPI y cliente regenerados; migraciones revisadas;
textos con claves de traducción; documentación y notas de decisión actualizadas.

## Cómo trabajar
Seguir el Protocolo de entrega: plan (si el paso es de revisión humana) → pruebas primero →
implementación incremental → pnpm verify → documentación → commits → informe con cómo probarlo en local.
````

Y `CLAUDE.md` con una sola línea:

```markdown
@AGENTS.md
```

### 3.5 Ritmo de trabajo por paso

```bash
git checkout -b step/0.4-db-tenancy     # una rama por paso
# ... el agente trabaja ...
pnpm verify                              # debe pasar completo
git add -A && git commit -m "feat(db): multi-tenencia con RLS forzada"   # si el agente no lo hizo
git checkout main && git merge --no-ff step/0.4-db-tenancy
git tag h0 # solo al terminar un hito de fase
```

---

## 4. Mapa de pasos

Cada fila es un paso con su prompt. **Rev.** indica revisión humana obligatoria (⚠). **Hito** = lo que queda ejecutable en tu máquina.

| Paso | Nombre | Rev. | Depende de | Resultado visible local |
|---|---|---|---|---|
| **0.0** | Preparación de la máquina y documentos | — | — | Repo con docs y herramientas verificadas |
| **0.1** | Monorepo, herramientas, CI y servicios locales | — | 0.0 | `pnpm infra:up` y `pnpm verify` en verde |
| **0.2** | Pruebas de concepto (agenda, RLS+pooler, formularios, SSE) | ⚠ | 0.1 | Cuatro notas de decisión con mediciones |
| **0.3** | Kernel técnico | — | 0.1 | Paquete `kernel` probado |
| **0.4** | Base de datos y multi-tenencia | ⚠ | 0.3 | Aislamiento por RLS demostrado con pruebas |
| **0.5** | Plataforma (negocios, planes, módulos, flags) | — | 0.4 | Alta de negocio por API |
| **0.6** | Organización (entidades legales, sucursales, config) | — | 0.5 | Sucursales y configuración en cascada |
| **0.7** | Identidad y acceso | ⚠ | 0.6 | Ingreso con segundo factor y permisos por sucursal |
| **0.8** | Auditoría | ⚠ | 0.7 | Historial por entidad y bitácora inmutable |
| **0.9** | Soporte, impersonación y cuotas | ⚠ | 0.8 | Sesión de soporte auditada |
| **0.10** | Interfaz base y PWA | — | 0.9 | Aplicación web con login, selector de sucursal |
| **0.11** | Observabilidad local y operación | — | 0.10 | Health checks, trazas y logs con contexto |
| **0.12** | Pack Estética v0, onboarding y datos de demo | — | 0.11 | Negocio "demo" operable en 15 minutos |
| **0.13** | Distribución local: instalador y PWA | — | 0.12 | **Hito H0:** `install.sh` levanta todo |
| **1.1** | Clientes | ⚠ | H0 | ABM, búsqueda, duplicados, importación |
| **1.2** | Catálogo y precios versionados | — | 1.1 | Servicios con precios y vigencia |
| **1.3** | Profesionales, recursos y disponibilidad | — | 1.2 | Calendarios por recurso |
| **1.4** | Turnos con exclusión de superposición | ⚠ | 1.3 | Reserva atómica de varios recursos |
| **1.5** | Agenda en pantalla | — | 1.4 | Agenda por recurso, arrastrar y soltar |
| **1.6** | Sala de espera y pantalla de llamado | — | 1.5 | Pantalla pública en tiempo real |
| **1.7** | Registros y fichas | ⚠ | 1.1 | Constructor de formularios y ficha |
| **1.8** | Archivos y fotos | ⚠ | 1.7 | Subida con escaneo y galería |
| **1.9** | Comunicación base y recordatorios | — | 1.4 | Mensajes visibles en Mailpit y simulador |
| **1.10** | Importación y exportación | — | 1.1 | Importar 24.000 clientes de prueba |
| **1.11** | Endurecimiento y datos de demo masivos | — | 1.1–1.10 | **Hito H1:** una sucursal operable |
| **2.1** | Libro mayor | ⚠ | H1 | Asientos inmutables y control de invariantes |
| **2.2** | Ventas y presupuestos | ⚠ | 2.1 | Presupuesto → venta con prorrateo |
| **2.3** | Planes y consumo | ⚠ | 2.2 | Sesiones y saldos |
| **2.4** | Cobros y caja | ⚠ | 2.2 | Cobros, arqueo y cierre de caja |
| **2.5** | Multimoneda, notas de crédito y devoluciones | ⚠ | 2.4 | Cotización versionada y reversas |
| **2.6** | Series de turnos, aprobaciones y carteras | — | 2.3 | Plan completo agendado de una vez |
| **2.7** | Reportes base | — | 2.4 | Reportes de caja y agenda |
| **2.8** | Cierre de fase: carga e invariantes | — | 2.1–2.7 | **Hito H2:** caja cerrada sin planillas |
| **3.1** | Pasarela de pagos (adaptador + simulador) | ⚠ | H2 | Cobro con link simulado |
| **3.2** | Facturación fiscal (adaptador + simulador) | ⚠ | 3.1 | Comprobante simulado con reintentos |
| **3.3** | Seña y políticas de cancelación | — | 3.1 | Reserva con seña |
| **3.4** | Portal del cliente y reserva online | ⚠ | 3.3 | PWA del cliente |
| **3.5** | Consentimientos y firma | ⚠ | 1.7 | Firma con evidencia |
| **3.6** | Auditoría completa, privacidad y cierres | ⚠ | 3.5 | Ruptura de vidrio y retención |
| **3.7** | Suscripciones del SaaS y cierre de cuenta | ⚠ | 3.6 | **Hito H3:** ciclo de vida del negocio |
| **4.1** | Rentabilidad y tableros | — | H3 | Tableros por rol |
| **4.2** | Segmentos y CRM | — | 4.1 | Segmentos y pipeline |
| **4.3** | Automatizaciones, campañas y bandeja | — | 4.2 | Bandeja unificada simulada |
| **4.4** | Comisiones y liquidaciones | ⚠ | 4.1 | Liquidación por período |
| **4.5** | Promociones, lista de espera y calendarios | — | 4.3 | Lista de espera con oferta |
| **4.6** | Copiloto de IA | ⚠ | 4.1 | Consultas en lenguaje natural |
| **4.7** | Portal ampliado y acceso | — | 3.4 | Kiosco y SSO local |
| **4.8** | Pack de un segundo rubro | — | 4.1–4.7 | **Hito H4:** segundo rubro sin tocar el núcleo |
| **5.1** | Inventario | — | H4 | Stock por sucursal |
| **5.2** | Fidelización, membresías y cobro recurrente | ⚠ | 5.1 | Membresías |
| **5.3** | API pública, webhooks y adaptadores | ⚠ | 5.2 | Documentación OpenAPI y webhooks |
| **5.4** | App móvil y tolerancia a cortes | — | 5.3 | App y modo sin conexión |
| **5.5** | Turnos grupales y personal ampliado | — | 5.4 | Clases con cupo |
| **5.6** | Constructor de reportes y seguridad avanzada | — | 5.5 | **Hito H5:** producto completo |

**Plantilla de cierre de hito (HITO):** al final de cada fase se ejecuta el prompt de la sección 12.5 para actualizar el instalador, el seed de demostración y la verificación de punta a punta.

---

## 5. Fase 0 · Fundación

> **Meta:** crear un negocio con sucursales, usuarios, roles y auditoría, sobre una base que garantiza aislamiento, y poder ejecutarlo todo localmente con un comando.

---

### Paso 0.0 — Preparación de la máquina y documentos

**Qué hacer (manual):** completar las secciones 1 y 2. Verificar herramientas:

```bash
git --version && node --version && corepack enable && pnpm --version
docker compose version
docker run --rm hello-world
```

**Verificación:** los comandos responden sin errores y `docs/source/` contiene los documentos.

---

### Paso 0.1 — Monorepo, herramientas, CI y servicios locales

**Resultado visible local:** `pnpm infra:up` levanta PostgreSQL, MinIO y Mailpit; `pnpm verify` pasa en verde sobre un repositorio casi vacío.
**Depende de:** 0.0.

**Prompt**

```text
CONTEXTO
Estás iniciando el repositorio de una plataforma SaaS modular multi-negocio. Leé docs/source/manual-arquitectura.txt
(secciones 3, 4, 9, 10 y Anexo A) y docs/source/analisis-funcional.txt (secciones 2 y 4). El repositorio está
vacío salvo docs/. Todavía no existe AGENTS.md.

OBJETIVO
Crear el esqueleto del monorepo con herramientas, verificación automática y servicios locales en contenedores.

ALCANCE (incluye)
1. AGENTS.md (con el contenido que te pego abajo) y CLAUDE.md con una sola línea: @AGENTS.md
2. Monorepo pnpm workspaces + Turborepo con esta estructura vacía pero con package.json y tsconfig en cada paquete:
   apps/web, apps/api, apps/worker, packages/kernel, packages/contracts, packages/ui, packages/testing,
   packages/modules/<platform, iam, org, crm, catalog, scheduling, sales, plans, finance, payments, records,
   files, comms, retention, commissions, inventory, hr, reporting, audit, ai, integrations>,
   packages/packs/aesthetics, packages/adapters, tools, infra, docs.
3. tsconfig.base.json en modo estricto (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, verbatimModuleSyntax).
4. Biome para formato y reglas. Vitest configurado en todos los paquetes. Todas las versiones fijadas (sin ^ ni ~).
5. dependency-cruiser con reglas: (a) un módulo solo importa a otro por su index.ts; (b) domain y application
   no importan frameworks, Drizzle, Fastify ni Next; (c) las dependencias no van hacia arriba entre capas funcionales;
   (d) sin ciclos. Debe fallar con un ejemplo de violación (creá un test que lo demuestre).
6. Generador tools/gen-module: comando `pnpm gen:module <nombre> --layer <platform|core|optional|pack>` que crea
   el esqueleto de un módulo con carpetas domain/application/infrastructure/interface, index.ts y manifiesto defineModule
   (por ahora un stub), más un test de humo.
7. docker-compose.yml con servicios: postgres (imagen oficial, versión mayor estable más reciente disponible),
   minio (con bucket inicial "aurea-files" creado por un contenedor mc de inicialización), mailpit.
   Perfiles opcionales: "av" con clamav, "pool" con pgbouncer en modo transacción (puerto 6432).
   Script infra/postgres/init.sql que crea: base "aurea"; extensiones btree_gist, pg_trgm, unaccent, pgcrypto;
   roles migrator (propietario), app_rw, app_ro y platform_admin con contraseñas de variables de entorno;
   esquemas por módulo (platform, iam, org, crm, catalog, scheduling, sales, plans, finance, payments, records,
   files, comms, retention, commissions, inventory, hr, reporting, audit, ai, events); permisos por esquema
   (app_rw sin BYPASSRLS y sin ser propietario).
8. .env.example con todas las variables (puertos, credenciales de desarrollo, bucket, SMTP a Mailpit, secretos de
   desarrollo claramente marcados como NO usar en producción).
9. Scripts raíz en package.json: infra:up, infra:down, infra:reset (borra volúmenes), dev (stub), db:migrate (stub),
   db:seed (stub), db:reset (stub), test, test:isolation (stub), e2e (stub), lint, typecheck, check:boundaries, verify
   (ejecuta lint, typecheck, check:boundaries y test en ese orden).
10. GitHub Actions .github/workflows/ci.yml: instala con pnpm, ejecuta pnpm verify. Servicio postgres para pruebas.
11. README.md con "Inicio rápido" (prerrequisitos, pnpm install, cp .env.example .env, pnpm infra:up, pnpm verify).
12. Estructura docs/: adr/, specs/, runbooks/, pendientes.md, eventos.md, permisos.md (vacíos con encabezado).
13. docs/adr/001 a 004 con las decisiones del manual: monolito modular, TypeScript estricto, Fastify+OpenAPI+Zod, Next.js solo UI.

NO INCLUYE
Código de negocio, tablas, endpoints, pantallas.

CRITERIOS DE ACEPTACIÓN
- `pnpm install && pnpm infra:up && pnpm verify` funciona en una máquina limpia.
- Una importación prohibida entre módulos hace fallar `pnpm check:boundaries` (hay un test que lo prueba).
- `psql` contra el contenedor muestra extensiones, roles y esquemas creados; app_rw no puede saltear RLS.
- MinIO responde en :9001 con el bucket creado; Mailpit en :8025.

CONTENIDO DE AGENTS.md
<pegar aquí el bloque de la sección 3.4 de este documento>

Seguí el Protocolo de entrega (PE).
```

**Verificación**

```bash
pnpm install
cp .env.example .env
pnpm infra:up
docker compose ps                       # postgres, minio, mailpit "running"
pnpm verify
psql "postgresql://migrator:<clave>@localhost:5432/aurea" -c "\dn"
```

Abrí `http://localhost:9001` (MinIO) y `http://localhost:8025` (Mailpit).

---

### Paso 0.2 — Pruebas de concepto (con mediciones) ⚠

**Resultado visible local:** cuatro notas de decisión en `docs/adr/` con datos medidos. Sirven para confirmar los supuestos del manual antes de construir encima.
**Depende de:** 0.1. **Dos de las seis pruebas de concepto del manual (ARCA y WhatsApp) requieren credenciales reales y se difieren a los pasos 3.2 y 1.9**, donde se trabaja con simuladores.

**Prompt 0.2-A · Agenda por recurso**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 4.3 y 11.3 (prueba 0.2-A) y analisis-funcional.txt módulo AGE.

OBJETIVO
Decidir con evidencia cómo construir la vista de agenda por recurso (columnas por recurso, arrastrar y soltar).

ALCANCE
Prototipo aislado en apps/web/spikes/agenda (NO en el producto), con datos sintéticos: 30 recursos, 300 turnos por día,
vistas día y semana. Implementar una grilla propia virtualizada con dnd-kit y medir: tiempo de carga, fluidez al arrastrar,
uso táctil en pantalla de celular simulada, tamaño del paquete. Documentar la alternativa de un componente de calendario
comercial con vista de recursos (licencia y costo: investigar y anotar, sin instalar nada de pago).

ENTREGA
docs/adr/005-agenda-ui.md con tabla comparativa, mediciones, recomendación y riesgos. El prototipo queda en el repo
bajo spikes/ y se excluye del build de producción.

Seguí el Protocolo de entrega (PE). Detenete al presentar la nota para mi decisión.
```

**Prompt 0.2-B · RLS con pooler y rendimiento**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 5.1 a 5.4 y 11.2 (prueba 0.2-B).

OBJETIVO
Verificar que RLS con set_config local por transacción funciona con PgBouncer en modo transacción y medir su costo.

ALCANCE
En tools/spikes/rls: crear dos tablas de prueba con tenant_id y política estándar, cargar 1.000 negocios y 5 millones de filas
en total, ejecutar consultas típicas (búsqueda por trigramas, rango por fecha y sucursal) con y sin RLS, con conexión directa
y por pgbouncer (perfil "pool"). Medir p50, p95 y p99. Probar fuga: sin contexto no devuelve filas; con contexto de otro
negocio no accede. Probar que el contexto no se filtra entre transacciones concurrentes sobre una misma conexión.

ENTREGA
docs/adr/006-rls-pooler.md con resultados, índices recomendados y reglas finales. Scripts reproducibles con `pnpm spike:rls`.

Seguí el Protocolo de entrega (PE).
```

**Prompt 0.2-E · Constructor de formularios**

```text
CONTEXTO
Leé analisis-funcional.txt módulo REG (REG-01 a REG-08) y manual-arquitectura.txt 6.7.

OBJETIVO
Validar el formato de definición de formularios versionados y su validador generado.

ALCANCE
En tools/spikes/forms: definir un esquema JSON de formulario (secciones, campos: texto, número, fecha, lista, selección
múltiple, sí/no, archivo, firma, imagen, calculado; opciones con identificador propio; validaciones; lógica condicional;
reglas de alerta). Generar desde la definición un validador Zod y un renderizador de React de prueba. Pruebas de propiedades
con fast-check: toda respuesta válida pasa, todo cambio de versión mantiene la validez de respuestas antiguas contra su versión.

ENTREGA
docs/adr/007-formularios.md con el esquema final, ejemplos (ficha médica estética de 25 campos) y limitaciones.

Seguí el Protocolo de entrega (PE).
```

**Prompt 0.2-F · Tiempo real con SSE y LISTEN/NOTIFY**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 4.6 y 7.1.

OBJETIVO
Validar que un cambio llega a todos los clientes conectados a distintas instancias de la API en pocos segundos.

ALCANCE
En tools/spikes/sse: dos instancias de un servidor Fastify mínimo, un endpoint SSE por negocio y sucursal, un emisor que
inserta eventos y hace NOTIFY, y un cliente de carga que abre 2.000 conexiones repartidas. Medir latencia p50/p95 de entrega,
consumo de memoria y reconexión con Last-Event-ID. Documentar límites.

ENTREGA
docs/adr/008-tiempo-real.md con resultados y recomendación.

Seguí el Protocolo de entrega (PE).
```

**Verificación:** `ls docs/adr` muestra 005 a 008. **Decisión humana:** leé cada nota y confirmá o ajustá antes del paso 0.3.

---

### Paso 0.3 — Kernel técnico

**Resultado visible local:** paquete `@aurea/kernel` con pruebas de unidad y de propiedades en verde.
**Depende de:** 0.1.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 3, 4, 6.1, 6.5, 7.1 y 7.4, y AGENTS.md.

OBJETIVO
Implementar packages/kernel: primitivas técnicas compartidas, sin ninguna lógica de negocio.

ALCANCE
1. Result<T,E> y DomainError con código estable y datos tipados; helpers ok/err/map/andThen.
2. IDs con marca (Branded types) y generación UUIDv7 (monótono por milisegundo). Tipos: TenantId, BranchId, UserId, etc.
3. Money: bigint en unidad menor + moneda ISO 4217; suma, resta, multiplicación por entero y por puntos básicos;
   comparación; error al operar monedas distintas; formateo con Intl. Prohibido número decimal flotante.
4. prorate(total, weights): método del mayor resto (ver manual 6.5). Pruebas de propiedades con fast-check:
   la suma siempre es igual al total; ninguna parte difiere en más de 1 unidad del reparto exacto; es determinística.
5. Clock inyectable (SystemClock y FixedClock para pruebas).
6. Config tipada con Zod que lee variables de entorno y falla al arrancar si falta alguna.
7. Logger pino con redacción de campos sensibles configurable y contexto de solicitud (requestId, tenantId, branchId, userId).
8. RequestContext (negocio, usuario, sucursal activa, alcance, requestId, idempotencyKey) con AsyncLocalStorage.
9. Errores problem+json (RFC 9457): mapeo DomainError → respuesta con código estable.
10. defineModule(manifest): id, dependsOn, featureKey, permissions, settings, migrations, routes, handlers, jobs, publicApi.
    Registro de módulos con validación de dependencias y detección de ciclos al arrancar.
11. Tipos de eventos de dominio y bus en proceso (publish/subscribe) — la persistencia en outbox llega en el paso 0.4.
12. Utilidades de idempotencia: tipo IdempotencyKey y función de huella de solicitud.

NO INCLUYE
Acceso a base de datos, HTTP, Drizzle.

CRITERIOS DE ACEPTACIÓN
- Cobertura de líneas mayor al 90 % en kernel.
- Propiedades de Money y prorate verificadas con al menos 1.000 casos aleatorios cada una.
- defineModule rechaza dependencias circulares y módulos inexistentes.
- Ningún import de frameworks en el kernel (lo verifica check:boundaries).

Seguí el Protocolo de entrega (PE).
```

**Verificación:** `pnpm --filter @aurea/kernel test` y `pnpm verify`.

---

### Paso 0.4 — Base de datos y multi-tenencia ⚠

**Resultado visible local:** `pnpm db:migrate` crea el esquema base; `pnpm test:isolation` demuestra que un negocio no ve datos de otro.
**Depende de:** 0.3.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 5 (completa), 6.1, 6.2, 7.1 y 10.2, el ADR 006 del paso 0.2 y AGENTS.md.
Este paso es crítico para la seguridad. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN antes de escribir código.

OBJETIVO
Implementar la capa de datos con multi-tenencia por fila, RLS forzada, outbox, idempotencia y herramientas de verificación.

ALCANCE
1. packages/kernel o un paquete db dedicado (decidilo en el plan y justificalo): conexión con tres pools por rol
   (app_rw, app_ro, platform_admin) según variables de entorno; soporte de conexión directa y por pgbouncer.
2. withTenantTx(db, ctx, fn): abre transacción y fija con set_config(..., true) app.tenant_id, app.user_id y app.branch_ids.
   withPlatformTx para operaciones de plataforma. Prohibir acceso directo al pool (regla de lint o de tipos).
3. Helper defineTenantTable(schemaName, tableName, columns, options) para Drizzle que agrega: tenant_id uuid NOT NULL
   como primera columna, id uuidv7, created_at/by, updated_at/by, version, clave primaria compuesta (tenant_id, id),
   y devuelve también el SQL de la política RLS estándar. Convención de claves foráneas compuestas (tenant_id, id).
4. Framework de migraciones: carpeta de SQL versionado por módulo, ejecutor tools/db/migrate.ts con el rol migrator,
   lock_timeout corto, registro de migraciones aplicadas, comando `pnpm db:migrate` y `pnpm db:reset` (solo en desarrollo).
   Drizzle-kit se usa para generar borradores; el SQL final se escribe y revisa a mano.
5. Migración inicial: tablas events.outbox_event, events.inbox_event, events.idempotency_key, events.job_log
   (con RLS donde corresponda), y funciones de utilidad (forbid_mutation para tablas de solo inserción).
6. Repositorio base con alcance (ScopedRepository): recibe el alcance del permiso (propio, cartera, sucursal, varias
   sucursales, negocio) y agrega las condiciones; el desarrollador no escribe el filtro a mano.
7. Outbox: función publishEvent(tx, event) que inserta en events.outbox_event dentro de la transacción; despachador en
   apps/worker (pg-boss) que lee con FOR UPDATE SKIP LOCKED, entrega a consumidores y despierta con NOTIFY; consumidor
   idempotente con inbox_event (consumer, event_id) único; reintentos con espera exponencial; cola de errores.
8. Middleware de idempotencia para la API: guarda clave + huella + respuesta; ante repetición devuelve la misma respuesta;
   ante misma clave con distinta huella devuelve 422.
9. Verificador tools/ci/check-rls.ts: consulta el catálogo de PostgreSQL y FALLA si alguna tabla de los esquemas de
   negocio no tiene tenant_id, RLS habilitada y forzada, política estándar y clave compuesta. Integrado a pnpm verify.
10. Suite de aislamiento packages/testing/isolation: crea dos negocios, y para cada tabla de negocio verifica que SELECT,
    INSERT, UPDATE y DELETE cruzados fallan o no devuelven filas; que sin contexto no hay acceso; que el contexto no se
    filtra entre transacciones concurrentes por la misma conexión. Se ejecuta con `pnpm test:isolation` contra la base
    local (o Testcontainers si se define TESTCONTAINERS=1).
11. Seeds de infraestructura: nada de datos de negocio todavía.

CRITERIOS DE ACEPTACIÓN
- Una tabla creada sin RLS hace fallar `pnpm verify`.
- El rol app_rw no puede leer datos sin contexto ni saltear RLS (probado).
- Prueba de concurrencia: 50 transacciones paralelas con distintos negocios por la misma conexión no mezclan datos.
- Evento publicado en una transacción que falla (rollback) NO queda en el outbox; uno confirmado se entrega una sola vez
  aunque el despachador se reinicie.
- Reintento con la misma Idempotency-Key devuelve la misma respuesta sin repetir efectos.

Seguí el Protocolo de entrega (PE).
```

**Verificación**

```bash
pnpm infra:reset && pnpm infra:up
pnpm db:migrate
pnpm test:isolation
pnpm verify
```

**Revisión humana:** leé las migraciones SQL, las políticas RLS y las pruebas de aislamiento.

---

### Paso 0.5 — Plataforma: negocios, planes, módulos y flags

**Resultado visible local:** `POST /v1/platform/tenants` crea un negocio completo en menos de 10 segundos.
**Depende de:** 0.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo PLT (PLT-01, 03, 04, 05) y secciones 4.1 y 8; manual-arquitectura.txt 5.5, 6.2 (esquema platform),
7.3 y paso 0.5. AGENTS.md.

OBJETIVO
Implementar packages/modules/platform: alta automática de negocios, planes, módulos, flags y ruteo.

ALCANCE
1. Tablas (esquema platform, sin tenant_id salvo donde corresponda, accesibles solo con platform_admin): tenant (estado:
   provisioning, active, read_only, suspended, closed), plan, plan_module, tenant_module (con alcance por sucursal opcional),
   feature_flag, tenant_route (subdominio, dominio propio, cluster de base de datos para sharding futuro), operator.
2. Caso de uso ProvisionTenant: en una transacción crea tenant, ruta (subdominio validado y reservado contra una lista),
   emite TenantProvisioned por outbox. La creación de entidad legal, sucursal, administrador y semillas del pack se ejecuta
   por los consumidores de ese evento en pasos posteriores (0.6, 0.7, 0.12); aquí solo se deja el contrato del evento y un
   consumidor de prueba.
3. Resolución de negocio por host (subdominio o dominio propio) con caché en proceso invalidable por evento y verificación
   del estado (suspended/closed rechazan; read_only marca el contexto como solo lectura).
4. Catálogo de planes y módulos con dependencias; validación de que un módulo activo tiene sus dependencias activas.
5. Feature flags: interfaz isEnabled(feature, ctx) compatible con OpenFeature; implementación sobre tablas.
6. API REST /v1/platform/* (solo operadores): crear/listar/ver negocio, cambiar plan, activar módulos y flags, cambiar estado.
   Esquemas Zod, OpenAPI, permisos declarados. Autenticación de operador provisional con token de desarrollo
   (se reemplaza en el paso 0.7).
7. Contrato de eventos TenantProvisioned, TenantStatusChanged, ModuleToggled en docs/eventos.md.

NO INCLUYE
Facturación del SaaS (paso 3.7), consola visual (paso 0.10).

CRITERIOS DE ACEPTACIÓN
- Crear un negocio por API, con subdominio, en menos de 10 segundos (prueba).
- Un subdominio repetido o reservado se rechaza; un negocio suspendido rechaza solicitudes.
- Activar un módulo sin sus dependencias falla con un error de dominio estable.
- Pruebas de aislamiento ampliadas con las tablas nuevas que corresponda.

Seguí el Protocolo de entrega (PE).
```

**Verificación**

```bash
pnpm dev                                   # api en :4000
curl -X POST localhost:4000/v1/platform/tenants -H "Authorization: Bearer <token-dev>" \
  -H "Content-Type: application/json" -d '{"name":"Demo","subdomain":"demo","planId":"<id>"}'
```

---

### Paso 0.6 — Organización: entidades legales, sucursales y configuración

**Resultado visible local:** un negocio con entidad legal, sucursales, horarios y configuración en cascada.
**Depende de:** 0.5.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo ORG (ORG-01 a ORG-06) y sección 4.1 y 4.2; manual-arquitectura.txt 6.2 (esquema org), 7.3. AGENTS.md.

OBJETIVO
Implementar packages/modules/org con la jerarquía negocio → entidad legal → sucursal y la configuración en cascada.

ALCANCE
1. Tablas con defineTenantTable: legal_entity (razón social, ID fiscal, domicilio, condición impositiva), branch (nombre, dirección,
   zona horaria IANA, legal_entity_id, punto de venta fiscal, estado), branch_hours, holiday (con calendario por país),
   setting (scope_type plataforma/negocio/sucursal, scope_id, key, value jsonb), terminology, sequence (numeraciones por
   sucursal y entidad), branch_group (estructura, sin UI).
2. Reglas: una sucursal pertenece a exactamente una entidad legal vigente, con historial de cambios; una sucursal con datos
   asociados solo se desactiva; un negocio con una sola sede funciona con una sucursal creada automáticamente.
3. Resolvedor de configuración en cascada (plataforma → negocio → sucursal; gana lo más específico) que devuelve valor y origen;
   caché en proceso invalidada por evento SettingChanged; catálogo de claves de configuración declarado por cada módulo
   (se leen del manifiesto de módulo) con valores por defecto y validación Zod.
4. Diccionario de terminología: claves (party.singular, appointment.singular, resource.singular...) con valores por negocio;
   función de resolución con respaldo al valor por defecto del pack.
5. Consumidor de TenantProvisioned que crea la entidad legal y la sucursal iniciales con los datos del alta.
6. API /v1/org/*: CRUD de entidades legales y sucursales, lectura/escritura de configuración, terminología. Permisos declarados
   (org.legal_entity.read/write, org.branch.read/write, org.setting.read/write). Aún sin autenticación real (paso 0.7):
   usar el contexto de desarrollo.
7. Eventos: LegalEntityCreated, BranchCreated, BranchUpdated, BranchDeactivated, SettingChanged.

CRITERIOS DE ACEPTACIÓN
- La resolución de configuración se prueba en los tres niveles y muestra su origen.
- No se puede dejar una sucursal sin entidad legal; no se puede borrar una sucursal con datos asociados.
- Las pruebas de aislamiento pasan con las tablas nuevas.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 0.7 — Identidad y acceso ⚠

**Resultado visible local:** crear usuarios, ingresar con contraseña y segundo factor, y ver que los permisos dependen de rol y sucursal.
**Depende de:** 0.6.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo IAM (IAM-01 a IAM-08) y sección 5; manual-arquitectura.txt 4.8, 6.2 (esquema iam), 8.1 y 8.2.
Paso crítico de seguridad: PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN antes de implementar.

OBJETIVO
Implementar packages/modules/iam: identidad propia con librerías probadas, sesiones, segundo factor y autorización
por acción + recurso + alcance con roles asignados por sucursal.

ALCANCE
1. Tablas: user, credential, mfa_factor, session, device, role, role_permission, role_assignment (user, role, branch nullable
   = todas), permission_catalog, invitation, recovery_code, password_reset.
2. Contraseñas con argon2id (@node-rs/argon2 o equivalente justificado en ADR), política de longitud y verificación
   contra contraseñas filtradas (modo local: lista incluida pequeña + interfaz para un servicio externo).
3. TOTP (otplib) y passkeys WebAuthn (@simplewebauthn/server); códigos de recuperación de un solo uso. Segundo factor
   obligatorio para roles administrativos (configuración por negocio).
4. Sesiones con token opaco en cookie HttpOnly + Secure (en local, Secure condicional a https) + SameSite; en base solo el
   hash del token; rotación al iniciar sesión; revocación por dispositivo; caducidad por inactividad configurable;
   protección CSRF; bloqueo progresivo ante intentos fallidos.
5. Autorización: catálogo de permisos declarados por los módulos (acción:recurso con alcance: propio, cartera, sucursal,
   varias sucursales, negocio). Servicio authorize(ctx, permiso, recurso) y middleware de Fastify que exige un permiso
   declarado por ruta (si una ruta no declara permiso, falla el arranque en desarrollo y el CI). ScopedRepository usa el
   alcance resuelto.
6. Roles como datos: crear, clonar, versionar; roles base proporcionados por packs (stubs ahora; contenido en 0.12).
   Separación estricta Persona (crm), Usuario (iam) y Rol.
7. Invitaciones por email (se ven en Mailpit), alta de usuario con establecimiento de contraseña, recuperación de acceso.
8. Operadores de plataforma: autenticación propia en esquema platform con segundo factor obligatorio; reemplaza al token
   de desarrollo del paso 0.5.
9. Regla: el último administrador de un negocio no puede eliminarse ni degradarse. Baja lógica de usuarios (se conserva
   identidad en historial).
10. Permisos sensibles (anular cobro, exportar masivo, etc.): solo se deja el soporte para marcar un permiso como "sensible"
    con reautenticación reciente; la aprobación de segunda persona llega en el paso 2.6.
11. Eventos: UserInvited, UserActivated, UserLoggedIn, LoginFailed, MfaEnrolled, RoleAssigned, SessionRevoked.

CRITERIOS DE ACEPTACIÓN
- Matriz de pruebas: por cada rol y alcance, accesos permitidos y denegados (parametrizada).
- Un usuario con rol de recepción en la sucursal A no accede a recursos de la sucursal B (prueba por endpoint).
- No es posible degradar al último administrador. Un token robado no sirve tras revocar la sesión.
- Pruebas de fuerza bruta (bloqueo progresivo), de reutilización de código TOTP y de código de recuperación.
- No se registran contraseñas ni tokens en logs (prueba que lo verifica).

Seguí el Protocolo de entrega (PE).
```

**Verificación:** crear un negocio, abrir el correo de invitación en `http://localhost:8025`, activar el usuario, enrolar TOTP y comprobar permisos con `pnpm test`.

---

### Paso 0.8 — Auditoría ⚠

**Resultado visible local:** cada acción de los pasos previos deja huella consultable por entidad; la bitácora no se puede modificar.
**Depende de:** 0.7.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo AUD (AUD-01 a AUD-05) y manual-arquitectura.txt 6.8 y 8.1. AGENTS.md.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/audit: bitácora de cambios inmutable con integridad verificable y registro de accesos sensibles.

ALCANCE
1. audit.audit_log particionada por mes (PARTITION BY RANGE sobre occurred_at) con tenant_id, id, occurred_at, actor_id,
   actor_kind (user, support, system, integration), branch_id, entity, entity_id, action, before, after, request_id, ip,
   prev_hash, hash. Cadena de hashes por negocio (SHA-256 del contenido más el hash previo).
   audit.access_log particionada por mes para lecturas sensibles (quién, qué, motivo, relación asistencial).
2. Creación automática de particiones futuras (trabajo programado en worker) y política de retención por descarte de
   particiones vencidas (sin DELETE).
3. Interceptor de aplicación transaccional: los casos de uso registran auditoría en la MISMA transacción vía un puerto
   AuditLog.record(tx, entry). Disparadores de base de datos adicionales en tablas críticas (iam.role_assignment,
   iam.role_permission, org.setting, org.legal_entity) como defensa en profundidad.
4. Inmutabilidad: REVOKE UPDATE, DELETE, TRUNCATE al rol de aplicación y disparador forbid_mutation.
5. Verificador de integridad: función y comando `pnpm audit:verify <tenant>` que recorre la cadena e informa filas
   alteradas o faltantes.
6. API /v1/audit/entities/:entity/:id/history (historial por entidad, paginado por cursor) y /v1/audit/access (con permiso
   propio). Registro de autenticaciones (éxitos, fallos, MFA, dispositivos) conectado a los eventos de iam.
7. Adaptar los módulos 0.5 a 0.7 para registrar auditoría en todos sus comandos (si no lo hacían).

CRITERIOS DE ACEPTACIÓN
- Todo comando de platform, org e iam deja una fila de auditoría en la misma transacción (prueba que recorre las rutas).
- UPDATE o DELETE sobre la bitácora falla con el rol de aplicación (prueba); alterar una fila directamente con el rol
  propietario es detectado por audit:verify.
- Una transacción que falla no deja auditoría. El historial por entidad muestra antes y después.
- Rendimiento: insertar 1.000 filas de auditoría por segundo sin degradar los comandos más de un 10 %.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 0.9 — Soporte, impersonación y cuotas ⚠

**Resultado visible local:** un operador entra a un negocio con una sesión de soporte limitada y visible, y todo queda auditado; los límites de uso avisan al 80 % y bloquean al 100 %.
**Depende de:** 0.8.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt PLT-06 y PLT-07; manual-arquitectura.txt 8.1 (abuso de soporte) y 5.4. AGENTS.md.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar sesiones de soporte consentidas y el sistema de medición y límites por negocio.

ALCANCE
1. platform.support_session: solicitud del operador con motivo, consentimiento del administrador del negocio (aprobación en
   la aplicación del negocio o, en modo local, aprobación simulada), duración máxima configurable, vencimiento automático,
   revocación inmediata. Las acciones durante la sesión llevan actor_kind=support y se muestran en la bitácora del negocio.
2. Contexto de solicitud marcado "impersonación" con banner obligatorio en la interfaz (dato en el contexto y encabezado
   de respuesta; el banner se implementa en 0.10). Las acciones sensibles y el cambio de credenciales están prohibidos
   durante el soporte.
3. platform.usage_meter y plan limits: métricas (sucursales activas, profesionales, usuarios, almacenamiento, envíos,
   consultas de IA) con contadores incrementales, límites blandos (aviso al 80 % y 100 %) y duros (bloqueo con error de
   dominio estable), consulta por API y evento UsageLimitReached.
4. Cuotas de API por negocio y por ruta (límite de tasa), concurrencia de trabajos por negocio, statement_timeout y
   lock_timeout por rol de base de datos.

CRITERIOS DE ACEPTACIÓN
- Una sesión de soporte vence sola y no permite acciones sensibles; todo queda en la bitácora del negocio.
- Superar el límite duro rechaza con error estable; el aviso se emite una sola vez por umbral.
- Un negocio que excede la cuota de API no afecta la latencia de otro (prueba de carga ligera).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 0.10 — Interfaz base y PWA

**Resultado visible local:** `http://demo.localhost:3000` muestra el ingreso, el segundo factor, el selector de sucursal y la navegación por módulos habilitados; la consola de operadores está en `http://admin.localhost:3000`.
**Depende de:** 0.9.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 4.3, 4.2, 7.3 y paso 0.10; analisis-funcional.txt secciones 5, ORG-05/06 y POR-01.
Regla: apps/web NO contiene lógica de negocio; consume únicamente la API mediante el cliente generado.

OBJETIVO
Construir la base de la interfaz: apps/web (Next.js) + packages/ui (diseño) + packages/contracts (cliente API generado).

ALCANCE
1. packages/contracts: generación de OpenAPI 3.1 desde los esquemas Zod de apps/api y de un cliente TypeScript tipado
   (openapi-typescript + openapi-fetch) con comando `pnpm gen:client`; el CI falla si el contrato cambió y no se regeneró.
2. packages/ui: Tailwind con tokens de diseño (colores, tipografía, espaciado), componentes accesibles basados en Radix
   (botón, campo, selector, diálogo, tabla, tabs, toasts, menú, calendario de fechas simple), modo claro/oscuro, contraste
   WCAG 2.1 AA, documentados en un catálogo local (Storybook o página interna).
3. apps/web (Next.js App Router): middleware que resuelve el negocio por host (<sub>.localhost, dominio propio) y marca
   el área "admin" para admin.localhost; en desarrollo acepta el encabezado X-Tenant como alternativa.
4. Pantallas: ingreso, segundo factor (TOTP y passkey), recuperación de acceso, aceptación de invitación, layout principal
   con navegación construida a partir de los módulos habilitados y permisos del usuario, selector de sucursal con modo
   "todas las sucursales" (ORG-06), banner de impersonación, página 403/404/500, perfil y seguridad (dispositivos, MFA).
5. Consola de operadores en admin.localhost: listado y detalle de negocios, alta de negocio, módulos y flags, estado.
6. i18n con next-intl (mensajes ICU, español de Argentina por defecto), diccionario de terminología del negocio resuelto
   mediante t('party.singular'). Fechas con date-fns y zona de la sucursal.
7. Capa de datos: TanStack Query con un wrapper del cliente API que maneja problem+json, reintento seguro, Idempotency-Key
   automática en escrituras y manejo de 401/403/409.
8. PWA: manifiesto, iconos, service worker con Serwist (caché del shell y de recursos estáticos), instalable desde el
   navegador; página sin conexión.
9. Playwright: pruebas extremo a extremo de ingreso con MFA, cambio de sucursal y navegación por permisos.

CRITERIOS DE ACEPTACIÓN
- `pnpm dev` levanta web (3000), api (4000) y worker; el flujo de ingreso funciona en demo.localhost:3000.
- Lighthouse: PWA instalable; accesibilidad mayor o igual a 90 en las pantallas principales.
- Ninguna regla de negocio en apps/web (revisión: solo llamadas al cliente y presentación).
- La navegación oculta lo que el usuario no puede usar y la API lo rechaza igualmente.

Seguí el Protocolo de entrega (PE).
```

**Verificación**

```bash
pnpm dev
# Abrir http://admin.localhost:3000 y http://demo.localhost:3000
pnpm e2e
```

---

### Paso 0.11 — Observabilidad local y operación

**Resultado visible local:** health checks, logs con contexto, trazas y errores visibles localmente; scripts de operación y procedimientos escritos.
**Depende de:** 0.10.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 4.9, 9.2, 9.6 y 9.7. La infraestructura en la nube queda para el paso opcional 11.2;
aquí se deja todo lo necesario para operar y observar en local.

OBJETIVO
Instrumentar el sistema y dejar operables los entornos local y de prueba.

ALCANCE
1. Endpoints /health/live y /health/ready (base de datos, almacenamiento, cola, migraciones aplicadas) en api y worker.
2. Logs pino en JSON con requestId, tenantId, branchId, userId; redacción verificada por pruebas.
3. OpenTelemetry (trazas y métricas RED por ruta y por negocio) con exportación a consola y, con el perfil "obs" de Docker
   Compose, a un colector local con Grafana, Tempo/Jaeger y Prometheus (perfil opcional, apagado por defecto).
4. Sentry opcional por variable de entorno (DSN vacío = desactivado); etiquetas por negocio y versión.
5. Métricas de negocio técnicas: retraso de cola, eventos en outbox pendientes, errores del despachador, filas de auditoría por
   minuto.
6. Scripts: pnpm ops:backup (pg_dump comprimido al directorio ./backups), pnpm ops:restore <archivo>, pnpm ops:export-tenant
   <subdominio> (exportación lógica de un negocio filtrada por tenant_id).
7. docs/runbooks/: arranque y parada, restauración, base de datos llena, cola atascada, certificado vencido (plantilla).

CRITERIOS DE ACEPTACIÓN
- /health/ready falla si falta una migración o la base no responde.
- ops:backup + ops:restore recuperan una base de pruebas con los mismos conteos.
- Un error forzado aparece con tenantId y requestId en el log y como traza.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 0.12 — Pack Estética v0, onboarding y datos de demostración

**Resultado visible local:** un negocio nuevo queda operable con el pack en menos de 15 minutos; existe el negocio `demo` con usuarios y sucursales.
**Depende de:** 0.11.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt secciones 4.3, 4.4, 4.5, PLT-02, CAT-05 y IAM-06; manual-arquitectura.txt 7.3 (packs).

OBJETIVO
Crear el pack de rubro "Estética" (versión inicial, solo datos declarativos) y el asistente de alta.

ALCANCE
1. packages/packs/aesthetics con formato declarativo versionado (JSON/TS tipado con Zod): terminología (paciente, tratamiento,
   sesión, equipamiento, cabina...), roles base (Administrador, Gerente de sucursal, Recepción, Profesional, Asesora
   comercial, Administrativo/Caja, Marketing, Contador externo) con sus permisos, catálogo semilla mínimo (categorías y
   10 tratamientos de ejemplo con duración), formas de pago de ejemplo, estados de turno por defecto, plantillas de
   mensaje base. Instalador idempotente applyPack(tx, tenant, pack) que crea datos EDITABLES por el negocio.
2. Consumidor de TenantProvisioned que aplica el pack elegido y crea el usuario administrador inicial (invitación a Mailpit
   o contraseña de desarrollo en modo local).
3. Asistente de alta (pantallas en apps/web): datos del negocio, razón social, primera sucursal, horarios, elección de pack,
   invitación del equipo, verificación del segundo factor del administrador, opción "cargar datos de ejemplo" y "borrar datos
   de ejemplo" con un clic.
4. Seed de demostración `pnpm db:seed`: operador de plataforma (credenciales de desarrollo impresas en consola),
   negocio "demo" con 2 entidades legales, 3 sucursales, 8 usuarios de ejemplo (uno por rol, contraseña de desarrollo
   conocida, con MFA desactivado solo en el seed de demo), pack Estética aplicado.

CRITERIOS DE ACEPTACIÓN
- applyPack es idempotente: aplicarlo dos veces no duplica datos.
- El núcleo no contiene texto de estética: lo prueba un test que busca palabras del pack fuera de packages/packs.
- Alta completa por pantalla en menos de 15 minutos con el asistente (prueba e2e).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 0.13 — Distribución local: instalador y PWA (Hito H0)

**Resultado visible local:** ejecutando **un solo script** se instala y arranca todo el sistema con imágenes construidas, base migrada y datos de demostración.
**Depende de:** 0.12.

**Prompt**

```text
CONTEXTO
Leé la sección 0 y 3 de docs/source/flujo-codificacion.md si existe (o este prompt completo) y manual-arquitectura.txt secciones 9.2 y 9.3.

OBJETIVO
Dejar una distribución local instalable: imágenes de contenedor de web, api y worker, un docker-compose de "instalación local"
y scripts de instalación para Windows, macOS y Linux. Es el hito H0.

ALCANCE
1. Dockerfiles multi-etapa para web, api y worker (imagen mínima, usuario sin privilegios, solo dependencias de producción,
   healthcheck). Contexto de construcción desde la raíz del monorepo con turbo prune.
2. docker-compose.local.yml: postgres (con volumen y init), minio, mailpit, migrator (ejecuta migraciones y termina),
   api, worker, web; depends_on con condiciones de salud; reinicio automático; puertos 3000/4000/9001/8025.
   Variables desde .env.local generado.
3. scripts/install.sh (macOS/Linux) y scripts/install.ps1 (Windows PowerShell):
   a) verificar Docker y Compose; b) generar .env.local con secretos aleatorios (distintos a los de desarrollo);
   c) construir las imágenes; d) levantar servicios; e) esperar /health/ready; f) ejecutar migraciones y seed de demostración;
   g) imprimir URLs y credenciales de demostración; h) abrir el navegador en http://demo.localhost:3000.
   Además scripts/start.*, scripts/stop.*, scripts/update.* (reconstruye y migra) y scripts/uninstall.* (con confirmación
   para borrar volúmenes).
4. Comandos equivalentes en el package.json raíz: pnpm local:install, local:start, local:stop, local:update.
5. PWA verificada en la distribución local: instalable desde el navegador, con icono y pantalla sin conexión.
   Documentar cómo instalarla desde Chrome, Edge y Safari, y desde el celular en la misma red (con HTTPS local opcional
   usando mkcert en docs/runbooks/https-local.md).
6. docs/INSTALACION.md para usuario final: requisitos, instalación en 3 comandos, URLs, usuarios de demo, actualización,
   copia de seguridad y desinstalación.
7. Prueba automática de humo scripts/smoke.sh: tras la instalación comprueba health, ingreso del usuario demo por API,
   creación de un negocio y lectura de la bitácora.

CRITERIOS DE ACEPTACIÓN (HITO H0)
- En una máquina limpia con Docker: `./scripts/install.sh` deja todo funcionando sin pasos manuales adicionales.
- `scripts/smoke.sh` pasa. La PWA se puede instalar. `pnpm verify` y `pnpm e2e` siguen en verde.
- Los datos persisten entre reinicios (`stop` y `start`).

Seguí el Protocolo de entrega (PE).
```

**Verificación (hito H0)**

```bash
./scripts/install.sh            # Windows: .\scripts\install.ps1
./scripts/smoke.sh
```

Abrí `http://demo.localhost:3000`, ingresá con un usuario de demostración e instalá la PWA desde el navegador. **Cuando funcione: `git tag h0`.**

---

## 6. Fase 1 · Operación

> **Meta:** que una sucursal pueda reemplazar su agenda y su ficha. Cuidá la velocidad de la recepción y del profesional. Cada paso agrega permisos, auditoría, eventos y pruebas de aislamiento.

---

### Paso 1.1 — Clientes ⚠

**Resultado visible local:** alta, edición y búsqueda de clientes en pantalla; búsqueda con tolerancia a errores; fusión de duplicados reversible.
**Depende de:** H0.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo CLI (CLI-01 a CLI-11) y sección 4.3; manual-arquitectura.txt 6.2 (esquema crm), 6.10 y paso 1.1.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN (datos personales y de salud).

OBJETIVO
Implementar packages/modules/crm: base única de personas con búsqueda rápida, calidad de datos y privacidad.

ALCANCE
1. Tablas: party (nombre, apellidos, documento y tipo, fecha de nacimiento, sexo, search_text normalizado sin acentos y
   en minúsculas, custom jsonb, estado, tipo), party_role, contact_point (teléfono E.164, email, preferencias de canal,
   horario, idioma), consent_record (versionado), tag, party_tag, alert (informativa o bloqueante con acuse), party_type
   (con reglas configurables: no contactar, bloqueado comercialmente, fallecido, en gestión legal), origin (jerárquico),
   merge_log. Índices: GIN trigram sobre search_text, (tenant_id, phone_e164), (tenant_id, document).
2. Campos personalizados: custom_field_definition (alcance entidad) y validación contra definiciones; índices de
   expresión opcionales.
3. Búsqueda en servidor: nombre, documento, teléfono y email, tolerante a errores (pg_trgm + unaccent), paginada por cursor.
   Búsqueda global (endpoint único para atajo de teclado en la interfaz).
4. Detección de duplicados (documento, teléfono, nombre similar) y fusión guiada, reversible durante un plazo
   configurable; merge_log guarda lo necesario para revertir.
5. Tipos y estados con reglas que otros módulos consultan por la API pública (canBeContacted, canBook, canBeSold).
6. Línea de tiempo del cliente: estructura que recibe eventos de otros módulos (por ahora vacía, con contrato).
7. Foto y documentos de identidad (referencia a archivos: se implementa en 1.8; acá solo el vínculo).
8. Consentimiento de tratamiento de datos versionado con fecha y origen.
9. API /v1/crm/* con permisos y alcance (propio/cartera/sucursal/negocio) usando ScopedRepository; visibilidad por sucursal
   configurable (compartida por defecto). Registro de acceso a datos sensibles al ver una ficha.
10. Pantallas: listado con búsqueda y filtros, ficha del cliente (datos, contactos, etiquetas, alertas, línea de tiempo),
    alta/edición, fusión de duplicados, atajo de búsqueda global (Ctrl/Cmd+K).
11. Eventos: PartyCreated, PartyUpdated, PartyMerged, PartyMergeReverted, ConsentRecorded, PartyTypeChanged.

CRITERIOS DE ACEPTACIÓN
- Búsqueda p95 menor a 300 ms con 200.000 clientes sintéticos (script de carga `pnpm seed:load crm 200000`).
- La fusión se revierte restaurando relaciones; todo queda auditado.
- Un cliente "no contactar" devuelve canBeContacted=false desde la API pública.
- Aislamiento y alcance probados en todos los endpoints.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.2 — Catálogo y precios versionados

**Resultado visible local:** servicios, productos y paquetes con precios con vigencia; consulta del precio a una fecha pasada.
**Depende de:** 1.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo CAT (CAT-01 a CAT-05); manual-arquitectura.txt 6.2 (esquema catalog) y paso 1.2.

OBJETIVO
Implementar packages/modules/catalog: ofertas con recursos requeridos y precios versionados por sucursal.

ALCANCE
1. Tablas: offer (tipo: servicio, producto, paquete; duración, preparación y limpieza, especialidad, zonas, custom jsonb),
   offer_category (jerárquica), bundle y bundle_item, price_list, price_version (vigencia desde/hasta, moneda, importe
   en unidad menor, sucursal opcional), branch_offer (activación y override por sucursal), requirement (tipos de recurso
   requeridos por servicio: profesional con especialidad, equipo, sala).
2. Regla: cambiar un precio crea una versión nueva; nunca se sobrescribe. API getPrice(offer, branch, at) para consultar el
   precio vigente a una fecha.
3. Disponibilidad: qué ofertas se prestan en qué sucursales y con qué recursos/profesionales.
4. Categorías, grupos, especialidades jerárquicos y atributos personalizados.
5. Carga del catálogo semilla del pack (consumidor).
6. API /v1/catalog/* y pantallas: listado, alta/edición de oferta, listas de precio, historial de precios, activación por sucursal.
7. Eventos: OfferCreated, OfferUpdated, PriceChanged.

CRITERIOS DE ACEPTACIÓN
- getPrice devuelve el precio vigente a cualquier fecha pasada (pruebas con casos límite de vigencia).
- Una oferta activa en una sucursal y no en otra respeta el precio propio por sucursal.
- Aislamiento y permisos probados.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.3 — Profesionales, recursos y disponibilidad

**Resultado visible local:** profesionales, equipos y salas con calendario, horarios base, excepciones y feriados; cálculo de huecos libres.
**Depende de:** 1.2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt RRH-01, AGE-01, AGE-03 y ORG-07; manual-arquitectura.txt 6.2 (esquemas hr y scheduling), 6.4 y paso 1.3.

OBJETIVO
Implementar los recursos agendables y el cálculo de disponibilidad (sin turnos todavía).

ALCANCE
1. hr: staff (persona con usuario opcional), professional_category, matrícula con vencimiento, sucursales de trabajo.
2. scheduling: resource (tipo profesional, equipo, sala; sucursal; capacidad), resource_group, availability_rule (horarios
   base semanales con vigencias futuras), availability_exception (bloqueos, vacaciones, ausencias), integración con feriados
   de la sucursal. Todo en la zona horaria de la sucursal, guardado en UTC.
3. Servicio computeFreeSlots(branch, offer, from, to, resources?) que devuelve huecos considerando reglas, excepciones,
   feriados, duración, preparación y requerimiento múltiple (se refina con ocupaciones en 1.4).
4. Matrícula vencida: configuración para bloquear asignación de turnos al profesional.
5. API /v1/scheduling/resources y /availability y pantallas de alta/edición de profesionales, equipos y salas con su calendario.
6. Pruebas de propiedades con fast-check sobre computeFreeSlots (no devuelve huecos fuera de horario, respeta feriados y
   cambios de hora).

CRITERIOS DE ACEPTACIÓN
- Cálculo correcto con excepciones, zonas horarias y cambios de huso horario.
- Un profesional puede existir en agenda sin usuario.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.4 — Turnos con exclusión de superposición ⚠

**Resultado visible local:** reserva atómica de un turno con varios recursos; cien reservas simultáneas al mismo recurso producen una sola ganadora.
**Depende de:** 1.3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-02, AGE-05, AGE-06, AGE-07; manual-arquitectura.txt 6.4 (restricción de exclusión) y 7.1.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar los turnos con garantía de no superposición a nivel de base de datos.

ALCANCE
1. Tablas: appointment (cliente, sucursal, oferta, estado, inicio, fin, notas, version), appointment_resource con la restricción
   de exclusión ex_no_overlap (btree_gist) del manual 6.4, appointment_status_log, estados configurables y transiciones
   permitidas por permiso/regla.
2. Caso de uso bookAppointment: en una transacción valida cliente (reglas de crm), oferta, disponibilidad y crea todas las
   filas de ocupación; si una colisiona, falla todo con error de dominio estable AppointmentConflict.
   rescheduleAppointment, cancelAppointment, markStatus (confirmado, asistido, inasistido, cancelado, reprogramado),
   sobreturnos controlados por permiso y regla, registro de tiempos reales (llegada, inicio, fin).
3. Cancelar o reprogramar pone active=false en las ocupaciones y libera el hueco, en la misma transacción.
4. Idempotencia y concurrencia optimista (version) en todos los comandos.
5. Eventos: AppointmentBooked, AppointmentRescheduled, AppointmentCancelled, AppointmentStatusChanged, AppointmentAttended.
6. API /v1/scheduling/appointments; computeFreeSlots ahora descuenta ocupaciones.
7. Auditoría de cada cambio (con motivo en cancelaciones y reprogramaciones).

CRITERIOS DE ACEPTACIÓN
- Prueba de concurrencia: 100 reservas simultáneas al mismo recurso y horario → exactamente una gana.
- Un turno con 3 recursos reserva los 3 o ninguno (atomicidad).
- Propiedades: ninguna secuencia de reservas/cancelaciones deja dos ocupaciones activas solapadas en un recurso.
- Cambios auditados con antes y después. Aislamiento y permisos probados.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.5 — Agenda en pantalla

**Resultado visible local:** agenda por recurso con arrastrar y soltar, vistas día/semana/mes/consolidado y "Mi agenda" para celular.
**Depende de:** 1.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-04 y AGE-08; manual-arquitectura.txt 4.3 y el ADR 005 (decisión de agenda del paso 0.2-A).

OBJETIVO
Construir la agenda como pantalla principal de recepción y profesionales.

ALCANCE
1. Implementar según la decisión del ADR 005 (grilla propia virtualizada con dnd-kit o el componente elegido).
2. Vistas: día, semana, mes; por recurso, profesional o sucursal; comparación de recursos; vista consolidada multi-sucursal
   según permiso.
3. Crear turno desde la grilla (selector de cliente con búsqueda, oferta, recursos), mover y redimensionar con arrastrar y
   soltar con confirmación de conflicto, cambio de estado, cancelación con motivo, sobreturno con permiso.
4. "Mi agenda" optimizada para celular (lista del día y detalle con acciones rápidas).
5. Atajos de teclado, estados con colores y leyenda, filtros por profesional, sala y estado.
6. Actualización casi en tiempo real: suscripción SSE (se completa en 1.6) con invalidación de consultas.
7. Pruebas Playwright: crear, mover, cancelar y detectar conflicto; prueba táctil en viewport móvil.

CRITERIOS DE ACEPTACIÓN
- Carga de un día con 300 turnos y 30 recursos en menos de 800 ms (medición automatizada).
- Arrastrar a un hueco ocupado muestra el conflicto sin romper el estado.
- Usable con teclado y en celular.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.6 — Sala de espera y pantalla de llamado

**Resultado visible local:** registro de llegada, orden de atención y una pantalla pública proyectable que se actualiza sola.
**Depende de:** 1.5.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-09 y AGE-10; manual-arquitectura.txt 4.6 y el ADR 008 (SSE).

OBJETIVO
Implementar la atención presencial en tiempo real.

ALCANCE
1. Tabla checkin (turno, método: manual, QR o autogestión, hora de llegada, hora de llamado, hora de atención).
2. Endpoint SSE /v1/stream por negocio y sucursal alimentado por eventos del outbox mediante LISTEN/NOTIFY entre instancias,
   con Last-Event-ID y reconexión. El cliente invalida consultas ante el evento.
3. Pantalla de sala de espera para recepción: lista ordenada, tiempos de espera, acción "llamar".
4. Pantalla pública de llamado por sucursal (URL con token de solo lectura, proyectable, sin datos sensibles) con
   anonimización configurable del nombre (por ejemplo "Ana P.").
5. QR de llegada por sucursal y autogestión simple desde el celular del cliente.

CRITERIOS DE ACEPTACIÓN
- Un cambio llega a todas las pantallas de la sucursal en menos de 3 segundos con dos instancias de API (prueba).
- La pantalla pública no expone datos fuera del nombre anonimizado y el recurso/sala.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.7 — Registros y fichas ⚠

**Resultado visible local:** constructor de formularios, ficha del cliente con registros versionados, alertas por regla y enmiendas.
**Depende de:** 1.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo REG (REG-01 a REG-08); manual-arquitectura.txt 6.7, 6.9 y el ADR 007 (formularios).
Son datos de salud: PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/records: formularios dinámicos versionados y registros de cliente/sesión.

ALCANCE
1. Tablas: form_template, form_template_version (definición JSON inmutable al publicar), record (versión usada, sujeto,
   respuestas jsonb, estado borrador/firmado/cerrado), record_amendment.
2. Constructor de formularios en pantalla (secciones, tipos de campo, opciones con identificador, validaciones, lógica
   condicional, reglas de alerta) y renderizador; validador generado desde la definición (API y cliente).
3. Registros múltiples por cliente/turno/sesión; cierre y bloqueo; enmiendas que conservan el valor anterior.
4. Alertas por regla visibles en agenda y ficha (por ejemplo "embarazo = sí").
5. Cifrado por campo para texto clínico con cifrado de sobre (clave de datos por negocio protegida por una clave maestra;
   en local, clave maestra desde variable de entorno con interfaz KeyProvider para KMS en producción); los campos cifrados
   se excluyen de búsqueda.
6. Permisos por tipo de registro y relación asistencial; acceso a registros de otro profesional queda en access_log.
7. Zonas anatómicas/áreas de tratamiento como catálogo configurable; primera consulta y consulta médica como tipos de registro.
8. Plantillas semilla del pack Estética: ficha médica, primera consulta, evolución de sesión.
9. Eventos: RecordCreated, RecordClosed, RecordAmended, AlertTriggered.

CRITERIOS DE ACEPTACIÓN
- Un registro antiguo conserva la versión de plantilla con la que se completó; cambiar la plantilla no lo altera.
- Los campos clínicos están cifrados en la base (prueba que lee la tabla cruda); el descifrado requiere el contexto correcto.
- Acceso sin relación asistencial deja registro de acceso con motivo.
- Aislamiento y permisos probados.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.8 — Archivos y fotos ⚠

**Resultado visible local:** subir fotos y documentos a un cliente, con escaneo y galería; descarga solo con enlace firmado.
**Depende de:** 1.7.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo DOC (DOC-01 a DOC-05); manual-arquitectura.txt 4.7 y 6.2 (esquema files).
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/files sobre almacenamiento S3 compatible (MinIO en local).

ALCANCE
1. Puerto StorageProvider con adaptador S3 (MinIO local). Claves tenant/{id}/...; bucket privado.
2. Carga directa con URL firmada de PUT; el registro se crea al confirmar con estado pendiente_de_escaneo.
3. Worker de escaneo: ClamAV (perfil "av" de Compose; sin él, un adaptador simulado que marca "limpio" y registra la
   advertencia), verificación del tipo real, límites de tamaño por plan. Archivo infectado → cuarentena.
4. Descarga solo con URL firmada de vida corta, registrada en file_access_log.
5. Miniaturas y derivados con sharp en el worker; los originales de fotos clínicas son inmutables.
6. Galería por cliente, fecha, zona y sesión con etiquetas; papelera con recuperación y retención; borrado definitivo auditado.
7. Archivos propiedad del negocio (no del usuario). Cuotas por plan con medición de almacenamiento.
8. Pantallas: carga múltiple con progreso, galería, vista de archivo, papelera.

CRITERIOS DE ACEPTACIÓN
- El archivo de prueba EICAR queda en cuarentena (con el perfil av activo).
- Una URL vencida no permite descargar. Subir un ejecutable renombrado como imagen se rechaza.
- Al desactivar al usuario que subió el archivo, el archivo permanece.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.9 — Comunicación base y recordatorios

**Resultado visible local:** confirmaciones y recordatorios de turno visibles en Mailpit y en un simulador de WhatsApp.
**Depende de:** 1.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt COM-01 a COM-07 y AGE-11; manual-arquitectura.txt 7.2 (puertos) y 6.2 (esquema comms).
La integración real con WhatsApp oficial requiere credenciales: aquí se implementa el puerto y adaptadores local y simulado.

OBJETIVO
Implementar la comunicación transaccional con respeto absoluto a preferencias y consentimiento.

ALCANCE
1. Puerto MessagingChannel y EmailProvider. Adaptadores: email por SMTP (Mailpit en local), WhatsApp SIMULADO (guarda el
   mensaje y lo muestra en una pantalla simuladora de bandeja en apps/web /dev/whatsapp, solo en desarrollo) y un esqueleto
   del adaptador de WhatsApp oficial detrás de variables de entorno (sin ejecutarse sin credenciales), con verificación
   de firma de webhooks.
2. Tablas: channel_account (por sucursal o negocio, credenciales cifradas), message_template (por canal, variables, idioma,
   versión, estado de aprobación), message, delivery (enviado, entregado, leído, fallido), preference (opt-in/out por canal y
   finalidad).
3. Plantillas con variables y biblioteca inicial del pack (confirmación, recordatorio 24 h, reprogramación, cancelación).
4. Consumidores de AppointmentBooked y programación de recordatorios (trabajo con pg-boss) con enlaces seguros de confirmar,
   cancelar y reprogramar; un recordatorio se envía una sola vez aunque haya reintentos.
5. Ningún envío ignora preferencias ni el tipo "no contactar" (consulta a crm.canBeContacted).
6. Cuotas de envío por plan, medición y alertas; registro de entrega con reintentos y manejo de fallas.

CRITERIOS DE ACEPTACIÓN
- Crear un turno genera la confirmación visible en Mailpit; el recordatorio aparece a la hora programada (reloj de pruebas).
- Un cliente con opt-out no recibe nada por ese canal (prueba).
- Webhook de estado con firma inválida se rechaza.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.10 — Importación y exportación

**Resultado visible local:** importar 24.000 clientes de prueba desde CSV con reporte de errores y reversión; exportar un negocio completo.
**Depende de:** 1.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt PLT-08 e INT-03; manual-arquitectura.txt paso 1.10.

OBJETIVO
Importador asistido y exportación completa por negocio.

ALCANCE
1. Importador: carga de CSV/Excel, plantillas descargables, mapeo de columnas en pantalla, validación por fila con reporte
   de errores descargable, ensayo en seco, ejecución en lotes en el worker con progreso, reversión completa de una importación.
   Entidades: clientes, catálogo, profesionales. Detección de duplicados contra existentes.
2. Exportación: trabajo que genera, en formatos abiertos (CSV y JSON) y un manifiesto, todos los datos del negocio y sus
   archivos, entregado por URL firmada; accesible por autoservicio con permiso sensible y registrado.
3. Generador de datos para pruebas `pnpm seed:load crm 24000` coherente con el importador.

CRITERIOS DE ACEPTACIÓN
- Importar 24.000 clientes con 2 % de errores informa las filas erróneas y completa el resto; la reversión elimina solo lo
  importado.
- La exportación de un negocio no incluye datos de otro (prueba de aislamiento).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 1.11 — Endurecimiento y datos de demostración masivos (Hito H1)

**Resultado visible local:** una sucursal completa operable con datos realistas y rendimiento medido.
**Depende de:** 1.1 a 1.10.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 7, 8, 10 y paso 1.11; analisis-funcional.txt sección 7 (requisitos transversales).

OBJETIVO
Cerrar la fase 1: rendimiento, seguridad y datos de demostración.

ALCANCE
1. Generador de datos realistas `pnpm seed:demo --clients 24000 --appointments 50000` para el negocio demo (reparte por
   sucursales, profesionales y estados; coherente con las reglas de dominio).
2. Pruebas de carga con k6 (búsqueda de clientes, carga de agenda, reserva concurrente) y reporte con los objetivos de la
   sección 7 del análisis funcional; corregir índices y consultas lentas con EXPLAIN.
3. Revisión de seguridad: lista de control OWASP ASVS nivel 2 aplicable a lo construido; cabeceras de seguridad (CSP, HSTS,
   etc.); escaneo de dependencias e imágenes; revisión de logs sin datos personales.
4. Playwright: flujo completo de recepción (buscar cliente, agendar, registrar llegada, atender, cerrar turno) y del profesional
   (ver agenda móvil, abrir ficha, crear registro).
5. Documentación: docs/runbooks actualizados, docs/eventos.md y docs/permisos.md al día.
6. Actualizar el instalador (scripts/install.*) para cargar el seed demo de la fase 1.

CRITERIOS DE ACEPTACIÓN (HITO H1)
- Búsqueda p95 menor a 300 ms y agenda del día menor a 800 ms con los datos del seed.
- `./scripts/install.sh` instala y deja operable una sucursal con 24.000 clientes y 50.000 turnos.
- Sin hallazgos críticos en la revisión de seguridad.

Seguí el Protocolo de entrega (PE).
```

**Verificación y tag:** `./scripts/install.sh && ./scripts/smoke.sh && pnpm e2e` → `git tag h1`.

---
## 7. Fase 2 · Dinero

> **Meta:** cerrar el día sin planillas paralelas. El libro mayor va primero: todo lo demás (ventas, caja, comisiones, reportes) se apoya en él. **Todos los pasos de esta fase tocan dinero: revisá a mano el plan, las pruebas de propiedades y las migraciones.**

---

### Paso 2.1 — Libro mayor ⚠

**Resultado visible local:** asientos de partida doble inmutables; un comando que verifica invariantes sin diferencias.
**Depende de:** H1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt FIN-01, FIN-02 y FIN-10; manual-arquitectura.txt 6.5 (libro mayor) y paso 2.1. AGENTS.md.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar el núcleo de packages/modules/finance: libro mayor de partida doble, inmutable, con saldos derivados.

ALCANCE
1. Tablas: ledger_account (tipos: cuenta corriente de cliente, caja de sucursal, banco o pasarela, ingresos, ingresos diferidos,
   comisiones, costo financiero, ajustes), journal_entry (id, branch_id, legal_entity_id, kind, source_type, source_id,
   occurred_at, currency, reversal_of, idempotency_key único por negocio, created_by), ledger_line (journal_id, account_id,
   debit, credit en bigint, party_id), balance (saldo derivado actualizado en la misma transacción). ledger_line particionada
   por mes.
2. CONSTRAINT TRIGGER diferido que verifica que, por asiento, la suma de débitos igual la suma de créditos al confirmar.
   Exactamente uno de débito o crédito es positivo por línea.
3. Inmutabilidad: REVOKE UPDATE, DELETE al rol de aplicación y disparador forbid_mutation. Correcciones solo con asiento de
   reversa (reversal_of). Cierre de período (period_close) que rechaza asientos en períodos cerrados.
4. Servicio postJournal(tx, draft) idempotente; servicio reverse(tx, journalId, motivo, permiso).
5. Comando `pnpm finance:check-invariants`: recalcula saldos y compara contra balance; verifica equilibrio de cada asiento,
   y devuelve diferencias. Trabajo programado nocturno que lo ejecuta y emite alerta ante cualquier diferencia.
6. API de consulta de cuenta corriente y saldos por cliente, sucursal y entidad legal. Eventos JournalPosted, JournalReversed.

CRITERIOS DE ACEPTACIÓN
- Pruebas de propiedades (fast-check, 1.000 casos o más): secuencias aleatorias de asientos y reversas dejan todos los asientos
  equilibrados y los saldos iguales a la suma de líneas.
- UPDATE/DELETE de líneas fallan. Un reintento con la misma clave de idempotencia no duplica.
- Un asiento desbalanceado no se puede confirmar. Un período cerrado rechaza nuevos asientos.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.2 — Ventas y presupuestos ⚠

**Resultado visible local:** crear un presupuesto con descuento, convertirlo en venta con prorrateo exacto y ver la cuenta corriente.
**Depende de:** 2.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo VTA (VTA-01 a VTA-07), CAT-06 a CAT-08; manual-arquitectura.txt 6.5 y paso 2.2.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/sales: cotizar, vender y generar cargos en el libro mayor.

ALCANCE
1. Tablas: quote, quote_line, sale, sale_line, discount_line (concepto, motivo, autorización), approval. Estados del presupuesto:
   borrador, enviado, aceptado, convertido, vencido, anulado (nunca se borra).
2. Los precios se congelan (snapshot) al cotizar o vender; un cambio de catálogo no altera ventas existentes. El descuento es
   una línea propia con tope por rol y motivo.
3. Conversión a venta/plan con prorrateo exacto usando kernel.prorate; desconversión controlada con asientos de reversa,
   permiso y motivo. Venta directa en mostrador sin presupuesto.
4. Asesor vendedor y referente/derivador por venta, con reasignación e historial. Sucursal vendedora y ejecutora registradas
   (para atribución, VTA-07).
5. Generación del cargo en la cuenta corriente mediante finance.postJournal desde el consumidor del evento SaleCreated
   (comunicación por eventos, sin acceso a tablas de finance).
6. Catálogo: paquetes cerrados (CAT-06), actualización masiva de precios con previsualización, programación y reversión
   (CAT-07), impuestos por oferta según entidad legal (CAT-08).
7. Pantallas: presupuesto (ítems, descuentos, vigencia), conversión, venta de mostrador, listado con filtros.
8. Eventos: QuoteCreated, QuoteAccepted, SaleCreated, SaleReversed.

CRITERIOS DE ACEPTACIÓN
- Propiedad: para cualquier venta, la suma de los importes prorrateados es igual al total.
- Cambiar el precio en el catálogo no cambia ventas existentes. Un descuento sobre el tope del rol exige aprobación.
- Venta → cargo en cuenta corriente → saldo correcto; desconversión deja saldo en cero con reversa.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.3 — Planes y consumo ⚠

**Resultado visible local:** un plan de sesiones comprado, consumo al marcar asistencia y saldo en tiempo real.
**Depende de:** 2.2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt módulo PLN (PLN-01 a PLN-06); manual-arquitectura.txt 6.6 y paso 2.3. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/plans: derechos de consumo con movimientos de solo inserción.

ALCANCE
1. Tablas: entitlement (unidades, valor unitario, vigencia, sucursales habilitadas), entitlement_movement (otorgamiento,
   consumo, reversa, vencimiento, transferencia; solo inserción), session_record (turno, profesional, sucursal ejecutora,
   zona, insumos), suggested_plan (plan terapéutico sugerido).
2. Consumidor de SaleCreated que otorga el plan. Consumidor de AppointmentAttended que consume una unidad con confirmación;
   idempotente (un mismo turno no consume dos veces).
3. Saldo derivado de movimientos, vencimientos y alertas previas. Reglas de consumo: intervalo mínimo entre sesiones,
   orden, exigir pago o saldo; consumo sin saldo solo con permiso explícito, marcado como excepción.
4. Historial de sesiones por plan con evolución y fotos asociadas (vínculos a records y files).
5. Plan terapéutico sugerido convertible en presupuesto y agenda.
6. Atribución: cada consumo registra sucursal vendedora y ejecutora. Eventos: EntitlementGranted, EntitlementConsumed.
7. Pantallas: plan del cliente con saldo e historial, consumo desde el turno, plan sugerido.

CRITERIOS DE ACEPTACIÓN
- Marcar asistencia dos veces consume una sola unidad. El saldo siempre es igual a la suma de movimientos (propiedad).
- Un plan vendido en la sucursal A se consume en la B si está habilitada; no si no lo está.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.4 — Cobros y caja ⚠

**Resultado visible local:** cobrar una venta con varios medios, abrir y cerrar caja con arqueo.
**Depende de:** 2.2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt FIN-03 a FIN-06 y FIN-09; manual-arquitectura.txt 6.5 y paso 2.4. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Completar finance con cobros, medios de pago y caja por sucursal.

ALCANCE
1. Tablas: payment_method (efectivo, transferencia, débito, crédito con cuotas, QR, cheque, saldo a favor, con costo financiero,
   plazo de acreditación y reglas por sucursal), payment, payment_allocation (imputación a cargos específicos o a cuenta),
   cash_register, cash_shift (apertura, arqueo, cierre, diferencias, retiros y fondos), cash_concept (ingresos y egresos
   no comerciales), receipt.
2. Cobro idempotente: Idempotency-Key obligatoria; un reintento devuelve el cobro existente.
3. Cada cobro genera su asiento (caja contra cuenta corriente) y calcula el costo financiero del medio.
4. Turnos de caja: apertura con fondo, cierre con arqueo por medio de pago y registro de diferencias con motivo.
5. Recibos y órdenes de pago por cliente. Pantallas: cobro rápido desde la venta, caja del día, apertura y cierre, conceptos.
6. Eventos: PaymentReceived, CashShiftOpened, CashShiftClosed.

CRITERIOS DE ACEPTACIÓN
- Doble clic o reintento no duplica el cobro (prueba de concurrencia).
- El arqueo concilia con los cobros del turno; una diferencia exige motivo.
- Un cobro parcial deja saldo pendiente correcto en cuenta corriente.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.5 — Multimoneda, notas de crédito y devoluciones ⚠

**Resultado visible local:** devolver una venta, aplicar saldo a favor y ver importes históricos con la cotización usada.
**Depende de:** 2.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt FIN-07, FIN-08 y VTA-08; manual-arquitectura.txt 6.5 (multimoneda y reversas). PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Agregar monedas con cotización versionada, notas de crédito, anticipos, saldos a favor y devoluciones.

ALCANCE
1. currency y exchange_rate versionada (fuente, vigencia, valor con 8 decimales). Cada asiento guarda la cotización usada.
   Diferencias de cambio.
2. credit_note vinculada a la venta, devoluciones parciales y totales con reversa en el libro; anticipos/señas y saldos a
   favor con su aplicación a cargos futuros.
3. Pantallas: devolución desde la venta, saldo a favor en la ficha, administración de cotizaciones.

CRITERIOS DE ACEPTACIÓN
- Reproducir un importe histórico con su cotización original. Una devolución deja la cuenta corriente coherente.
- Propiedades: venta + devolución total = saldo cero, para cualquier combinación de cobros y monedas.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.6 — Series de turnos, aprobaciones y carteras

**Resultado visible local:** agendar todas las sesiones de un plan de una vez; una anulación de cobro pide aprobación de otra persona.
**Depende de:** 2.3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-12, IAM-09, CLI-12 y ORG-08; manual-arquitectura.txt paso 2.6. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN
(toca permisos sensibles).

OBJETIVO
Series de turnos, aprobación de segunda persona para acciones sensibles, carteras y numeraciones.

ALCANCE
1. scheduling.series: generar N sesiones de un plan respetando disponibilidad y reglas (intervalo mínimo), reprogramación que
   regenera la serie, cancelación parcial. Pantalla de agendar plan completo.
2. iam.approval_request: acciones marcadas como sensibles (anular cobro, descuento sobre umbral, reversar, exportar masivo)
   exigen reautenticación y, según configuración, aprobación de otra persona con permiso; flujo con notificación interna y
   caducidad; todo auditado.
3. Carteras: asignación de clientes a un responsable comercial, reasignación masiva con historial.
4. Numeraciones por sucursal y entidad (org.sequence) usadas por comprobantes, recibos y presupuestos, sin saltos ni duplicados
   bajo concurrencia.

CRITERIOS DE ACEPTACIÓN
- Una serie respeta disponibilidad y se regenera al reprogramar. Sin aprobación, la anulación falla.
- 100 numeraciones concurrentes no repiten ni saltan.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.7 — Reportes base

**Resultado visible local:** reportes de caja y agenda con filtros, consolidado multi-sucursal, exportación y programación.
**Depende de:** 2.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt REP-01 a REP-04 y AUD-05; manual-arquitectura.txt 7.5 y paso 2.7.

OBJETIVO
Implementar reporting con modelos de lectura separados de la operación.

ALCANCE
1. Modelos de lectura (reporting.read_model_*) alimentados por eventos o trabajos incrementales; retraso máximo declarado.
2. Consultas contra el rol app_ro / réplica (en local, mismo servidor con rol de solo lectura) con statement_timeout.
3. Reportes: caja del día/período por medio de pago y sucursal, cobros y deudas, agenda y ocupación, inasistencias.
   Filtros estándar (sucursales, entidad legal, período, profesional, origen), comparativos y consolidado respetando alcance.
4. Exportación CSV/Excel/PDF, programación y envío por email (Mailpit en local).
5. Pantalla de historial de auditoría por entidad (botón "ver historial" en las fichas principales).
6. Permiso propio por reporte.

CRITERIOS DE ACEPTACIÓN
- Los reportes no consultan tablas operativas ni afectan su latencia. El consolidado respeta alcance de sucursal y cartera.
- Los totales de caja coinciden con el libro mayor (prueba cruzada).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 2.8 — Cierre de fase: carga, invariantes y prueba del segundo rubro (Hito H2)

**Resultado visible local:** caja cerrada sin planillas; invariantes sin diferencias; informe de la prueba del segundo rubro.
**Depende de:** 2.1 a 2.7.

**Prompt**

```text
CONTEXTO
Leé manual-arquitectura.txt 10.1, 11.4 y analisis-funcional.txt secciones 4.3 y 4.4.

OBJETIVO
Cerrar la fase 2 con pruebas de carga, invariantes y la validación de generalidad del núcleo.

ALCANCE
1. Pruebas de carga con k6: cobros concurrentes, ventas con prorrateo, cierre de caja; objetivos de latencia del manual.
2. Seed demo ampliado: ventas, planes, cobros y cajas coherentes con el libro mayor.
3. Simulación de dos semanas con trabajo nocturno de invariantes (usar reloj de pruebas) sin diferencias.
4. Prueba del segundo rubro EN PAPEL: documento docs/adr/009-segundo-rubro.md que monta "peluquería" y "gimnasio" sobre el
   núcleo (terminología, roles, catálogo, formularios, plantillas, reglas) y lista exactamente qué requeriría cambiar en el
   núcleo. Si algo requiere tocar el núcleo, proponer la corrección de abstracción.
5. Actualizar instalador y seed (HITO), docs y runbooks.

CRITERIOS DE ACEPTACIÓN (HITO H2)
- Cierre de caja completo en el sistema; invariantes sin diferencias; informe del segundo rubro entregado.
- `./scripts/install.sh && ./scripts/smoke.sh && pnpm e2e` en verde.

Seguí el Protocolo de entrega (PE).
```

**Tag:** `git tag h2`.

---

## 8. Fase 3 · Cobros y cumplimiento

> **Meta:** cobrar online, facturar con validez fiscal y poder responder una inspección. En local todo funciona con **adaptadores simulados**; las integraciones reales se activan con credenciales de prueba mediante variables de entorno.

---

### Paso 3.1 — Pasarela de pagos ⚠

**Resultado visible local:** link de pago simulado que, al "pagarse", concilia el cobro automáticamente.
**Depende de:** H2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt COB-01 a COB-03, INT-04 e INT-05; manual-arquitectura.txt 7.2 y paso 3.1. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Cobros online detrás del puerto PaymentGateway, con simulador local y adaptador de Mercado Pago listo para credenciales de prueba.

ALCANCE
1. Puerto PaymentGateway (createCheckout, parseWebhook con verificación de firma, getPayment, refund) en el módulo payments.
2. Adaptador FAKE (apps/api, solo desarrollo): página de pago simulada con botones "aprobar", "rechazar" y "pendiente",
   que dispara el webhook interno firmado. Adaptador Mercado Pago (packages/adapters/payments-mercadopago) implementado
   según su documentación vigente y activado solo si hay credenciales de sandbox; con pruebas de contrato.
3. Tablas: gateway_account (credenciales cifradas por negocio), checkout, gateway_event (evento crudo guardado).
4. Link o QR de pago desde presupuesto, turno o cuenta corriente, con estados y vencimiento.
5. Webhooks: verificar firma, guardar el evento crudo, responder rápido y procesar de forma asíncrona e idempotente
   (duplicados y desorden no duplican el cobro); conciliación automática que registra el pago en finance.
6. Panel de pagos pendientes y rechazados y panel de estado de integraciones (último éxito, errores, reintentos).
7. Credenciales por negocio cifradas y rotables; nunca en logs.

CRITERIOS DE ACEPTACIÓN
- Webhook duplicado o fuera de orden no duplica el cobro. Firma inválida se rechaza.
- Flujo completo en local con el simulador: link → pago simulado → cobro conciliado → asiento correcto.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.2 — Facturación fiscal ⚠

**Resultado visible local:** comprobante fiscal simulado emitido al cobrar, con reintentos y anulación por nota de crédito.
**Depende de:** 3.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt COB-05 a COB-08; manual-arquitectura.txt 4.1 (excepción fiscal), 7.2 y paso 3.2. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.
La integración real con ARCA requiere certificado y entorno de homologación: aquí se implementa el puerto, un adaptador
simulado completo y se investiga y documenta la vía real.

OBJETIVO
Facturación electrónica como adaptador fiscal por país.

ALCANCE
1. Puerto FiscalProvider (issue, cancelWithCreditNote, status) con idempotencia.
2. Adaptador FAKE que emite comprobantes con CAE simulado, numeración por punto de venta y simulación de fallas
   (timeout, rechazo) para probar reintentos.
3. docs/adr/010-fiscal-arca.md: evaluación de las tres vías (cliente propio en TypeScript, servicio auxiliar, intermediario)
   según la documentación vigente de ARCA, con la recomendación y pasos para homologar. Dejar el adaptador real como
   esqueleto detrás de variables de entorno sin ejecutarse.
4. Tablas: fiscal_account (por entidad legal; certificados cifrados con alerta de vencimiento), fiscal_document, fiscal_attempt.
5. Emisión automática o manual al cobrar según reglas del negocio; estados, reintentos con espera exponencial, PDF y QR.
   Punto de venta por sucursal; sin entidad legal y punto de venta no hay emisión.
6. Una falla de emisión NO bloquea la caja: el comprobante queda pendiente con reintento y alerta.
7. Relación entre comprobantes y asientos; la anulación solo procede por nota de crédito. Libros de ventas básicos (COB-09
   se completa en la fase 4).

CRITERIOS DE ACEPTACIÓN
- Cobrar con falla de emisión simulada deja el comprobante pendiente y lo reintenta hasta emitirse.
- No se puede anular un comprobante sin nota de crédito. Numeración sin saltos por punto de venta.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.3 — Seña y políticas de cancelación

**Resultado visible local:** reservar con seña; cancelar fuera de plazo retiene la seña según política.
**Depende de:** 3.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-13, COB-04 y VTA-09; manual-arquitectura.txt paso 3.3.

OBJETIVO
Seña o depósito, políticas de cancelación e inasistencia y aceptación online del presupuesto.

ALCANCE
1. Políticas por oferta: ventana de cancelación, penalidad, seña requerida, bloqueo tras N inasistencias (configurables).
2. Seña en turnos y presupuestos mediante checkout; aplicación automática a la venta o devolución según política.
3. Envío de presupuesto por email/WhatsApp con enlace de aceptación online (con seña opcional).
4. Pantallas de configuración de políticas y de estado de seña en agenda.

CRITERIOS DE ACEPTACIÓN
- La política se aplica correctamente en los casos límite (justo en la ventana, inasistencia, cancelación por el centro).
- Seña aplicada o devuelta deja el libro mayor coherente.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.4 — Portal del cliente y reserva online ⚠

**Resultado visible local:** `http://demo.localhost:3000/portal` permite reservar, pagar la seña simulada y ver turnos, planes y saldos desde el celular como PWA.
**Depende de:** 3.3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-14 y POR-01 a POR-05; manual-arquitectura.txt paso 3.4. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Portal público y del cliente final con marca del negocio.

ALCANCE
1. Reserva online sobre disponibilidad real (computeFreeSlots), con reglas por servicio, profesional y sucursal, protección
   antiabuso (captcha local simulado, límites de tasa) y pago de seña.
2. Acceso del cliente sin fricción (enlace mágico por email o código) con contraseña y segundo factor opcionales. Identidad
   del cliente separada de usuarios del staff.
3. Mis turnos (reprogramar y cancelar según políticas), mis planes y saldo de sesiones, mis pagos y comprobantes,
   mi cuenta corriente, formularios y consentimientos previos a la visita.
4. PWA por negocio con marca (logo y colores), QR y afiche descargable.
5. El portal solo expone datos del propio cliente y relacionados autorizados.

CRITERIOS DE ACEPTACIÓN
- Reserva concurrente protegida por la restricción de exclusión.
- Prueba de acceso cruzado: un cliente jamás ve datos de otro. El portal es instalable en celular.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.5 — Consentimientos y firma ⚠

**Resultado visible local:** consentimiento firmado en tablet o enlace, con constancia PDF y evidencia.
**Depende de:** 1.7.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt REG-09 a REG-12, DOC-06 y PLN-07; manual-arquitectura.txt paso 3.5. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.
La validez legal de la firma electrónica debe confirmarla un profesional: dejá el diseño listo y marcá los puntos a validar.

OBJETIVO
Consentimientos informados con firma electrónica y evidencia.

ALCANCE
1. consent_template versionada con variables; consent_signature con evidencia (fecha y hora, dispositivo, IP, huella del
   documento, versión de plantilla), firma manuscrita en tablet/celular/enlace, constancia PDF generada en el worker.
2. Autorización de uso de imagen enlazada a las fotos; bloqueo de publicación y de uso en marketing sin autorización vigente.
3. Cuestionario de aptitud previo al servicio con reglas de aceptación o bloqueo por oferta.
4. Plazos de conservación y bloqueo legal por tipo de registro (retention_policy, legal_hold).
5. Plantillas de documentos con variables y historial de emisión (DOC-06). Valorización de consumo devengado (PLN-07).

CRITERIOS DE ACEPTACIÓN
- La constancia conserva el texto exacto y la versión que vio el cliente. Sin autorización vigente se bloquea la publicación.
- Un registro bajo bloqueo legal no se puede suprimir.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.6 — Auditoría completa, privacidad y cierres ⚠

**Resultado visible local:** consola de auditoría, ruptura de vidrio, solicitud de supresión cumplida con constancia y cierre contable de un período.
**Depende de:** 3.5.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AUD-05 a AUD-08, ORG-09, CLI-13, FIN-11, REP-05 y REP-06; manual-arquitectura.txt 6.8, 8.3 y paso 3.6.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN. El cumplimiento legal lo valida un profesional.

OBJETIVO
Cerrar la capa de cumplimiento.

ALCANCE
1. Consola de auditoría por entidad, usuario, período y tipo, exportable, con permiso propio.
2. Ruptura de vidrio: acceso excepcional a registros restringidos con motivo y aviso al responsable.
3. Registro de consentimientos legales y de solicitudes de derechos del titular (acceso, rectificación, supresión) con plazos
   y constancia. Baja lógica, anonimización y supresión conforme a retención y bloqueos legales.
4. Políticas de privacidad y retención por negocio; retención configurable de la bitácora.
5. Cierre contable por período (bloqueo) con ajustes solo en el período abierto.
6. Catálogo de métricas gobernado (definición única por métrica) y fotos de período inmutables para reportes históricos.

CRITERIOS DE ACEPTACIÓN
- Un período cerrado rechaza cambios y su reporte histórico no cambia aunque cambien precios o comisiones.
- Una solicitud de supresión se cumple (o se rechaza con motivo legal) y deja constancia.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 3.7 — Suscripciones del SaaS y cierre de cuenta (Hito H3) ⚠

**Resultado visible local:** ciclo de vida completo del negocio: prueba, plan, mora con degradación, exportación y baja verificable.
**Depende de:** 3.6.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt PLT-09, PLT-10 y FIN-12; manual-arquitectura.txt 5.5 y paso 3.7. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Facturación del propio SaaS y cierre de cuenta.

ALCANCE
1. platform.subscription, invoice_saas, usage_meter: ciclo de facturación, medición de uso, prueba gratuita con datos de
   ejemplo, cobro con el mismo puerto de pasarela (simulado en local), mora con degradación (aviso → solo lectura →
   suspensión) sin borrar datos.
2. Cambio de plan y módulos en caliente con prorrateo de facturación.
3. Cierre de cuenta: exportación completa (reutiliza 1.10), período de gracia, eliminación en lote por tenant_id y de objetos,
   constancia de baja. La bitácora de plataforma conserva el hecho.
4. Conciliación bancaria básica (FIN-12): matching de cobros contra extractos de prueba.
5. Actualizar el instalador y el seed (HITO H3).

CRITERIOS DE ACEPTACIÓN (HITO H3)
- Un negocio moroso pasa a solo lectura sin perder datos y vuelve a activo al pagar.
- La baja elimina datos y archivos del negocio y ningún dato de otros (prueba de aislamiento).
- `./scripts/install.sh && ./scripts/smoke.sh && pnpm e2e` en verde.

Seguí el Protocolo de entrega (PE).
```

**Tag:** `git tag h3`.

---

## 9. Fase 4 · Inteligencia y retención

> **Meta:** decidir con datos y retener sin trabajo manual. Mantené la regla: las cifras las calcula el sistema; la IA solo orquesta.

---

### Paso 4.1 — Rentabilidad y tableros

**Resultado visible local:** tableros por rol y rentabilidad por sesión reproducible contra el libro mayor.
**Depende de:** H3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt REP-07 a REP-09, CAT-09, RRH-02 a RRH-04; manual-arquitectura.txt 7.5 y paso 4.1.

OBJETIVO
Rentabilidad y tableros sobre el catálogo de métricas gobernado.

ALCANCE
1. Costos estándar y recetas de consumo por oferta; categorías profesionales con tarifa versionada; horarios de trabajo y
   ausencias integrados a la disponibilidad; costos de personal.
2. Rentabilidad por sesión, cliente, forma de pago, servicio y sucursal (ingresos − costos directos − comisiones − costo
   financiero) como métricas del catálogo con definición única.
3. Atribución de ingresos por sucursal vendedora y ejecutora, configurable por negocio.
4. Tableros por rol (dueño, gerente, recepción, profesional, comercial) con KPIs configurables y permisos.

CRITERIOS DE ACEPTACIÓN
- La rentabilidad de una sesión se reproduce a mano contra el libro mayor. Cambiar el criterio de atribución cambia el reporte
  y no los datos.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.2 — Segmentos y CRM

**Resultado visible local:** segmentos con conteo en vivo, seguimientos, pipeline de leads, reclamos y encuestas.
**Depende de:** 4.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt RET-01 a RET-08; manual-arquitectura.txt paso 4.2.

OBJETIVO
Implementar packages/modules/retention.

ALCANCE
Segmentos prearmados (con saldo, sin plan en curso, VIP, cumpleaños, inactivos, altas del día) y constructor visual con
condiciones sobre clientes, ventas, agenda y pagos; dinámicos o congelados, con conteo en vivo; seguimientos (tipo,
responsable, vencimiento, resultado, contacto efectivo); pipeline de leads con etapas configurables; reclamos con SLA;
encuestas NPS posteriores al servicio con alerta por nota baja; reglas de reactivación. Respetar alcance de cartera y
sucursal y el tipo "no contactar". Todo contacto queda en la línea de tiempo del cliente.

CRITERIOS DE ACEPTACIÓN
- Los segmentos respetan alcance y "no contactar". Un lead se convierte en cliente conservando origen e historial.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.3 — Automatizaciones, campañas y bandeja

**Resultado visible local:** reglas automáticas, campañas a segmentos y una bandeja unificada de conversaciones (simulada).
**Depende de:** 4.2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt COM-08 a COM-13; manual-arquitectura.txt 7.1 y paso 4.3.

OBJETIVO
Motor de automatizaciones, campañas y bandeja unificada.

ALCANCE
Catálogo completo de eventos automáticos activables por sucursal; constructor de automatizaciones (disparador, condiciones,
acciones, demoras, límite de frecuencia); campañas masivas a segmentos con programación y métricas de entrega, lectura y
conversión; bandeja unificada por cliente con asignación, estados, respuestas rápidas y notas internas (conectada al
simulador de WhatsApp); horarios permitidos y límite de frecuencia; formularios web, páginas de captación y QR que generan leads.

CRITERIOS DE ACEPTACIÓN
- Ninguna automatización viola preferencias ni la frecuencia máxima. Una automatización se ejecuta una vez por evento aunque
  haya reintentos.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.4 — Comisiones y liquidaciones ⚠

**Resultado visible local:** liquidación mensual de comisiones y honorarios con revisión, aprobación y constancia.
**Depende de:** 4.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt CMS-01 a CMS-06, VTA-10 y VTA-11; manual-arquitectura.txt paso 4.4. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Implementar packages/modules/commissions.

ALCANCE
Referentes/derivadores como personas con rol; esquemas de comisión (porcentaje o monto; por oferta, categoría, profesional o
referente; escalonados; sobre cobrado o devengado) con vigencia versionada; cálculo automático por evento (venta, cobro, sesión
realizada) con reversa ante devoluciones; liquidaciones por período (borrador, revisión, aprobación, pago, constancia) con
ajustes manuales con motivo; honorarios de profesionales; reportes de producción; objetivos de venta y sugerencias de venta.

CRITERIOS DE ACEPTACIÓN
- Rige el esquema vigente al momento del hecho y el pasado no se recalcula. Una liquidación aprobada es inmutable.
- Una devolución revierte la comisión correspondiente.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.5 — Promociones, lista de espera y calendarios

**Resultado visible local:** un hueco liberado se ofrece automáticamente a la lista de espera; promociones aplicadas en la venta.
**Depende de:** 4.3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt CAT-10, AGE-15 a AGE-17, VTA-12, VTA-13, PLN-08, PLN-09, FIN-13 a FIN-15, CLI-14; manual-arquitectura.txt paso 4.5.

OBJETIVO
Completar funciones de crecimiento y operación avanzada.

ALCANCE
Motor de promociones y cupones (reglas por fecha, sucursal, segmento, medio de pago, combinación; topes y acumulación);
lista de espera con oferta automática de huecos liberados (con vencimiento y asignación única); sincronización bidireccional
con calendarios externos (iCal; adaptadores Google/Outlook detrás de puerto); avisos al agendar (contraindicaciones,
intervalo mínimo); ventas con tercero pagador; congelamiento, extensión y transferencia de planes; transferencias de fondos
entre cajas; cuentas por cobrar con antigüedad de saldos y recordatorios; exportación contable; grupos familiares.

CRITERIOS DE ACEPTACIÓN
- Un hueco liberado se ofrece a la lista y se asigna una sola vez (concurrencia). Las promociones no se acumulan fuera de sus topes.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.6 — Copiloto de IA ⚠

**Resultado visible local:** preguntar en lenguaje natural por métricas del negocio y recibir cifras calculadas por el sistema con enlace al reporte; dictado a ficha con revisión.
**Depende de:** 4.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt CPL-01 a CPL-07 y REG-13; manual-arquitectura.txt 7.6, 8.1 (inyección de instrucciones) y paso 4.6.
PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN (datos de salud y privacidad).

OBJETIVO
Implementar packages/modules/ai con herramientas cerradas sobre el catálogo de métricas.

ALCANCE
1. Puerto LlmProvider y SpeechToText. Adaptador FAKE determinístico (para pruebas y para usar sin clave) y adaptador real
   configurable por variable de entorno (clave de API) intercambiable por proveedor.
2. Herramientas generadas desde el catálogo de métricas (nombre, parámetros con esquema, permisos). El modelo SOLO elige
   herramienta y filtros; NO genera SQL; el sistema ejecuta con el contexto del usuario (mismo RLS y alcance) y devuelve cifras.
3. Respuesta con la métrica, la consulta y el enlace al reporte. Alertas proactivas por umbral o anomalía.
4. Dictado a ficha: audio → texto → estructura contra el esquema del formulario → borrador con revisión humana obligatoria
   antes de guardar por el comando normal. Priorización de reactivación de clientes.
5. Privacidad: opt-in por negocio, minimización de datos (sin identificadores directos cuando no son necesarios), sin enviar
   datos de salud identificables sin acuerdo; registro de cada llamada y costo; cuotas por negocio.
6. Seguridad: el contenido recuperado es dato, nunca instrucción; ninguna herramienta modifica datos sin confirmación en la
   interfaz. Conjunto de casos de referencia ejecutado en CI.

CRITERIOS DE ACEPTACIÓN
- Las cifras de la respuesta coinciden siempre con el reporte. Un usuario no obtiene datos fuera de su alcance.
- Una instrucción maliciosa insertada en un campo de texto no cambia el comportamiento (prueba de inyección).
- El modelo nunca recibe más datos personales que los mínimos necesarios.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.7 — Portal ampliado y acceso

**Resultado visible local:** modo kiosco en tablet, check-in, notificaciones push e inicio de sesión único (con proveedor OIDC local).
**Depende de:** 3.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt POR-06 a POR-08, IAM-10, IAM-11 y PLT-11; manual-arquitectura.txt paso 4.7.

OBJETIVO
Completar la experiencia del cliente y el acceso empresarial.

ALCANCE
Check-in por QR o geolocalización; notificaciones push (Web Push con claves VAPID locales); modo kiosco en tablet para
recepción y sala de espera (check-in y firma, sin acceso al resto del sistema); inicio de sesión único OIDC (Google y
Microsoft por variables de entorno; en local probar con un proveedor OIDC de desarrollo en un contenedor opcional); revisión
periódica de accesos (usuarios inactivos, permisos excesivos, perfiles duplicados); comunicados de producto dentro de la aplicación.

CRITERIOS DE ACEPTACIÓN
- El kiosco no permite navegar fuera de sus pantallas. SSO crea o vincula usuarios respetando roles por sucursal.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 4.8 — Pack de un segundo rubro (Hito H4)

**Resultado visible local:** un negocio "peluquería" (o el rubro elegido) funcionando con el mismo núcleo, solo con contenido y configuración.
**Depende de:** 4.1 a 4.7.

**Prompt**

```text
CONTEXTO
Leé el ADR 009 (segundo rubro en papel) y analisis-funcional.txt sección 4.

OBJETIVO
Demostrar que el núcleo es genérico implementando un segundo pack sin cambiar el núcleo.

ALCANCE
1. packages/packs/<segundo-rubro> con terminología, roles, catálogo, formularios, plantillas, reglas de automatización y
   reportes propios del rubro elegido en el ADR 009.
2. Opción de pack en el asistente de alta y en el seed (`pnpm db:seed --pack <rubro>`).
3. Prueba automática: crear un negocio con el segundo pack, agendar, vender, cobrar y cerrar caja de punta a punta.
4. Registro de cualquier cambio requerido en el núcleo: si hubo alguno, justificar y corregir la abstracción (nota de decisión).
5. Actualizar instalador y seed (HITO H4).

CRITERIOS DE ACEPTACIÓN (HITO H4)
- Cero cambios al núcleo para montar el segundo rubro; si hubo, quedan documentados y probados con ambos packs.
- `./scripts/install.sh && ./scripts/smoke.sh && pnpm e2e` en verde con ambos packs.

Seguí el Protocolo de entrega (PE).
```

**Tag:** `git tag h4`.

---

## 10. Fase 5 · Expansión

---

### Paso 5.1 — Inventario

**Resultado visible local:** stock por sucursal con movimientos, transferencias, consumo automático por servicio y alertas de vencimiento.
**Depende de:** H4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt INV-01 a INV-09; manual-arquitectura.txt 6.2 (esquema inventory) y paso 5.1.

OBJETIVO
Implementar packages/modules/inventory.

ALCANCE
Insumos y productos con SKU, unidad, lote, vencimiento y ubicación; stock por sucursal derivado de movimientos de solo inserción
(ingreso, retiro, ajuste, merma, transferencia en tránsito con doble registro); consumo automático por servicio realizado
según la receta de consumo; mínimos y máximos con alertas y sugerencia de reposición; proveedores, órdenes de compra,
recepción y costos (promedio o PEPS); alertas de vencimiento y bloqueo de lotes vencidos; inventario físico con diferencias
y ajuste autorizado; valorización; boxes y cabinas como unidades de uso facturables.

CRITERIOS DE ACEPTACIÓN
- El stock siempre es igual a la suma de movimientos (propiedad). Una transferencia genera salida y entrada vinculadas.
- Un lote vencido no se puede consumir.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 5.2 — Fidelización, membresías y cobro recurrente ⚠

**Resultado visible local:** membresías con cobro periódico simulado, puntos, referidos y gift cards.
**Depende de:** 5.1.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt RET-09 a RET-11, PLN-10 y COB-10; manual-arquitectura.txt paso 5.2. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Retención avanzada y cobros recurrentes.

ALCANCE
Programa de puntos configurable (acumulación, canje, vencimiento, niveles) con movimientos de solo inserción; referidos con
código o enlace y atribución; gift cards, vouchers y créditos prepagos contra el libro mayor; membresías recurrentes con
topes y beneficios; cobro recurrente tokenizado detrás del puerto PaymentGateway (simulado en local), con reintentos y
manejo de tarjetas vencidas.

CRITERIOS DE ACEPTACIÓN
- El cobro recurrente es idempotente por período. Los puntos son reversibles. Un voucher no se usa dos veces (concurrencia).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 5.3 — API pública, webhooks y adaptadores ⚠

**Resultado visible local:** documentación OpenAPI navegable, tokens por alcance y webhooks firmados con panel de entregas.
**Depende de:** 5.2.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt INT-06 a INT-09 y PLT-12; manual-arquitectura.txt 7.2, 8.1 (SSRF) y paso 5.3. PRESENTÁ EL PLAN Y ESPERÁ MI APROBACIÓN.

OBJETIVO
Abrir la plataforma a integraciones de terceros.

ALCANCE
API pública versionada /v1 con tokens por alcance (permisos acotados), límites de tasa y registro de uso, documentación
OpenAPI navegable y colección de ejemplos; webhooks salientes por evento con firma HMAC, reintentos con espera exponencial y
panel de entregas; cliente de salida con lista de destinos permitidos y bloqueo de direcciones privadas (SSRF); directorio de
integraciones activables por negocio; adaptadores por país como paquetes instalables; entorno sandbox por negocio.
Política de compatibilidad: 12 meses.

CRITERIOS DE ACEPTACIÓN
- Un token con alcance limitado no puede acceder fuera de él. Un webhook a una dirección interna se bloquea.
- El contrato público no cambia sin versionar (comparación de OpenAPI en CI).

Seguí el Protocolo de entrega (PE).
```

---

### Paso 5.4 — App móvil y tolerancia a cortes

**Resultado visible local:** app para profesionales y clientes sobre la misma API; consulta de agenda y ficha sin conexión con cola de cambios.
**Depende de:** 5.3.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt POR-09, POR-10, AGE-18 y sección 7 (tolerancia a cortes); manual-arquitectura.txt paso 5.4.

OBJETIVO
App móvil y modo con tolerancia a cortes de conectividad.

ALCANCE
App nativa con Expo/React Native (o Capacitor sobre la PWA, justificar la elección en un ADR) que reutiliza el cliente API
generado; ingreso con segundo factor, "Mi agenda", ficha del cliente y registro de sesión. Modo sin conexión: lectura de agenda
y ficha desde caché cifrada, cola de cambios con Idempotency-Key y resolución de conflictos por versión. Derechos del titular
desde el portal: descarga de datos, rectificación y baja. Guía para ejecutar la app en simulador local contra la API local.

CRITERIOS DE ACEPTACIÓN
- Cambios hechos sin conexión se sincronizan sin duplicar ni perder. Un conflicto se resuelve mostrando ambas versiones.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 5.5 — Turnos grupales y personal ampliado

**Resultado visible local:** clases con cupo, fichaje y documentos del personal.
**Depende de:** 5.4.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt AGE-18, RRH-05, RRH-06 y CMS-07; manual-arquitectura.txt 6.4 (recursos con capacidad).

OBJETIVO
Completar agenda grupal y gestión de personal.

ALCANCE
Turnos grupales con cupo y listas de asistencia (class_session con control de capacidad bajo concurrencia); fichaje de entrada
y salida (web, móvil o QR de sucursal, con geocerca opcional); documentos del personal con alertas de vencimiento; disputas
y reclamos de comisiones con trazabilidad.

CRITERIOS DE ACEPTACIÓN
- El cupo nunca se excede bajo reservas concurrentes (prueba). El fichaje no admite duplicados por intervalo.

Seguí el Protocolo de entrega (PE).
```

---

### Paso 5.6 — Constructor de reportes y seguridad avanzada (Hito H5)

**Resultado visible local:** producto completo: constructor de reportes, alertas de anomalías y restricciones de acceso.
**Depende de:** 5.5.

**Prompt**

```text
CONTEXTO
Leé analisis-funcional.txt REP-10, REP-11, AUD-09, IAM-12, ORG-10, CPL-08; manual-arquitectura.txt paso 5.6.

OBJETIVO
Cerrar el producto.

ALCANCE
Constructor de reportes sobre modelos de lectura gobernados con vistas guardadas y compartidas (respeta alcance y permisos del
usuario que ejecuta); reportes de rubro como packs; alertas de comportamiento anómalo (descargas masivas, accesos fuera de
horario, anulaciones frecuentes); restricción de acceso por IP y horario para perfiles administrativos; grupos o regiones de
sucursales para reportes y permisos; resúmenes de IA con fuentes citadas. Revisión final: ejecutar toda la suite
(`pnpm verify`, `pnpm test:isolation`, `pnpm e2e`, carga con k6), prueba de penetración interna con la lista ASVS, y actualizar
instalador, seed, README, INSTALACION.md y runbooks.

CRITERIOS DE ACEPTACIÓN (HITO H5)
- Todas las suites en verde; la instalación local deja el producto completo operativo con ambos packs.
- Sin hallazgos críticos abiertos.

Seguí el Protocolo de entrega (PE).
```

**Tag:** `git tag h5` y `git tag v1.0.0`.

---

## 11. Pasos opcionales

### 11.1 Lanzador de escritorio (opcional)

Si querés un **ejecutable de escritorio** que arranque el sistema con doble clic (sin usar la terminal), agregalo **después del hito H0** o cuando quieras distribuir a usuarios no técnicos. Es un envoltorio fino: el producto sigue siendo la aplicación web y los contenedores.

```text
CONTEXTO
Leé docs/INSTALACION.md y los scripts de scripts/ del paso 0.13.

OBJETIVO
Un lanzador de escritorio (Electron o Tauri; elegí y justificá en un ADR, prefiriendo el de menor peso) que NO reimplemente
lógica: solo gestiona el ciclo de vida local.

ALCANCE
1. Aplicación de bandeja del sistema con: "Iniciar", "Detener", "Abrir aplicación", "Ver registros", "Actualizar", "Salir".
2. Al iniciar: verifica Docker, ejecuta scripts/start.* y espera /health/ready; muestra el estado; abre
   http://demo.localhost:3000 en el navegador o en una ventana propia.
3. Primera ejecución: asistente que llama a scripts/install.*; muestra progreso y errores en lenguaje claro
   (por ejemplo "Docker no está iniciado").
4. Empaquetado: instaladores para Windows (.exe/.msi), macOS (.dmg) y Linux (.AppImage/.deb) con electron-builder o tauri build,
   firma de código como paso documentado (certificados propios del equipo).
5. Actualización: comprueba nueva versión de imágenes con confirmación del usuario.
6. Sin lógica de negocio ni acceso directo a la base de datos.

CRITERIOS DE ACEPTACIÓN
- Instalar el paquete, abrir el lanzador y llegar al login sin escribir comandos.
- Cerrar el lanzador detiene los servicios de forma limpia (o los deja corriendo según opción elegida).

Seguí el Protocolo de entrega (PE).
```

### 11.2 Despliegue en la nube (opcional, fuera del alcance "local")

```text
CONTEXTO
Leé manual-arquitectura.txt secciones 9 y 10.3 y el ADR de proveedor de nube (decisión T2).

OBJETIVO
Infraestructura como código para staging y producción, sin tocar el código de la aplicación.

ALCANCE
infra/ con Terraform u OpenTofu: red privada, PostgreSQL administrado con Multi-AZ y recuperación a un punto en el tiempo,
bucket privado con cifrado y versionado, KMS y gestor de secretos, contenedores (web, api, worker), balanceador, CDN y WAF,
observabilidad, alertas y presupuesto de costos; pipeline de despliegue progresivo con aprobación manual a producción y
retroceso automático; migraciones con el rol migrator antes del despliegue; runbooks de restauración.
No ejecutar `apply` contra ninguna cuenta real: dejar planes revisables y documentación de credenciales.

CRITERIOS DE ACEPTACIÓN
- `terraform validate` y `plan` sin errores contra una cuenta de prueba; ningún secreto en el repositorio.

Seguí el Protocolo de entrega (PE).
```

---

## 12. Prompts de apoyo

### 12.1 Prompt de reanudación (nueva sesión sobre un paso en curso)

```text
Estoy retomando el paso <ID y nombre> en la rama <rama>. Leé AGENTS.md, docs/specs/<paso>.md (si existe) y el diff de
la rama contra main (`git diff main...HEAD --stat`). Resumime: qué está hecho, qué falta según los criterios de aceptación del
paso, y qué pruebas fallan hoy (`pnpm verify`). No cambies nada todavía; proponé el plan para terminar.
```

### 12.2 Prompt de depuración

```text
Falla esto: <comando y salida completa del error>.
Contexto: paso <ID>. Antes de tocar código: (1) formulá hipótesis ordenadas por probabilidad, (2) indicá cómo verificar cada una
con un comando o una prueba mínima, (3) ejecutá la verificación. Corregí la causa raíz, no el síntoma; agregá una prueba que
falle sin la corrección. No debilites reglas de AGENTS.md (aislamiento, dinero, auditoría) para hacer pasar una prueba.
```

### 12.3 Prompt de revisión de cambios (antes de fusionar)

```text
Actuá como revisor de seguridad y arquitectura del cambio en esta rama contra main. Revisá y reportá hallazgos con severidad:
1) aislamiento multi-negocio (tablas sin RLS, consultas sin contexto, claves foráneas sin tenant_id); 2) permisos y alcance por
endpoint; 3) dinero (flotantes, redondeos, escrituras no idempotentes, mutaciones del libro); 4) auditoría y eventos faltantes;
5) violaciones de bordes entre módulos; 6) datos personales en logs; 7) migraciones peligrosas (bloqueos, cambios destructivos);
8) texto de rubro en el núcleo; 9) cobertura de pruebas de los criterios de aceptación. No modifiques código: devolvé la lista.
```

### 12.4 Prompt cuando el agente se desvía

```text
Frená. Te desviaste del alcance del paso <ID>. Revertí los cambios fuera de alcance con git (sin tocar lo que sí corresponde),
anotá en docs/pendientes.md lo que quisiste hacer, y volvé a los criterios de aceptación del paso. Confirmame qué archivos
quedaron modificados y por qué cada uno pertenece al alcance.
```

### 12.5 Prompt de cierre de hito (usar al final de cada fase)

```text
Estamos cerrando el hito <H0|H1|H2|H3|H4|H5>. Objetivo: que el sistema quede instalable y ejecutable de punta a punta en local.
1. Actualizá el seed de demostración con los datos de la fase (coherentes con las reglas de dominio).
2. Actualizá scripts/install.*, scripts/update.* y docker-compose.local.yml si cambiaron servicios, variables o migraciones.
3. Ampliá scripts/smoke.sh con las comprobaciones de lo nuevo en la fase.
4. Actualizá docs/INSTALACION.md, README, docs/eventos.md, docs/permisos.md y los runbooks.
5. En una carpeta limpia (sin node_modules ni volúmenes), ejecutá: ./scripts/install.sh && ./scripts/smoke.sh, luego pnpm verify,
   pnpm test:isolation y pnpm e2e. Reportá resultados reales, no supuestos.
6. Entregá la lista de lo que un usuario puede hacer hoy en el sistema, con las URLs y usuarios de demostración.
```

### 12.6 Prompt para generar la especificación de un paso (opcional, antes de implementar)

```text
Escribí docs/specs/<paso>.md para el paso <ID y nombre> a partir de los documentos fuente: requisitos con sus IDs, reglas de
negocio, contratos (esquemas Zod, permisos, eventos que emite y consume, errores esperados), tablas y migraciones previstas,
casos de aceptación redactados como pruebas, fuera de alcance y preguntas abiertas. No escribas código. Esperá mi aprobación.
```

---

## 13. Checklist final

Marcá cada punto con evidencia real (comando ejecutado o captura).

**Instalación y ejecución**
- [ ] `./scripts/install.sh` (o `install.ps1`) en una máquina limpia deja todo funcionando sin pasos manuales.
- [ ] `./scripts/smoke.sh` pasa. Los datos persisten tras `stop` y `start`.
- [ ] `http://admin.localhost:3000` (operadores) y `http://demo.localhost:3000` (negocio) responden.
- [ ] La PWA se instala desde el navegador y en el celular (misma red, HTTPS local opcional).
- [ ] Mailpit (`:8025`) recibe invitaciones, recordatorios y reportes; MinIO (`:9001`) contiene los archivos.

**Calidad**
- [ ] `pnpm verify`, `pnpm test:isolation`, `pnpm e2e` en verde.
- [ ] Búsqueda de clientes p95 menor a 300 ms y agenda del día menor a 800 ms con el seed demo.
- [ ] `pnpm finance:check-invariants` sin diferencias; `pnpm audit:verify demo` sin filas alteradas.
- [ ] Ninguna tabla de negocio sin RLS forzada (`check-rls` en verde).

**Funcionalidad de punta a punta (con el negocio demo)**
- [ ] Alta de negocio por asistente con pack Estética en menos de 15 minutos.
- [ ] Cliente → turno con varios recursos → llegada → atención → registro de sesión → consumo de plan.
- [ ] Presupuesto con descuento → venta con prorrateo → cobro con varios medios → cierre de caja con arqueo.
- [ ] Link de pago simulado → conciliación → comprobante fiscal simulado.
- [ ] Reserva online con seña desde el portal → recordatorio → asistencia.
- [ ] Consentimiento firmado con constancia; ruptura de vidrio auditada.
- [ ] Comisión calculada y liquidada; rentabilidad por sesión reproducible.
- [ ] Segundo rubro operando sobre el mismo núcleo.
- [ ] Exportación completa y baja de un negocio sin afectar a otro.

**Antes de producción real (fuera del alcance local)**
- [ ] Revisión legal de privacidad, firma electrónica, retención y transferencias internacionales.
- [ ] Prueba de penetración externa. Credenciales reales de pasarela, fiscal, WhatsApp y proveedor de IA probadas en sandbox.
- [ ] Infraestructura en la nube (paso 11.2), restauración ensayada y alertas operativas.

---

## 14. Solución de problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| `demo.localhost` no abre | El navegador o el sistema no resuelve `*.localhost` | Agregar la entrada al archivo `hosts` o usar `X-Tenant` en desarrollo |
| `port is already allocated` | Otro servicio usa 3000, 4000 o 5432 | Cambiar el puerto en `.env` o detener el otro servicio |
| `password authentication failed` | `.env` distinto del volumen de Postgres ya creado | `pnpm infra:reset` (borra datos locales) |
| `permission denied for schema` | Faltan `GRANT` del rol de aplicación en una migración nueva | Corregir la migración nueva y agregar el permiso por esquema |
| Una consulta no devuelve filas | Falta contexto de negocio en la transacción | Usar `withTenantTx`; verificar `app.tenant_id` |
| `pnpm verify` falla en `check-rls` | Tabla nueva sin RLS o sin clave compuesta | Crearla con `defineTenantTable` |
| `check:boundaries` falla | Importación entre módulos fuera de `index.ts` | Exponer el servicio por la API pública del módulo |
| Migración rechazada por bloqueo | Operación que toma bloqueos largos | Patrón ampliar–migrar–contraer; índices `CONCURRENTLY` |
| Docker se queda sin memoria | Muchos perfiles activos | Apagar `av`, `obs`, `pool`; asignar más RAM a Docker |
| El agente cambia reglas para pasar una prueba | Desvío de alcance | Usar el prompt 12.4 y rechazar el cambio |
| Eventos no se procesan | Worker detenido o cola con errores | Revisar logs del worker, la cola de errores y `events.outbox_event` pendientes |
| PWA no se puede instalar | Falta HTTPS fuera de `localhost` | Usar `localhost`/`*.localhost` o HTTPS local con mkcert |

---

*Fin del documento. Orden de trabajo: secciones 1–3 una vez; luego pasos 0.0 → 5.6 en orden, con un hito ejecutable al cerrar cada fase.*
