# HU-075 · Tablero de retención

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | engagement (RET-09) |
| **Prioridad** | Should              |
| **Estado**    | lista               |

## Propósito

Séptima y última parte de la épica `RET`. Esta historia construye `RET-09`: un tablero con
recurrencia, frecuencia de visita, cohortes y clientes en riesgo de abandono — y su criterio de
aceptación es, literalmente, que las cifras no inventen una segunda definición de "cliente
activo": tienen que coincidir con lo que ya calculan los reportes de `reports`.

## RET-09 — Tablero de retención (Should)

```gherkin
Escenario: la recurrencia coincide con el reporte de retención existente
  Dado un período con clientes que volvieron y clientes que no
  Cuando se pide el tablero de retención de ese período
  Entonces la recurrencia es exactamente la que calcula `GET /v1/reports/retention` para el
  mismo período — no un número aparte

Escenario: la frecuencia de visita usa la misma definición de atención que el resto del sistema
  Dado turnos en distintos estados dentro del período
  Cuando se calcula la frecuencia de visita
  Entonces solo cuenta los turnos "atendidos" (`status = 'attended'`), igual que cualquier otro
  reporte de clientes o ventas

Escenario: las cohortes se agrupan por el mes de la primera atención real
  Dado clientes cuya primera atención cae en distintos meses del período
  Cuando se pide el tablero
  Entonces aparecen agrupados por ese mes, con cuántos de cada cohorte ya volvieron
```

## Qué se construyó

- **Recurrencia**: no se reimplementa — el tablero llama directo a `reports.retention` de
  `@aurea/module-reports` con el mismo período. Es, por construcción, el mismo número.
- **Frecuencia de visita**: turnos atendidos del período sobre clientes distintos que tuvieron
  al menos uno, con el promedio.
- **Cohortes**: clientes agrupados por el mes de su primera atención real (misma definición que
  `reports.firstVisits`: la primera atención real, no el primer turno agendado), limitado a los
  meses dentro del período pedido — cada cohorte con su tamaño y cuántos de sus integrantes ya
  volvieron a atenderse después de esa primera vez.
- **Clientes en riesgo**: **no se inventa una métrica nueva** — son, literalmente, los clientes
  que hoy muestran la alerta de `inactividad` de `RET-04` (`HU-070`): sin contacto ni atención en
  más de 60 días. Reutilizar esa alerta evita tener dos definiciones distintas de "en riesgo" en
  el mismo sistema.
- `GET /v1/engagement/retention-dashboard?from=&to=` (o `?month=YYYY-MM`, igual convención que
  `reports`): todo lo anterior en una sola respuesta.

## Supuestos (regla 2 de `AGENTS.md`)

- **"Coincide con los reportes de clientes y ventas" se interpretó como: misma definición de
  atención real, misma tabla, mismo filtro de período en todos lados** — no que el tablero
  muestre también cifras de ventas. La recurrencia se llama directamente desde `reports`, así
  que coincide por construcción; la frecuencia de visita usa exactamente el mismo
  `status = 'attended'` que ya usan `reports.retention`, `reports.firstVisits` y
  `reports.appointmentsSummary`.
- **Una cohorte "vuelve" si tiene cualquier atención real después de su primera visita**, sin
  límite de cuántas — no se mide una tasa de recurrencia distinta por cohorte con una ventana de
  tiempo propia, que sería una historia de análisis más grande que lo que pide `RET-09`.
- **Los clientes en riesgo son los de la alerta de inactividad de `RET-04`, no una lista nueva.**
  Separar "en riesgo" de "inactivo" hubiera sido inventar un matiz que el análisis funcional no
  pide y que terminaría compitiendo con una alerta que ya existe y ya se prueba.

## Cómo verificar

1. Pedir `GET /v1/reports/retention?from=...&to=...` y `GET /v1/engagement/retention-dashboard`
   con el mismo período → el campo `recurrence` del tablero es idéntico al reporte.
2. Un cliente con tres turnos atendidos y otro con uno solo, ambos en el período → frecuencia de
   visita: `(3+1)/2 = 2`.
3. Dos clientes con su primera atención real en el mismo mes, uno de ellos con una segunda
   atención después → esa cohorte aparece con tamaño 2 y 1 que volvió.
4. Un cliente con la alerta de `inactividad` activa (`RET-04`) aparece en `atRisk` del tablero.

## Criterios de aceptación

- La recurrencia del tablero es siempre, literalmente, el resultado de `reports.retention` para
  el mismo período — nunca una fórmula recalculada aparte.
- Ninguna cifra usa una definición de "atención" distinta de `status = 'attended'`.
- Los clientes en riesgo son exactamente los de la alerta de inactividad de `RET-04`, ni más ni
  menos.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que toda la épica).
- Cifras de ventas en el mismo tablero (quedan en los reportes de `reports`, que ya las tienen).
- Segmentación de cohortes por sucursal, profesional o servicio.

## Cierre de la épica `RET`

Con esta historia, los nueve requisitos de la épica `RET` (retención, CRM y fidelización) quedan
construidos: `RET-01` a `RET-09`, repartidos en `HU-069` a `HU-075`, todos sobre el módulo nuevo
`engagement`. Antes del 2026-12-05 estaba en cero.
