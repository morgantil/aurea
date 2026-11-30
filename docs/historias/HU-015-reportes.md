# HU-015 — Reportes del mes

**Módulo**: RPT · **Prioridad**: Must · **Pantalla**: `#/reportes`

## Propósito

Que el dueño vea en una pantalla cuánto facturó, cuántos turnos hubo y en qué se cobró, sin pedirle
nada a nadie.

## Escenarios

```gherkin
Escenario: indicadores del mes
  Cuando abro reportes
  Entonces veo facturación del mes, turnos atendidos, variación contra el mes anterior
  Y el promedio por turno

Escenario: serie diaria
  Entonces veo una barra por día del mes
  Y los días sin ventas se ven como línea, no como barra

Escenario: cobros por medio
  Entonces veo el total por efectivo, tarjeta y transferencia
  Y la suma coincide con la facturación del mes

Escenario: mes sin datos
  Dado un mes sin ventas
  Entonces la pantalla lo dice con un texto
  Y no dibuja un gráfico vacío
```

## Casos límite

| Caso                   | Qué debería pasar                                |
| ---------------------- | ------------------------------------------------ |
| Cambio de mes          | los números se recalculan y no queda el anterior |
| Un solo día con ventas | la barra y el eje se leen igual                  |
| Importes grandes       | se muestran completos                            |
| Mes anterior sin datos | la variación dice «sin comparación», no «+100 %» |

## Cómo verificar

1. Ir a `#/reportes` con el negocio de demostración.
2. Comprobar facturación, turnos y medio de pago.
3. Evidencia: captura del mes con su serie.

## Criterios de aceptación

- Los totales del reporte coinciden con la suma de ventas cobradas.
- Nunca se muestra una variación calculada contra un período vacío sin explicarlo.

## Ampliación (agregado 2026-11-29): control de caja por período

`docs/source/02-alcance-v1.md` nombra seis reportes esenciales para que la v1.0 sea vendible.
Cuatro ya existen (acá o en otra pantalla): dashboard, ingresos, turnos, **Saldos** (es la
antigüedad de deuda de `#/cobros`, `/v1/collections/aging`, no faltaba: solo vive en otra
pantalla) y Ventas por procedimiento (`top-services`). Faltan **Control de caja**, **Primeras
consultas** y **Rentabilidad por sesión y forma de pago**. Esta ampliación cubre el primero.

Hoy `finance.cashSummary` resuelve un turno de caja a la vez; el dueño no tiene manera de ver, por
ejemplo, "los cierres de las dos últimas semanas, con sus diferencias" sin abrir caja por caja.

### Escenario: control de caja del período

```gherkin
Escenario: cierres del período con sus diferencias
  Dado que hay turnos de caja cerrados en el período, en una o varias sucursales
  Cuando pido el control de caja del período
  Entonces veo cada cierre con su sucursal, lo esperado, lo contado y la diferencia
  Y el total esperado, el total contado y la diferencia acumulada del período
  Y cuántos cierres tuvieron diferencia y cuántos no

Escenario: período sin cierres
  Dado un período sin ningún turno de caja cerrado
  Entonces el reporte lo dice explícitamente, no un total en cero sin contexto
```

### Supuestos (no había definición previa, regla 2 de `AGENTS.md`)

- Solo entran turnos **cerrados** (`status = 'closed'`); uno abierto todavía no tiene diferencia
  definitiva.
- El período filtra por `closed_at`, no por `opened_at` (un turno que abrió en el mes anterior y
  cerró en este cuenta para este mes: la diferencia se conoce al cerrar).
- Sin `branchId` en la consulta, se ven todas las sucursales del negocio, cada cierre con la suya.

### Criterios de aceptación

- El total esperado y el total contado del reporte coinciden con la suma de sus turnos.
- Un período sin cierres no se confunde con un total en cero: lo dice explícitamente.

### Estado: ✅ terminado 2026-11-29

`GET /v1/reports/cash-control`, sección «Control de caja» en `#/reportes`. 2 pruebas de
aceptación nuevas, verificadas contra Postgres real. Siguen faltando de los seis: **Primeras
consultas** y **Rentabilidad por sesión y forma de pago** (este último necesita costo —insumos y
comisión— cruzado contra ingreso; es un diseño nuevo, no un reporte más).

## Ampliación (agregado 2026-11-29): primeras consultas del período

### Escenario

```gherkin
Escenario: pacientes nuevos del período
  Dado pacientes cuya primera atención (turno con estado "attended") cae en el período
  Cuando pido las primeras consultas del período
  Entonces veo cuántos pacientes se atendieron por primera vez y quiénes son
  Y un paciente que ya tenía una atención anterior no cuenta, aunque tenga turnos en el período

Escenario: sin primeras consultas
  Dado un período sin ningún paciente atendido por primera vez
  Entonces el reporte lo dice con cero explícito
```

### Supuestos (regla 2 de `AGENTS.md`, no había definición previa)

- "Primera consulta" es la **primera atención real** (`status = 'attended'`), no el primer turno
  agendado: un turno cancelado o ausente no es una consulta.
- Se filtra por la fecha de esa primera atención, no por si el paciente fue dado de alta en el
  período (un paciente puede estar cargado desde antes y recién atenderse ahora).

### Criterios de aceptación

- Un paciente con una atención anterior a `from` no aparece, aunque tenga turnos dentro del
  período.
- El conteo coincide con la cantidad de pacientes listados.

### Estado: ✅ terminado 2026-11-29

`GET /v1/reports/first-visits`, KPI «Primeras consultas» en `#/reportes`. 2 pruebas de aceptación
nuevas, verificadas contra Postgres real. De los seis reportes esenciales, queda sin construir
solo **Rentabilidad por sesión y forma de pago**.
