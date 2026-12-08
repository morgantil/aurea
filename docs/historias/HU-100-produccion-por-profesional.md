# HU-100 · Producción por profesional (REP-07)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | REP   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`REP` es, junto con `INV`, el módulo peor cubierto del proyecto (🔴, auditoría del 2026-12-06):
4 de sus 12 reportes no existen. Este es el primero de esos cuatro: **REP-07 · Producción por
profesional** — "sesiones realizadas, servicios prestados y productividad por profesional", con
el criterio de aceptación explícito de que una sesión anulada no cuenta como producción.

## Decisión de alcance: solo REP-07, no los otros tres faltantes

`REP-09` (rentabilidad por forma de pago) pide "ingreso y costo financiero por medio de pago".
Se buscó en todo el código (`finance`, `payments`) cualquier concepto de "costo financiero" (fee,
recargo, comisión de la pasarela) y no existe ninguno — ni una columna, ni una constante, ni un
borrador. La propia `docs/cobertura-requisitos.md` ya lo señala como deuda de `FIN`, no de `REP`:
construir `REP-09` significaría inventar primero un modelo de costo financiero en `finance` que
nadie definió, violando la regla 2 de `AGENTS.md` ("no inventar requisitos"). Queda afuera,
anotado en `pendientes.md` para que alguien decida qué es "costo financiero" acá (¿un porcentaje
fijo por medio de pago? ¿lo que cobra la pasarela real?) antes de que tenga sentido tomarlo.

`REP-11` (inventario) y `REP-12` (constructor de reportes) son los otros dos faltantes; quedan
para otra historia cada uno — `REP-12` además es _Could_, no _Must_.

No se toca tampoco el hallazgo de `REP-02` ("filtro de sucursal solo en 3 de 11 reportes"): es un
problema transversal a reportes ya existentes, no a este nuevo. Se anota aparte en
`pendientes.md` para no mezclar "agregar un reporte" con "auditar y corregir los que ya están".

## Qué se construye

- **`packages/modules/reports/src/application/reports.ts`**: `professionalProduction(context,
  period, branchId?)`. Agrupa `scheduling.appointment` con `status = 'attended'` del período por
  profesional y servicio — mismo filtro de sucursal opcional que `agendaDetail`/`cashControl`
  (`AND ($3::uuid IS NULL OR a.branch_id = $3::uuid)`). Por profesional: cantidad de sesiones,
  ingreso total (`price_minor`) y el detalle por servicio (nombre, cantidad, ingreso), ordenado
  por ingreso descendente.
- **`packages/modules/reports/src/interface/routes.ts`**: `GET /v1/reports/professional-production`,
  mismo permiso que el resto (`reports.read`), mismos parámetros (`from`/`to`/`month`,
  `branchId`), con exportación a CSV (`?format=csv`) de las filas aplanadas
  (profesional + servicio), reutilizando `siCsv`/`toCsv` como ya hacen `top-services` y
  `no-shows`.

## Gherkin

```gherkin
Escenario: la producción de un profesional cuenta sus sesiones atendidas y el ingreso que generaron
  Dado un profesional con dos turnos atendidos de distintos servicios en el período
  Cuando se pide el reporte de producción por profesional
  Entonces aparece con 2 sesiones, el ingreso sumado y el detalle de cada servicio

Escenario: una sesión anulada no cuenta como producción
  Dado un turno cancelado del mismo profesional en el período
  Cuando se pide el reporte
  Entonces ese turno no suma ni a sus sesiones ni a su ingreso

Escenario: el reporte se filtra por sucursal
  Dado turnos atendidos del mismo profesional en dos sucursales distintas
  Cuando se pide el reporte filtrado por una sola sucursal
  Entonces solo cuenta lo atendido en esa sucursal

Escenario: se puede exportar a CSV
  Cuando se pide el reporte con `?format=csv`
  Entonces el archivo coincide con lo que muestra la versión JSON y queda el registro de acceso
```

## Supuestos

- "Productividad" se mide como ingreso generado (`price_minor` de los turnos atendidos) y
  cantidad de sesiones — no incluye comisión devengada (eso ya lo responde
  `staff.commission_entry`/`RRH-06`) ni costo de insumos (eso ya lo responde
  `reports.profitability`/`REP-08`). Son reportes distintos con fuentes distintas; cruzarlos en
  uno solo sería duplicar lógica que ya existe en otro lado.
- No se compara contra el objetivo comercial del profesional (`RRH-06`): ese reporte ya existe en
  `staff` con su propia pantalla, y mezclarlo acá sería construir dos veces la misma comparación.

## Cómo verificar

```bash
pnpm --filter api test -- --run reports.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] El reporte agrupa por profesional, con sesiones, ingreso y detalle por servicio.
- [x] Una sesión no atendida (cancelada, ausente, programada) no suma a ningún profesional.
- [x] Filtra por sucursal cuando se indica `branchId`.
- [x] Exporta a CSV con el mismo contenido que la respuesta JSON y deja registro de acceso
      (`REP-03`, ya construido, reutilizado).
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- `REP-09` (rentabilidad por forma de pago): bloqueado por la falta de un modelo de "costo
  financiero" en `finance` — decisión de producto pendiente, ver `pendientes.md`.
- `REP-11` (reportes de inventario) y `REP-12` (constructor de reportes): cada uno necesita su
  propia historia.
- Corregir el filtro de sucursal faltante en los reportes ya existentes (`REP-02`): hallazgo
  transversal, historia aparte.
