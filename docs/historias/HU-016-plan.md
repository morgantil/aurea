# HU-016 — Plan y consumo del negocio

**Módulo**: BILL · **Prioridad**: Must · **Pantalla**: `#/plan`

## Propósito

Que el cliente vea qué plan paga, cuánto consume y cuándo está por pasarse del límite — antes de que
el sistema lo frene.

## Escenarios

```gherkin
Escenario: ver el plan actual
  Entonces veo nombre del plan, estado, precio y período

Escenario: consumo contra el tope
  Entonces veo una barra por métrica: usuarios, sucursales, pacientes, almacenamiento, mensajes
  Y el texto dice cuánto se usó y cuánto permite el plan

Escenario: límite excedido
  Dado un plan que permite 1 sucursal y un negocio con 3
  Entonces la barra de sucursales se marca en rojo
  Y el texto muestra "3 de 1"

Escenario: contratar o cambiar de plan
  Cuando elijo otro plan y confirmo
  Entonces el plan cambia y se informa el prorrateo por los días que faltan

Escenario: sin suscripción
  Entonces la pantalla lo dice y ofrece contratar
```

## Casos límite

| Caso                             | Qué debería pasar                         |
| -------------------------------- | ----------------------------------------- |
| Cambio a un plan igual al actual | se rechaza o se explica que no hay cambio |
| Métrica sin tope                 | dice «sin tope», no una barra al 100 %    |
| Factura emitida                  | aparece en el listado con número y estado |

## Cómo verificar

1. Ir a `#/plan`.
2. Comprobar el plan, las barras y la marca roja en sucursales.
3. Evidencia: captura con el exceso visible.

## Criterios de aceptación

- El exceso de límite se ve sin abrir otra pantalla.
- El prorrateo se muestra antes de confirmar, no después.
