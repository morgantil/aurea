# HU-018 — Copiloto

**Módulo**: COP · **Prioridad**: Should · **Pantalla**: `#/copiloto`

## Propósito

Preguntar en castellano cómo va el negocio y recibir una respuesta que salga de los datos, no una
invención.

## Escenarios

```gherkin
Escenario: consulta reconocida
  Cuando pregunto "¿Cómo está la agenda de hoy?"
  Entonces responde con la cantidad de turnos y cuántos están confirmados
  Y el número coincide con la agenda del día

Escenario: consulta no reconocida
  Cuando pregunto algo que no entiende
  Entonces lo dice sin inventar una respuesta
  Y ofrece sugerencias de lo que sí puede responder

Escenario: la pantalla aclara el alcance
  Entonces veo que consulta datos y que no modifica nada
```

## Casos límite

| Caso                            | Qué debería pasar                    |
| ------------------------------- | ------------------------------------ |
| Pregunta vacía                  | el botón está deshabilitado          |
| Pregunta con nombre de paciente | responde solo si puede, sin inventar |
| Conversación de varios turnos   | mantiene el hilo                     |

## Cómo verificar

1. Ir a `#/copiloto` y preguntar por la agenda de hoy.
2. Comparar el número con la pantalla de agenda.
3. Evidencia: captura de la respuesta.

## Criterios de aceptación

- Nunca responde con datos que no salgan del sistema.
- Cuando no entiende, lo dice.
- `pnpm e2e` recorre que la pantalla responda sin errores.
