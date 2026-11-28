# HU-019 — Ajustes de sucursal

**Módulo**: ORG · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/ajustes`

## Propósito

Cambiar cómo se comporta una sucursal (por ejemplo, cada cuántos minutos se agenda) **sabiendo de
dónde sale el valor que está en uso**: si lo definió esta sucursal, el negocio o la fábrica. Sin eso,
nadie sabe por qué la agenda ofrece turnos cada 20 minutos.

## Actores

| Actor            | Qué puede hacer                       |
| ---------------- | ------------------------------------- |
| Dueño del centro | cambiar ajustes de cualquier sucursal |
| Encargado        | cambiar los de su sucursal            |

## Datos previos

- Sucursal «Sede Centro» con `agenda.slot_minutes = 20` definido en la sucursal.
- El resto de los ajustes sin definir (se usa el valor de fábrica).

## Escenarios

```gherkin
Escenario: ver el origen de cada valor
  Entonces cada ajuste muestra si está definido en esta sucursal
  O si se está usando el valor de fábrica

Escenario: cambiar un ajuste
  Cuando cambio "Intervalo de la agenda" a 15 y guardo
  Entonces el ajuste queda definido en la sucursal
  Y su origen cambia a "definido en esta sucursal"
  Y la agenda pasa a ofrecer horarios cada 15 minutos

Escenario: valor fuera del rango permitido
  Cuando ingreso un intervalo de 0 minutos
  Entonces se rechaza indicando el mínimo
  Y el valor anterior no se modifica
```

## Casos límite

| Caso                            | Qué debería pasar                              |
| ------------------------------- | ---------------------------------------------- |
| Valor igual al de fábrica       | se distingue «definido igual» de «sin definir» |
| Sucursal sin ajustes propios    | todos dicen «sin definir»                      |
| Cambiar dos ajustes a la vez    | se guardan los dos o ninguno                   |
| Ajuste de otra sucursal         | no se puede cambiar desde esta                 |
| Decimales donde no corresponden | se rechaza                                     |

## Cómo verificar

1. Ir a `#/ajustes` con la Sede Centro.
2. Comprobar que el intervalo dice «definido en esta sucursal» y el resto «sin definir».
3. Cambiarlo a 15 y volver a la agenda para comprobar los horarios.
4. Evidencia: captura con los dos orígenes visibles.

## Criterios de aceptación

- Cada valor muestra su origen; nunca un número sin explicar de dónde viene.
- El cambio queda atribuido a la sucursal, no al negocio entero.
- La agenda refleja el cambio sin reiniciar nada.

## Fuera de alcance

- Editar ajustes del negocio entero.
- Historial de cambios de configuración.
- Ajustes por profesional.
