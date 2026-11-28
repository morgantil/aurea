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
