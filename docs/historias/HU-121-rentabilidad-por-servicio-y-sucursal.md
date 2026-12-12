# HU-121 · Rentabilidad agrupada por servicio y por sucursal (REP-08)

| Campo         | Valor   |
| ------------- | ------- |
| **Módulo**    | reports |
| **Prioridad** | Must    |
| **Estado**    | lista   |

## Propósito

`REP-08 · Rentabilidad por servicio` pide "ingreso, costo y margen por servicio y por
sucursal". `reports.profitability()` (`REP-08` original, resuelto antes) ya calcula ingreso,
costo y margen — pero por **sesión individual**, no agrupado. `HU-113` lo dejó explícitamente
fuera de alcance ("distinto alcance, historia aparte") al agregar el filtro de sucursal
transversal. Al repasar el backlog completo buscando qué _Must_ seguía sin una decisión de
producto pendiente, este fue el único que quedó: no necesita inventar nada, es agrupar lo que
`profitability()` ya calcula fila por fila.

## Qué se construye

- **`packages/modules/reports/src/application/reports.ts`**: `profitabilityByService(context,
  period, branchId?)` — misma consulta base que `profitability()` (mismo join de costo contra
  `inventory.movement`, mismo criterio de "sesión no atendida no suma"), pero agrupada por
  `branch_id` + `service_id` en vez de listada por turno: suma de ingreso, costo y margen por
  cada combinación servicio/sucursal, con el total general. Acepta el mismo `branchId?` opcional
  que el resto de los reportes desde `HU-113`.
- **`packages/modules/reports/src/interface/routes.ts`**: `GET
  /v1/reports/profitability-by-service`, mismo permiso (`reports.read`), mismos parámetros, con
  exportación a CSV de las filas agrupadas.

## Gherkin

```gherkin
Escenario: la rentabilidad se agrupa por servicio y sucursal
  Dadas sesiones atendidas de dos servicios distintos, en la misma sucursal, con costo de insumos
  Cuando se pide el reporte agrupado
  Entonces cada servicio aparece con su ingreso, costo y margen sumados, no uno por sesión

Escenario: el total general coincide con la suma de los grupos
  Cuando se pide el reporte
  Entonces el total general de ingreso/costo/margen es exactamente la suma de todos los grupos

Escenario: se filtra por sucursal, igual que el resto de los reportes
  Dadas sesiones del mismo servicio en dos sucursales distintas
  Cuando se filtra por una sola sucursal
  Entonces solo se agrupan las sesiones de esa sucursal
```

## Supuestos

- Mismo criterio que `profitability()`: no incluye comisión del profesional (ya resuelto por
  decisión de producto, 2026-11-29), y una sesión no atendida no suma a ningún grupo.
- "Por servicio y por sucursal" se interpreta como una fila por combinación de ambos (como ya
  hace `professionalProduction` con profesional+servicio), no dos reportes separados — es la
  lectura más simple y consistente con lo ya construido.

## Cómo verificar

```bash
pnpm --filter api test -- --run reports.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Agrupa ingreso/costo/margen por servicio y sucursal, no por sesión.
- [x] El total general suma exactamente los grupos.
- [x] Filtra por sucursal como el resto de los reportes.
- [x] Exporta a CSV.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

Ninguno conocido — con esto se cierra el último requisito _Must_ del backlog que no necesitaba
una decisión de producto pendiente (confirmado por un repaso completo de `cobertura-
requisitos.md` el 2026-12-12).
