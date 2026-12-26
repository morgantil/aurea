# HU-140 · Exportación de auditoría (AUD-08)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | AUD       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`AUD-08` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:388-390`): "Exportación filtrada de la
bitácora para auditorías externas." → Aceptación: "la exportación coincide con la consulta en
pantalla para el mismo filtro."

No requiere relevamiento de SIAP: es un requisito de gobierno de datos de AUREA mismo, no una
pantalla o flujo que SIAP tenga o no tenga.

## Decisión de diseño

**El criterio de aceptación exige que exportar y consultar compartan filtro — así que comparten
código, no solo intención.** Antes de esta historia no existía una búsqueda combinada de la
bitácora: `historyForEntity` filtra solo por entidad, `activityForUser` solo por actor y fecha.
`AUD-02` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:363-365`) pide "búsqueda por entidad,
actor, fecha, sucursal y tipo de acción, con paginación en servidor" — ese filtro combinado no
existía todavía como una sola función, así que se construyó acá (`searchLog`) como paso previo
indispensable para que la exportación tenga algo con qué "coincidir", y las dos funciones
(`searchLog` para pantalla, `exportLog` para exportación) arman su condición `WHERE` con la misma
`buildLogWhere` — coinciden por construcción, no por casualidad ni por una prueba que las compare
después del hecho.

**Diferencia entre las dos**: `searchLog` pagina (`limit`/`offset`, tope 500 por página, para una
pantalla); `exportLog` no pagina — trae todo lo que cumple el filtro, con un tope duro de 10.000
filas para no agotar memoria de un tirón, porque una exportación para auditoría externa tiene que
traer todo el resultado, no una página de él.

**Sin filtro por sucursal.** `AUD-02` lo pide, pero `audit.log` no tiene columna de sucursal hoy —
agregarla implicaría tocar cada punto del sistema que llama a `record()` (decenas de rutas, en
todos los módulos) para que empiece a declarar en qué sucursal ocurrió cada hecho, lo cual excede
el alcance de `AUD-08`. Se deja documentado como hueco de `AUD-02` en `pendientes.md`, no
reabierto acá.

**CSV, no JSON.** Mismo criterio que `REP-03` (reportes): es el formato que una auditoría externa
espera poder abrir en cualquier planilla. Se repite la función `toCsv` del módulo `reports`
(`packages/modules/audit/src/domain/export.ts`, idéntica en lógica) en vez de importarla: `reports`
ya depende de `audit` (usa `recordAccess` para dejar registro de sus propias exportaciones), así
que importar en el sentido inverso formaría un ciclo entre módulos — la misma clase de problema,
resuelta con la misma táctica, que ya aceptó el proyecto para `tools/audit/verify-integrity.mjs`
con el algoritmo de huella de `AUD-06`.

**La propia exportación queda auditada**, igual que cualquier otra lectura sensible del módulo:
`GET /v1/audit/export` llama a `recordAccess` con el filtro usado, después de leer, no antes — la
fila de la propia exportación no se incluye a sí misma en el CSV que acaba de generar.

## Supuestos

- `AUD-02` (búsqueda combinada) no tenía una ruta propia; se construyó acá (`GET /v1/audit/log`)
  porque `AUD-08` la necesita para poder "coincidir con la pantalla". No incluye filtro por
  sucursal — ver Decisión de diseño.
- El tope de 10.000 filas por exportación es una decisión de este agente para evitar una
  exportación sin límite sobre una bitácora que puede crecer indefinidamente; no está citado en el
  documento funcional. Si una auditoría externa necesita más, hoy se tiene que paginar por fecha
  (`from`/`to`) y pedir varias exportaciones.

## Gherkin

```gherkin
Escenario: la exportación coincide con la consulta en pantalla para el mismo filtro
  Dado varios eventos de auditoría con una entidad en común
  Cuando se consulta la bitácora en pantalla filtrando por esa entidad
  Y se exporta la bitácora con el mismo filtro
  Entonces la exportación trae exactamente las mismas filas que la consulta

Escenario: la propia exportación queda registrada
  Cuando se exporta la bitácora
  Entonces una fila nueva en la bitácora registra esa exportación y su filtro
```

## Qué se construyó

- **`packages/modules/audit/src/domain/export.ts`**: `toCsv` (pura).
- **`packages/modules/audit/src/application/audit.ts`**: `buildLogWhere` (filtro compartido),
  `searchLog` (paginada, para pantalla), `exportLog`/`exportLogCsv` (completa, para exportar).
- **Rutas nuevas** (permiso `audit.read`): `GET /v1/audit/log` (AUD-02) y `GET /v1/audit/export`
  (AUD-08, responde `text/csv`).

## Cómo verificar

```bash
pnpm --filter @aurea/module-audit test -- run
node_modules/.bin/vitest run apps/api/src/audit.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] La exportación coincide con la consulta en pantalla para el mismo filtro (mismo `WHERE`,
      probado comparando filas de ambas rutas).
- [x] La exportación es filtrable (entidad, actor, acción, fecha).
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Filtro por sucursal (`AUD-02`): requiere que `audit.log` registre en qué sucursal ocurrió cada
  hecho, lo que implica tocar todos los llamadores de `record()` en todos los módulos.
- Otros formatos de exportación (Excel, PDF): no citados por el requisito.
