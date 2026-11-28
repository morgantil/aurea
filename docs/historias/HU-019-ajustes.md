# HU-019 — Ajustes de sucursal

**Módulo**: ORG · **Prioridad**: Must · **Pantalla**: `#/ajustes`

## Propósito

Cambiar cómo se comporta una sucursal (por ejemplo, cada cuántos minutos se agenda) **sabiendo de
dónde sale el valor que está en uso**: si lo definió esta sucursal, el negocio o la fábrica.

## Escenarios

```gherkin
Escenario: ver el origen de cada valor
  Entonces cada ajuste muestra si está definido en la sucursal
  O si se está usando el valor de fábrica

Escenario: cambiar un ajuste
  Cuando cambio "Intervalo de la agenda" a 15 y guardo
  Entonces el ajuste queda definido en la sucursal
  Y su origen cambia a "definido en esta sucursal"

Escenario: valor inválido
  Cuando ingreso un intervalo de 0 minutos
  Entonces se rechaza con el rango permitido
```

## Casos límite

| Caso                         | Qué debería pasar                              |
| ---------------------------- | ---------------------------------------------- |
| Valor igual al de fábrica    | se distingue «definido igual» de «sin definir» |
| Sucursal sin ajustes propios | todos dicen «sin definir»                      |
| Cambiar dos ajustes a la vez | se guardan los dos o ninguno                   |

## Cómo verificar

1. Ir a `#/ajustes`.
2. Comprobar que el intervalo dice «definido en esta sucursal» y el resto «sin definir».
3. Evidencia: captura con los dos orígenes.

## Criterios de aceptación

- Cada valor muestra su origen; nunca un valor sin explicar de dónde viene.
- Un cambio queda atribuido a la sucursal y no al negocio entero.
