# ADR-006 · RLS con pooler y rendimiento

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET
**Prueba de concepto**: `tools/spikes/rls` · `pnpm spike:rls`

## La pregunta

El manual apoya el aislamiento entre negocios en **RLS con `SET LOCAL` por transacción**, y el
pooling de conexiones en **PgBouncer en modo transacción**. Esas dos decisiones chocan en teoría:

- En modo transacción, una conexión física se reutiliza entre clientes distintos.
- `SET LOCAL` vive hasta el final de la transacción… si el pooler no cambia de conexión en el medio.
- Si el contexto se filtrara, un negocio vería datos de otro. Es el peor error posible del sistema.

Había que demostrarlo con números, no con razonamiento.

## Montaje

| Elemento    | Valor                                                                                |
| ----------- | ------------------------------------------------------------------------------------ |
| PostgreSQL  | 17-alpine, contenedor local                                                          |
| Volumen     | **1.000 negocios · 2,5 M pacientes · 2,5 M turnos (5 M filas)**                      |
| Política    | `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`               |
| RLS         | `ENABLE` + `FORCE` en ambas tablas                                                   |
| Rol medido  | `aurea_app` — **sin** `BYPASSRLS` (el superusuario saltea RLS y no sirve para medir) |
| Pooler      | PgBouncer `pool_mode=transaction`, `default_pool_size=20`, `max_client_conn=500`     |
| Consultas   | búsqueda por trigramas (`gin_trgm_ops`) y rango por sucursal y fecha                 |
| Iteraciones | 100 por consulta                                                                     |

**Precisión metodológica**: la medición "sin RLS" usa la **misma consulta con el filtro explícito
de negocio**. Comparar contra una consulta sin filtro mediría la diferencia de filas leídas, no el
costo de la política. La primera versión de la prueba cometía ese error y se descartó.

## Resultados (milisegundos)

### Conexión directa

| Consulta | Modo        | p50       | p95       | p99       |
| -------- | ----------- | --------- | --------- | --------- |
| Búsqueda | sin RLS     | 44,70     | 68,68     | 92,25     |
| Búsqueda | **con RLS** | **11,42** | **16,03** | **18,54** |
| Rango    | sin RLS     | 2,28      | 5,56      | 28,03     |
| Rango    | **con RLS** | **7,31**  | **10,24** | **19,58** |

### A través de PgBouncer (modo transacción)

| Consulta | Modo        | p50       | p95       | p99       |
| -------- | ----------- | --------- | --------- | --------- |
| Búsqueda | sin RLS     | 45,66     | 85,98     | 114,57    |
| Búsqueda | **con RLS** | **12,68** | **25,80** | **38,09** |
| Rango    | sin RLS     | 2,45      | 4,37      | 5,69      |
| Rango    | **con RLS** | **9,58**  | **19,75** | **26,97** |

## Cómo se leen estos números

**La búsqueda con RLS sale más rápida que sin RLS.** No es que la política acelere nada: el
planificador elige un plan distinto. Con la política, el predicado de negocio entra como expresión
estable y puede combinarse con la clave primaria compuesta `(tenant_id, id)`; con el parámetro
explícito de la consulta base, el plan no es el mismo. **Es un efecto de plan, no un beneficio de
RLS**, y por eso se documenta en lugar de celebrarse.

**El rango sí paga un costo real**: de 2,45 a 9,58 ms en p50 a través del pooler, unas cuatro veces.
Es el precio de evaluar la política en cada fila del índice. Aun así queda en **10 ms**, muy por
debajo de los 300 ms que fija el manual.

**El pooler no agrega nada significativo**: la diferencia entre directo y PgBouncer es de 1 a 2 ms
en p50, y algo más en la cola (p99 de 18 a 38 ms), atribuible a la multiplexación.

**Conclusión de rendimiento**: RLS es viable a esta escala. No hay que elegir entre aislamiento y
velocidad.

## Pruebas de fuga

Ejecutadas con el rol de aplicación, directo y a través del pooler. **Idénticos resultados en ambos
caminos:**

| Prueba                          | Resultado esperado | Directo                   | Pooler                    |
| ------------------------------- | ------------------ | ------------------------- | ------------------------- |
| Sin contexto de negocio         | 0 filas            | ✅ 0                      | ✅ 0                      |
| Con contexto                    | solo su negocio    | ✅ 2.500 filas, 1 negocio | ✅ 2.500 filas, 1 negocio |
| Lectura forzada de otro negocio | 0 filas            | ✅ 0                      | ✅ 0                      |

## Prueba de concurrencia

La que de verdad importa en modo transacción: **40 tareas concurrentes, 40 negocios distintos,
sobre un pool de 20 conexiones reutilizadas**.

| Métrica           | Resultado |
| ----------------- | --------- |
| Tareas            | 40        |
| Correctas         | **40**    |
| Fugas de contexto | **0**     |

Cada tarea abrió transacción, declaró su negocio, consultó y confirmó. Ninguna vio filas de otro
negocio, pese a que las conexiones físicas se compartieron.

## Decisión

**Se confirma el diseño del manual**: RLS con `SET LOCAL` por transacción y PgBouncer en modo
transacción.

## Reglas que se derivan (obligatorias en el código)

1. **Nunca `SET SESSION`**: solo `set_config('app.tenant_id', $1, true)` dentro de una transacción.
   Un `SET` de sesión sobrevive al `COMMIT` y contamina al siguiente cliente de esa conexión.
2. **Toda consulta de negocio va dentro de `withTenantTx()`**. Sin transacción no hay contexto, y
   sin contexto no hay filas: el sistema no falla en silencio, devuelve vacío.
3. **`app_rw` nunca es dueño de las tablas ni tiene `BYPASSRLS`**. El rol de migración sí, y por eso
   no atiende peticiones.
4. **`FORCE ROW LEVEL SECURITY`** en todas las tablas de negocio: protege incluso si alguien conecta
   como dueño.
5. **La política usa `nullif(..., '')`**: sin eso, un contexto vacío lanza error de casteo en lugar
   de devolver cero filas.

## Índices recomendados

| Tabla     | Índice                                    | Para qué                    |
| --------- | ----------------------------------------- | --------------------------- |
| pacientes | `gin (full_name gin_trgm_ops)`            | búsqueda por nombre         |
| turnos    | `btree (tenant_id, branch_id, starts_at)` | agenda por sucursal y rango |
| todas     | clave primaria `(tenant_id, id)`          | acceso por identificador    |

## Riesgos y límites

- **La prueba es de 1.000 negocios.** El manual apunta a 1.000; a 10.000 hay que repetirla.
- **Un negocio muy grande** (millones de filas propias) puede necesitar partición por `tenant_id`.
- **Las consultas de reporte pesado** no se midieron: van por el rol de solo lectura, sin política
  de aplicación, y deben tener su propia prueba.
- **PgBouncer con `auth_type` propio** requiere configuración de usuarios; en producción se resuelve
  con `auth_query` contra la base.

## Reproducir

```bash
pnpm infra:up                      # postgres y minio
pnpm infra:pool                    # pgbouncer
node tools/spikes/rls/spike.mjs seed          # ~2 min, 5 M filas
node tools/spikes/rls/spike.mjs bench         # directo
node tools/spikes/rls/spike.mjs bench pool    # por pooler
node tools/spikes/rls/spike.mjs leak          # fugas
node tools/spikes/rls/spike.mjs concurrent    # concurrencia
```
