# HU-018 — Copiloto

**Módulo**: COP · **Prioridad**: Should · **Estado**: lista · **Pantalla**: `#/copiloto`

## Propósito

Preguntar en castellano cómo va el negocio y recibir una respuesta que salga de los datos. Su valor
no es responder cualquier cosa: es **no inventar**. Un copiloto que se equivoca con un número es peor
que no tenerlo.

## Actores

| Actor            | Qué puede hacer                                      |
| ---------------- | ---------------------------------------------------- |
| Dueño del centro | preguntar por agenda, facturación, deuda y pacientes |
| Recepcionista    | lo mismo, con datos de su sucursal                   |

## Datos previos

- Agenda del día con cuatro turnos, uno confirmado.
- Facturación del mes en curso.

## Escenarios

```gherkin
Escenario: consulta reconocida
  Cuando pregunto "¿Cómo está la agenda de hoy?"
  Entonces responde con la cantidad de turnos y cuántos están confirmados
  Y el número coincide con la pantalla de agenda

Escenario: consulta no reconocida
  Cuando pregunto algo fuera del alcance
  Entonces lo dice sin inventar una respuesta
  Y ofrece sugerencias de lo que sí puede responder

Escenario: la pantalla aclara el alcance
  Entonces veo que consulta datos y que no modifica nada

Escenario: conversación de varios turnos
  Cuando hago una segunda pregunta sobre la misma charla
  Entonces mantiene el contexto de la anterior
```

## Casos límite

| Caso                            | Qué debería pasar                               |
| ------------------------------- | ----------------------------------------------- |
| Pregunta vacía                  | el botón está deshabilitado                     |
| Pregunta con nombre de paciente | responde solo si el dato existe; si no, lo dice |
| Pregunta por una sucursal ajena | no filtra datos de otro negocio                 |
| Doble clic en «Preguntar»       | se registra una sola consulta                   |
| Sin datos en el período         | dice que no hay datos, no un «0» sin contexto   |

## Cómo verificar

1. Ir a `#/copiloto` y preguntar por la agenda de hoy.
2. Comparar el número con la pantalla de agenda del mismo día.
3. Preguntar algo imposible y comprobar que no inventa.
4. Evidencia: captura de una respuesta correcta y de una negativa.

## Criterios de aceptación

- Nunca responde con datos que no salgan del sistema.
- Cuando no entiende, lo dice y sugiere.
- Las respuestas respetan el aislamiento por negocio.

## Fuera de alcance

- Modificar datos desde el copiloto.
- Consultas libres fuera del catálogo de intenciones.
- Adaptador de modelo real (hoy es determinístico).
