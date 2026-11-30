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

## Ampliación (agregado 2026-11-29): rentabilidad por sesión

### Escenario

```gherkin
Escenario: rentabilidad de las sesiones atendidas
  Dado turnos atendidos en el período, con insumos consumidos de costo conocido
  Cuando pido la rentabilidad del período
  Entonces veo, por turno, el ingreso, el costo de insumos y la ganancia
  Y el margen en porcentaje
  Y los totales del período

Escenario: turno sin insumos consumidos
  Dado un turno atendido sin ningún insumo descontado
  Entonces su costo es cero y la ganancia es igual al ingreso, no un error
```

### Supuestos (confirmados con el dueño del producto, 2026-11-29)

- **Costo = insumos consumidos** (`inventory.movement` con `reference` al turno), al `cost_minor`
  cargado en el producto. **No** incluye la comisión del profesional: se decidió así
  explícitamente, no es un olvido.
- **Ingreso** = `price_minor` del turno (el mismo que ya usa el devengo de comisiones).
- **"Por forma de pago"**: no existe un vínculo directo turno → medio de cobro (un cobro se
  imputa FIFO contra ventas, no contra turnos puntuales, y puede pagarse en más de un medio).
  En vez de inventar una regla de prorrateo para forzar el cruce, este reporte se muestra en la
  misma pantalla que «Cobros por medio de pago» (que ya existe), uno al lado del otro — dos
  cortes del mismo período, no una tabla cruzada.
- Un turno atendido sin ningún consumo registrado tiene costo cero, no es un error ni se omite.

### Criterios de aceptación

- La ganancia de cada turno es ingreso menos costo de insumos, nunca otra cosa.
- Los totales del período coinciden con la suma de sus turnos.
- Un turno sin consumo de insumos tiene costo cero y ganancia igual al ingreso.

### Estado: ✅ terminado 2026-11-29

`GET /v1/reports/profitability`, sección «Rentabilidad por sesión» en `#/reportes`, al lado de
«Cobros por medio de pago» (no cruzada con ella, por el supuesto de arriba). 2 pruebas de
aceptación nuevas, verificadas contra Postgres real.

**Con esto, los 6 reportes esenciales que pide `docs/source/02-alcance-v1.md` para la v1.0 ya
existen.**

## Ampliación (agregado 2026-11-30): agenda detallada

El dashboard (`appointmentsSummary`) da conteos por estado, no un listado. "Agenda detallada" es
el séptimo nombre del documento de alcance, separado de "Agenda y turnos" (que es la pantalla del
día a día, HU-006): esto es el **reporte** de un período completo, para revisar o exportar más
tarde, no la agenda operativa de hoy.

### Escenario

```gherkin
Escenario: listado del período
  Cuando pido la agenda detallada de un período
  Entonces veo cada turno con su paciente, tratamiento, profesional, sucursal, horario y estado
  Ordenados por fecha y hora

Escenario: filtro por sucursal
  Dado un negocio con más de una sucursal
  Cuando filtro por una sucursal
  Entonces solo veo los turnos de esa sucursal
```

### Supuestos

- Incluye turnos de **cualquier estado** (a diferencia de rentabilidad, que solo mira
  `attended`): la agenda detallada es un listado, no un filtro de calidad.
- Sin `branchId`, se ven todas las sucursales del negocio.

### Criterios de aceptación

- El conteo coincide con la cantidad de turnos listados.
- Filtrar por sucursal excluye los turnos de las demás.

### Estado: ✅ terminado 2026-11-30

`GET /v1/reports/agenda-detail`, sección «Agenda detallada» en `#/reportes`. 2 pruebas de
aceptación nuevas, verificadas contra Postgres real.
