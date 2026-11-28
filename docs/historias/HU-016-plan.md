# HU-016 — Plan y consumo del negocio

**Módulo**: BILL · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/plan`

## Propósito

Que el cliente vea qué plan paga, cuánto consume y cuándo está por pasarse del límite — **antes** de
que el sistema lo frene. Un tope que se descubre al intentar crear una sucursal es una venta perdida.

## Actores

| Actor            | Qué puede hacer                                  |
| ---------------- | ------------------------------------------------ |
| Dueño del centro | ver plan, consumo, cambiar de plan, ver facturas |
| Administrativo   | ver facturas                                     |

## Datos previos

- Plan «Esencial» con tope de 1 sucursal y 3 usuarios.
- Negocio de demostración con **3 sucursales**: el tope está excedido a propósito.

## Escenarios

```gherkin
Escenario: ver el plan actual
  Entonces veo nombre del plan, estado, precio y período con sus fechas

Escenario: consumo contra el tope
  Entonces veo una barra por métrica: usuarios, sucursales, pacientes, almacenamiento, mensajes
  Y cada una dice cuánto se usó y cuánto permite el plan

Escenario: límite excedido
  Dado un plan que permite 1 sucursal y un negocio con 3
  Entonces la barra de sucursales se marca en rojo
  Y el texto dice "3 de 1"

Escenario: cambiar de plan con prorrateo
  Cuando elijo otro plan y confirmo
  Entonces se informa la diferencia por los días que faltan
  Y se distingue si es a favor o a cobrar

Escenario: sin suscripción
  Entonces la pantalla lo dice y ofrece contratar
```

## Casos límite

| Caso                  | Qué debería pasar                         |
| --------------------- | ----------------------------------------- |
| Cambio al mismo plan  | se rechaza o se explica que no hay cambio |
| Métrica sin tope      | dice «sin tope», no una barra al 100 %    |
| Consumo en cero       | la barra es mínima y el texto dice 0      |
| Factura ya emitida    | aparece con número, estado y período      |
| Cambio a mitad de mes | el prorrateo respeta los días restantes   |

## Cómo verificar

1. Ir a `#/plan` con el negocio de demostración.
2. Comprobar las cinco barras y la marca roja en sucursales.
3. Evidencia: captura con el exceso visible.

## Criterios de aceptación

- El exceso de límite se ve sin abrir otra pantalla.
- El prorrateo se muestra antes de confirmar, no después.
- Ninguna métrica se muestra al 100 % cuando no tiene tope.

## Fuera de alcance

- Cobro automático del plan.
- Historial de cambios de plan.
- Comparador de planes.
