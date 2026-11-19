# AUREA — Manual de arquitectura v1.0

| Campo | Valor |
|---|---|
| Versión | 1.0 — borrador para revisión de Pablo |
| Fecha | Noviembre 2026 |
| Autor | ARBET |
| Origen | Destilado del *Flujo de codificación* y de las *Decisiones fundacionales* |
| Autoridad | **Pablo Rizzo es el dueño técnico**: este documento propone y él decide |

## Cómo leerlo

Los prompts del flujo citan secciones por número. Este documento respeta esa numeración.
Si una sección no existe acá, el paso correspondiente no se ejecuta: se pregunta.

---

# 1. Contexto y principios

## 1.1 El sistema

Plataforma SaaS modular, multi-negocio y multi-sucursal. Núcleo agnóstico del rubro con packs por
vertical; el primero es estética. Mercado inicial: Argentina.

## 1.2 Restricciones que mandan

| Restricción | Consecuencia |
|---|---|
| Datos de salud | régimen legal agravado: cifrado, minimización, auditoría de accesos |
| Facturación fiscal argentina | el comprobante es un hecho externo con estado propio |
| Equipo chico | simplicidad operativa por encima de elegancia arquitectónica |
| Se construye y prueba **local** | todo servicio externo tiene adaptador simulado |
| Escala 100 → 1.000 negocios | una base compartida, no una por cliente |

## 1.3 Principios

1. **Contrato primero**: esquemas y criterios de aceptación antes que implementación.
2. **El dominio no conoce frameworks**: sin ORM, HTTP ni React en `domain/`.
3. **Una sola puerta por módulo**: se importa el `index.ts`, nunca archivos internos.
4. **Proveedores detrás de puertos**: pagos, fiscal, mensajería y modelos de IA se consumen por
   interfaz propia; en desarrollo, adaptador simulado.
5. **Medir antes de optimizar**: sin número, no hay decisión de rendimiento.
6. **Simplicidad deliberada**: monolito modular, una base, colas sobre la base.
7. **Los invariantes se prueban**: lo que no se verifica en CI se rompe.

---

# 2. Visión general

## 2.1 Forma

**Monolito modular** con tres artefactos desplegables y módulos aislados por fronteras verificadas.

```
apps/web      → interfaz. Cero lógica de negocio.
apps/api      → HTTP, contratos, autenticación, orquestación.
apps/worker   → consumidores de eventos, trabajos programados, integraciones.

packages/kernel      → primitivas: dinero, prorrateo, tiempo, IDs, resultados.
packages/contracts   → esquemas y tipos compartidos, OpenAPI.
packages/ui          → componentes de interfaz.
packages/testing     → utilidades de prueba, generadores, fixtures.
packages/modules/*   → un paquete por módulo de negocio.
packages/packs/*     → packs de vertical (estética).
packages/adapters    → implementaciones de puertos externos.
tools/, infra/, docs/
```

## 2.2 Capas dentro de cada módulo

```
domain/          reglas e invariantes. TypeScript puro. Sin dependencias externas.
application/     casos de uso. Orquesta dominio y puertos. Sin HTTP ni SQL.
infrastructure/  repositorios, adaptadores, migraciones.
interface/       rutas, esquemas de entrada y salida.
index.ts         única superficie pública del módulo.
```

## 2.3 Reglas de dependencia

- Un módulo importa a otro **solo** por su `index.ts`.
- `domain/` y `application/` no importan Drizzle, Fastify ni Next.
- Sin ciclos entre módulos.
- Se verifica con `dependency-cruiser` en `pnpm check:boundaries`; una violación rompe el build.
- La comunicación entre módulos es por **eventos** o por servicios expuestos, nunca por acceso
  directo a tablas ajenas.

## 2.4 Aplicaciones

| App | Responsabilidad | No hace |
|---|---|---|
| `web` | render, navegación, accesibilidad | cálculos, validaciones de negocio |
| `api` | contratos, permisos, transacciones | lógica de presentación |
| `worker` | eventos, reintentos, programados | atender peticiones de usuario |

---

# 3. Repositorio y herramientas

## 3.1 Herramientas

| Herramienta | Uso |
|---|---|
| pnpm workspaces + Turborepo | monorepo y caché de tareas |
| TypeScript estricto | todo el código; `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` |
| Biome | formato y reglas |
| Vitest | pruebas unitarias y de integración |
| fast-check | propiedades e invariantes |
| Playwright | extremo a extremo |
| dependency-cruiser | fronteras entre módulos |
| Drizzle | acceso a datos y migraciones |
| Fastify + Zod | API y contratos |
| Next.js | interfaz |

Versiones **fijadas** (sin `^` ni `~`). Un paquete nuevo requiere justificación en el PR.

## 3.2 Servicios locales

`docker-compose.yml` con:

| Servicio | Puerto | Nota |
|---|---|---|
| PostgreSQL | 5432 | extensiones `btree_gist`, `pg_trgm`, `unaccent`, `pgcrypto` |
| MinIO | 9000 / 9001 | bucket `aurea-files` |
| Mailpit | 1025 / 8025 | correo de prueba |
| PgBouncer | 6432 | perfil opcional `pool` |
| ClamAV | — | perfil opcional `av` |

Aplicación: 3000 (web), 4000 (api). Subdominios `*.localhost` para multi-negocio en local.

## 3.3 Comandos

| Comando | Qué hace |
|---|---|
| `pnpm infra:up` / `down` / `reset` | servicios locales |
| `pnpm dev` | web + api + worker |
| `pnpm verify` | tipos, lint, fronteras, pruebas, `check-rls`, `check-authz` |
| `pnpm test:isolation` | suite de aislamiento entre negocios |
| `pnpm e2e` | flujos críticos |
| `pnpm db:migrate` / `db:seed` | migraciones y datos de demostración |
| `pnpm finance:check-invariants` | verifica saldos y equilibrio contable |

## 3.4 Roles de base de datos

| Rol | Poder | Por qué |
|---|---|---|
| `migrator` | propietario de esquemas | solo migraciones |
| `app_rw` | lectura/escritura, **sin** `BYPASSRLS`, **sin** ser dueño | garantiza que RLS se aplique |
| `app_ro` | solo lectura | reportes y consultas pesadas |
| `platform_admin` | operación de plataforma | tareas administrativas acotadas |

La aplicación **nunca** conecta como superusuario.

---

# 4. Datos y multi-tenencia

## 4.1 Reglas estructurales

1. Toda tabla de negocio lleva `tenant_id`, `NOT NULL`, y clave primaria compuesta
   `(tenant_id, id)`.
2. Toda tabla de negocio tiene **RLS habilitada y forzada**.
3. La sesión declara el negocio con `SET LOCAL app.tenant_id` dentro de la transacción.
4. El helper `defineTenantTable()` genera tabla, política y pruebas; usarlo es obligatorio.
5. `withTenantTx()` es el único modo de abrir transacción con contexto de negocio.
6. `check-rls` falla el build si una tabla de negocio no cumple.

## 4.2 Forma de los datos

| Tema | Decisión |
|---|---|
| Identificadores | **UUIDv7** en todas las entidades; nunca secuenciales expuestos |
| Instantes | `timestamptz` en UTC |
| Fechas de negocio | campo propio, en la zona de la sucursal |
| Zona horaria | IANA por sucursal, nunca fija en el código |
| Particionado | `ledger_line` por mes; auditoría por mes |
| Índices | `(tenant_id, <filtro>)` en toda consulta de listado |
| Búsqueda | `pg_trgm` + índice GIN; filtros siempre en servidor |

## 4.3 Alcance de datos

Tres niveles, aplicados en la capa de acceso y no en la interfaz:

```
negocio (tenant) → sucursal → cartera (responsable comercial)
```

El alcance efectivo es la intersección de los permisos del usuario con el ámbito del recurso.

## 4.4 Migraciones

- SQL escrito y **revisado por una persona**; ninguna migración se edita una vez aplicada.
- Patrón **ampliar → migrar → contraer** para cambios incompatibles.
- Índices grandes con `CONCURRENTLY`.
- Toda migración declara su reversión o justifica por qué no la tiene.

---

# 5. Contratos, eventos y consistencia

## 5.1 Contratos

- Zod para entrada y salida; **OpenAPI 3.1 generado**, no escrito a mano.
- Errores en formato **problem+json**, con código estable y mensaje para el usuario.
- Listados: **paginación por cursor**, nunca `offset` en tablas grandes.
- Toda escritura acepta **clave de idempotencia**: misma clave y misma huella devuelven la misma
  respuesta; misma clave con huella distinta devuelve `422`.
- El contrato se valida en CI: un cambio incompatible sin versión nueva rompe el build.

## 5.2 Eventos y outbox

- Cada cambio relevante escribe en `events.outbox_event` **dentro de la misma transacción** que el
  cambio. Si la transacción falla, el evento no existe.
- El worker toma eventos con bloqueo, los procesa y marca; reintentos con retroceso exponencial y
  cola de fallidos visible.
- Los consumidores son **idempotentes**: guardan el `event_id` procesado.
- Catálogo de eventos en `docs/eventos.md`, actualizado en el mismo commit.

## 5.3 Consistencia

- El sistema es **consistente dentro de una transacción** y **eventualmente consistente entre
  módulos**.
- Regla: nada que el usuario necesite ver inmediatamente puede depender de un evento.
- Ningún módulo lee tablas de otro: si necesita un dato, lo recibe por evento o por servicio.

---

# 6. Dinero

## 6.1 Representación

- Enteros en la unidad menor (`bigint`), con moneda ISO 4217 explícita.
- Prohibido el punto flotante en cualquier cálculo monetario.
- Una sola función de redondeo, en el kernel.

## 6.2 Prorrateo

Reparto de un total entre varios conceptos por **método del mayor resto**:

1. Se calcula la parte proporcional entera de cada concepto.
2. El remanente de unidades se asigna en orden de mayor resto.
3. La suma de las partes es **exactamente** el total.

Se prueba con propiedades: mil combinaciones aleatorias, sin diferencias.

## 6.3 Reglas de negocio del dinero

| Regla | Detalle |
|---|---|
| Precio congelado | la línea de venta guarda el precio aplicado |
| Descuento como línea | concepto y motivo obligatorios; tope por rol |
| Conversión reversible | reversa con asiento contrario, nunca edición |
| Multimoneda | el movimiento guarda la cotización usada |
| Cierre de período | un período cerrado rechaza asientos nuevos |

## 6.4 Cuentas y asientos

Tipos de cuenta: cuenta corriente de cliente, caja de sucursal, banco o pasarela, ingresos,
ingresos diferidos, comisiones, costo financiero, ajustes.

`journal_entry` incluye `kind`, `source_type`, `source_id`, `occurred_at`, `currency`,
`reversal_of` y `idempotency_key` único por negocio. `ledger_line` guarda débito y crédito con
exactamente uno positivo por línea.

## 6.5 Libro mayor

**Inmutabilidad**: `REVOKE UPDATE, DELETE` al rol de aplicación más disparador `forbid_mutation`.
Corrección solo por asiento de reversa que referencia al original.

**Equilibrio**: restricción diferida que, al confirmar el asiento, verifica que la suma de débitos
iguale la suma de créditos. Un asiento desbalanceado no se puede confirmar.

**Saldos**: `balance` se actualiza en la misma transacción del asiento. El saldo **siempre** puede
recalcularse desde las líneas y ambos deben coincidir.

**Verificación**: `pnpm finance:check-invariants` recalcula todos los saldos, verifica el equilibrio
de cada asiento y devuelve las diferencias. Corre programado cada noche y alerta ante cualquier
discrepancia.

**Caja**: apertura por sucursal y moneda; cierre con arqueo, diferencia y motivo; caja cerrada no
admite movimientos; reapertura con permiso y auditoría.

---

# 7. Inteligencia artificial

## 7.1 Principio rector

**El modelo orquesta; el sistema calcula.** Ninguna cifra nace de un modelo.

## 7.2 Catálogo de métricas

Cada métrica declara: nombre, descripción, parámetros tipados, permiso requerido y la consulta que
la resuelve. Es la única fuente de verdad numérica para reportes y copiloto.

## 7.3 Herramientas

- Las herramientas se generan desde el catálogo.
- El modelo elige herramienta y filtros; **no genera SQL**.
- El sistema ejecuta con la identidad y el alcance del usuario, aplicando RLS.
- La respuesta incluye cifra, consulta ejecutada y enlace al reporte equivalente.

## 7.4 Límites

- Sin métrica, no hay respuesta: se responde "no lo tengo".
- Ninguna herramienta escribe datos sin confirmación explícita en la interfaz.
- Cupo por negocio; al agotarse, se avisa en lugar de fallar.

## 7.5 Privacidad

- Opt-in por negocio.
- Minimización: sin identificadores directos cuando no son necesarios.
- Registro de cada llamada con su costo.
- Proveedor detrás de un puerto intercambiable, con retención cero cuando esté disponible.

## 7.6 Copiloto

Dos modos, misma base de métricas:

| Modo | Comportamiento |
|---|---|
| Consulta | el usuario pregunta en lenguaje natural y recibe cifra + fuente |
| Proactivo | reglas por umbral o desvío generan avisos sin consulta |

El dictado clínico genera un **borrador** contra el esquema del formulario; se guarda solo con
revisión y confirmación humana.

---

# 8. Seguridad

## 8.1 Inyección de instrucciones

El contenido recuperado de la base, de un archivo o de un mensaje **es dato, nunca instrucción**.

- Las herramientas del copiloto no aceptan texto libre como instrucción de sistema.
- El contenido del usuario se delimita y se marca como no confiable antes de entrar al contexto.
- Hay un conjunto de casos de referencia con intentos de inyección, ejecutado en cada corrida.
- Una prueba fallida bloquea el merge.

## 8.2 Autenticación

| Control | Decisión |
|---|---|
| Contraseñas | argon2id; política por longitud, no por composición |
| Segundo factor | TOTP; obligatorio para perfiles administrativos |
| Passkeys | opcional |
| Sesión web | cookie `HttpOnly`, `Secure`, `SameSite`; rotación al iniciar |
| Tokens de servicio | alcance y vencimiento, revocables |
| Fuerza bruta | límite por cuenta y por IP, bloqueo progresivo |
| Recuperación | token de un solo uso, sin revelar existencia del correo |

## 8.3 Autorización

- Permiso = acción + recurso + alcance, evaluado en el servidor en cada petición.
- Todo endpoint declara su permiso; `check-authz` falla si falta.
- **IDOR**: un identificador válido fuera del alcance devuelve 404, no 403.
- El cliente nunca puede enviar campos de propiedad (`tenant_id`, `role`, `status`) que no le
  corresponden.
- Pruebas de acceso denegado por endpoint, no solo por pantalla.

## 8.4 Datos sensibles

- Cifrado a nivel aplicación para ficha clínica, consentimientos y documentos sensibles.
- Claves en gestor externo, con rotación; nunca en la base ni en el repositorio.
- Minimización: se guarda lo necesario para la finalidad declarada.
- Acceso clínico exige permiso **y** relación asistencial; toda lectura queda auditada.
- Impersonación de soporte con consentimiento, motivo, duración y banner visible.

## 8.5 Archivos

- Almacenamiento de objetos con **claves opacas**; nunca rutas locales ni nombres de usuario.
- Validación de tipo real por contenido, no por extensión.
- Enlaces firmados de vida corta; el bucket nunca es público.
- Hash de contenido para deduplicación e integridad.

## 8.6 Superficie HTTP

Cabeceras de seguridad y CSP, CORS restringido, CSRF en toda escritura con cookies, límite de
tamaño de cuerpo, y `problem+json` que **no** filtra detalles internos en producción.

## 8.7 Cadena de suministro

Versiones fijadas, `pnpm audit` en CI, revisión obligatoria de cada dependencia nueva y lockfile
versionado.

## 8.8 Respuesta a incidentes

Roles, plazos, contención, evidencia y notificación a afectados y autoridad cuando corresponda.
Se documenta en `docs/seguridad.md`; el manual solo fija que **existe y se ensaya**.

---

# 9. Observabilidad y operación

## 9.1 Registros

Estructurados en JSON, con `request_id`, `tenant_id`, `user_id` y `route` en **cada** línea. Nunca
se registran datos clínicos ni secretos.

## 9.2 Trazas y errores

OpenTelemetry con muestreo configurable; una operación lenta se ve de punta a punta. Errores
agrupados por negocio y por versión, con el cambio que los introdujo.

## 9.3 Métricas

Técnicas: latencia p50/p95/p99 por ruta, tasa de error, saturación de cola.
De negocio: turnos del día, cobros por hora, negocios activos, consumo de cupos.

## 9.4 Salud

Endpoint de salud por dependencia (base, almacenamiento, cola, correo), con estado degradado
diferenciado de caído.

## 9.5 Invariantes

Trabajo nocturno que verifica dinero, stock y consumo de planes; alerta ante cualquier diferencia.
Es el control que avisa antes que el cliente.

## 9.6 Runbook

Cada alerta tiene procedimiento escrito: qué mirar, qué hacer, a quién avisar y cómo revertir.

---

# 10. Entornos y despliegue

## 10.1 Entornos

| Entorno | Datos | Uso |
|---|---|---|
| local | demostración | desarrollo diario |
| staging | sintéticos | validación previa |
| producción | reales | clientes |

**Nunca** se usan datos de producción en desarrollo.

## 10.2 Despliegue

Imágenes construidas por app, migraciones ejecutadas por un paso separado y auditable, despliegue
sin tiempo de inactividad cuando el cambio lo permite, y vuelta atrás en minutos.

## 10.3 Respaldos

Copia continua con recuperación a un punto en el tiempo; ensayo de restauración **trimestral**
documentado. RPO y RTO definidos por el negocio, no por el equipo técnico.

## 10.4 Residencia de datos

La región de los servidores se elige junto con el análisis legal: determina qué transferencias
internacionales ocurren y qué cláusulas hacen falta.

---

# 11. Pruebas

## 11.1 Niveles

| Nivel | Qué cubre | Dónde |
|---|---|---|
| Unitarias | dominio, kernel, casos de uso | Vitest |
| Propiedades | dinero, prorrateo, saldos, disponibilidad | fast-check |
| Integración | repositorios, RLS, transacciones | Vitest + base real |
| Aislamiento | acceso cruzado entre negocios | `test:isolation` |
| Autorización | acceso denegado por endpoint | `check-authz` |
| Contrato | esquema contra OpenAPI | CI |
| Extremo a extremo | cuatro flujos críticos | Playwright |

## 11.2 Reglas

- Los criterios de aceptación de cada historia se convierten en pruebas **antes** de implementar.
- Una prueba que se debilita para pasar es un cambio de alcance, no un arreglo.
- Los datos de prueba son generados y reproducibles; nunca copias de producción.

---

# 12. Rendimiento y escala

## 12.1 Objetivos

| Operación | Objetivo |
|---|---|
| Búsqueda de clientes | p95 < 300 ms con 50.000 registros |
| Agenda del día | < 800 ms con 300 turnos |
| Cobro y cierre de caja | < 500 ms |
| Respuesta del copiloto | < 5 s incluyendo el modelo |

## 12.2 Límites conocidos

- Una base compartida con RLS sostiene miles de negocios; el costo de RLS se mide con PgBouncer en
  modo transacción y no se asume.
- Las tablas que crecen sin techo (movimientos, auditoría) se particionan por mes.
- Los reportes pesados van a `app_ro` y a modelos de lectura, nunca contra las tablas operativas en
  horario pico.

## 12.3 Regla

Ninguna optimización sin medición previa y sin una prueba que demuestre la mejora.

---

# 13. Migraciones y evolución

## 13.1 Cambios de esquema

Ampliar → migrar datos → contraer. Nunca un cambio que rompa el código desplegado.

## 13.2 API

Versionado por ruta (`/v1`). Un cambio incompatible publica versión nueva y la anterior se mantiene
con aviso de deprecación y plazo.

## 13.3 Decisiones

Toda decisión estructural deja un **ADR** en `docs/decisiones/` con contexto, alternativas,
decisión y consecuencias. Un ADR no se reescribe: se reemplaza por otro que lo supersede.

---

# Anexo A — Convenciones

## A.1 Nombres

| Elemento | Convención | Ejemplo |
|---|---|---|
| Tablas | `snake_case` plural | `journal_entry` |
| Columnas | `snake_case` | `occurred_at` |
| Módulos | `kebab-case` | `packages/modules/scheduling` |
| Servicios | sustantivo + verbo | `postJournal`, `closeCashSession` |
| Eventos | PascalCase en pasado | `SaleCreated`, `CashSessionClosed` |
| Permisos | `recurso.accion` | `sales.quote.convert` |
| Códigos de error | `MODULO_MOTIVO` | `FIN_PERIOD_CLOSED` |

## A.2 Estructura de un módulo

```
<modulo>/
  domain/          entidades, invariantes, puertos
  application/     casos de uso
  infrastructure/  repositorios, adaptadores
  interface/       rutas y esquemas
  migrations/
  index.ts         exporta solo lo público
  README.md        qué hace y qué no
```

## A.3 Plantilla de ADR

```
ADR-000 · Título
Estado: propuesto | aceptado | reemplazado por ADR-XXX
Contexto: qué problema resuelve y qué restricciones aplican
Alternativas: cuáles se evaluaron y por qué se descartaron
Decisión: qué se hace
Consecuencias: qué se gana, qué se pierde, qué queda pendiente
```

## A.4 Lista de verificación de PR

- [ ] La historia está actualizada
- [ ] Los criterios de aceptación son pruebas y pasan
- [ ] Hay prueba de permiso y de aislamiento si toca datos de negocio
- [ ] `estado.md` y `pendientes.md` actualizados
- [ ] Eventos y permisos nuevos documentados
- [ ] Sin secretos, sin datos reales, sin migraciones editadas
- [ ] Un ADR si la decisión es estructural
