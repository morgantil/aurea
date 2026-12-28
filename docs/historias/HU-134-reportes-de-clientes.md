# HU-134 · Reportes de clientes: cohortes, riesgo y ranking por facturación (REP-10)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | REP       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`REP-10` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:1222`): "Altas, recurrencia, cohortes,
clientes en riesgo y ranking por facturación y por referidos." → Aceptación: "la cohorte de un
período no cambia al agregar datos posteriores."

De los cinco, dos ya estaban resueltos antes de esta historia: **altas** (`firstVisits`, primeras
consultas del período) y **recurrencia** (`retention`, cuántos de los que vinieron en un período
volvieron en el siguiente). Faltan **cohortes**, **clientes en riesgo** y **ranking por
facturación**; **ranking por referidos** se releva abajo y queda fuera de alcance.

**Relevamiento de SIAP real** (misma instancia, 2026-12-26, `Informes → Clientes`):

- **"Ranking de Clientes"** (`reports/index.php?report=ranking_clientes`): "Ranking de clientes
  según la producción registrada en el período seleccionado." Columnas: Ranking, ID Cliente,
  Nombre, Producción. Esto es el ranking por facturación.
- **"Cartera Pasiva"** (`reports/index.php?report=cartera_pasiva`): "Clientes que no tienen
  presupuestos ni contactos en los últimos 360 días y su estado es normal." Esto es "clientes en
  riesgo" — la regla exacta de SIAP es **360 días sin presupuesto ni contacto, estado activo**.
- **"Clientes VIP"**: listado de clientes marcados manualmente como VIP — no es un ranking
  calculado, es una etiqueta manual. No corresponde a ningún requisito de `REP-10`.
- **Sin "cohortes" como reporte**: no se encontró ninguna pantalla con ese nombre ni ese concepto
  en `Informes`. Se construye igual porque el requisito lo pide explícitamente y es derivable de
  datos que ya existen (alta del cliente + turnos atendidos), sin inventar una regla de negocio
  nueva — solo una agrupación nueva de datos existentes.
- **"Ranking por referidos": sin evidencia de un reporte, pero sí de un dato.** La ficha de cada
  cliente (`Resumen del cliente`) muestra un "Ranking" con dos posiciones: "Productor" (ranking
  por producción, el mismo dato de "Ranking de Clientes") y **"Referidor"** ("N de 11522" — la
  posición del cliente según cuántos otros clientes refirió). Esto confirma que SIAP sí calcula un
  ranking de referidos, pero AUREA **no tiene ningún campo que capture quién refirió a quién** —
  `crm.patient.origin` es un texto libre del canal de adquisición ("Whatsapp", "Instagram
  @cuenta"), no una referencia a otro paciente. Construir el ranking sin ese dato sería inventar
  un cálculo sobre algo que no existe. Capturar la referencia es una historia aparte (agregar
  `referred_by_patient_id` a `crm.patient` y el campo en el alta), no un reporte.

## Decisión de diseño

**Cohortes**: por mes de alta del paciente (`crm.patient.created_at`), cuántos pacientes se dieron
de alta ese mes y qué porcentaje tuvo al menos un turno atendido en algún mes posterior a su alta
(retenido alguna vez). La cohorte de un paciente es su mes de alta, que no cambia nunca — por eso
agregar datos posteriores no cambia a qué cohorte pertenece (criterio de aceptación de `REP-10`),
solo puede cambiar si ese paciente aparece como "retenido".

**Clientes en riesgo**: mismo criterio que la "Cartera Pasiva" de SIAP — paciente con estado
`active` sin ningún turno ni presupuesto en los últimos 360 días. Se usa 360 días fijo, igual que
SIAP, no configurable (no hay evidencia de que sea configurable ahí tampoco).

**Ranking por facturación**: suma de `sales.sale.total_minor` (ventas convertidas) por paciente en
el período, igual filtro que `revenueSummary`, ordenado de mayor a menor — mismo dato que
"Ranking de Clientes" de SIAP.

**Ranking por referidos**: no se construye. Ver relevamiento arriba.

**Permiso**: se reutiliza `reports.read`.

## Supuestos

- "Retenido alguna vez" en una cohorte es un sí/no por paciente (tuvo _algún_ turno atendido
  después de su mes de alta), no una curva mes a mes (SIAP no muestra evidencia de esa curva, y el
  requisito no la pide explícitamente — dice "cohortes", no "curva de retención por cohorte").
- El umbral de "clientes en riesgo" es 360 días fijos, igual que SIAP, aplicado tanto a turnos
  como a presupuestos (no hay "contacto" como concepto propio en AUREA — se usa turno o
  presupuesto, lo más parecido a interacción comercial que ya existe).
- Ranking por referidos queda documentado como pendiente de una historia de captura de datos
  (agregar quién refirió a un paciente), no de reporte.

## Gherkin

```gherkin
Escenario: cohortes de alta por mes
  Dado pacientes dados de alta en distintos meses, algunos con turnos atendidos después
  Cuando se consulta el reporte de cohortes
  Entonces cada mes de alta aparece con su cantidad de pacientes y el porcentaje retenido

Escenario: un cliente en riesgo no tuvo turnos ni presupuestos en 360 días
  Dado un paciente activo sin turnos ni presupuestos en los últimos 360 días
  Cuando se consulta el reporte de clientes en riesgo
  Entonces ese paciente aparece en la lista

Escenario: ranking por facturación
  Dado ventas convertidas de varios pacientes en un período
  Cuando se consulta el ranking de clientes por facturación
  Entonces aparecen ordenados de mayor a menor facturación
```

## Qué se construye

- **`packages/modules/reports/src/application/reports.ts`**: `signupCohorts(context, months?)`,
  `clientsAtRisk(context, branchId?)`, `revenueRanking(context, period, branchId?, limit?)`.
- **Rutas nuevas**: `GET /v1/reports/client-cohorts`, `GET /v1/reports/clients-at-risk`,
  `GET /v1/reports/client-revenue-ranking` (permiso `reports.read`, exportables a CSV).
- **`apps/web/src/api-reportes.ts`**: `cohortesDeClientes()`, `clientesEnRiesgo()`,
  `rankingDeClientes()`.
- **`apps/web/src/paginas/Reportes.tsx`**: tres secciones nuevas.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/reports.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] Las cohortes agrupan pacientes por mes de alta y muestran el porcentaje retenido alguna vez.
- [x] La cohorte de un paciente no cambia al agregar turnos posteriores (solo puede pasar a
      contar como retenido).
- [x] Un paciente activo sin turnos ni presupuestos en 360 días aparece en "clientes en riesgo".
- [x] El ranking por facturación ordena a los pacientes de mayor a menor facturación del período.
- [x] Los tres reportes exportan a CSV.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Ranking por referidos: no existe ningún campo en AUREA que capture quién refirió a un paciente.
  Requiere una historia de captura de datos antes de poder construir el reporte.
- Curva de retención mes a mes por cohorte (solo se construye "retenido alguna vez sí/no").
- Umbral configurable de "clientes en riesgo" (se usa 360 días fijo, igual que SIAP).
