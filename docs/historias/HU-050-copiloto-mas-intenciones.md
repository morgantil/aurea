| Campo         | Valor                                                                       |
| ------------- | --------------------------------------------------------------------------- |
| **Módulo**    | CPL                                                                         |
| **Prioridad** | Should (ampliación de alcance ya construido, sin requisito numerado propio) |
| **Estado**    | lista                                                                       |
| **Cubre**     | — (amplía lo ya construido bajo `CPL-01`..`CPL-04`)                         |

## Propósito

El copiloto resolvía seis consultas cerradas contra datos reales (`agenda_hoy`, `turnos_paciente`,
`saldo_paciente`, `ingresos_periodo`, `servicios_top`, `pacientes_inactivos`). Esta historia suma
cuatro consultas más, sobre datos que el consultorio también pregunta seguido y que ya existían en
otros reportes — sin tocar el clasificador por palabras clave ni el mecanismo de verificación
(`assertGrounded`), que siguen siendo el límite de lo que el asistente puede decir.

## Contrato

Sin cambios de forma: sigue siendo `POST /v1/copilot/ask { question, conversationId? }`. Lo que
cambia es qué preguntas entiende. Las cuatro nuevas:

```http
POST /v1/copilot/ask { "question": "¿Cómo está la agenda de mañana?" }
→ intent: "turnos_manana"

POST /v1/copilot/ask { "question": "¿Cuántas inasistencias hubo este mes?" }
→ intent: "inasistencias_mes"

POST /v1/copilot/ask { "question": "¿Qué productos tienen poco stock?" }
→ intent: "stock_bajo"

POST /v1/copilot/ask { "question": "¿Cuánto hay de comisiones pendientes de liquidar?" }
→ intent: "comisiones_pendientes"
```

## Escenarios

```gherkin
Escenario: pregunta por la agenda de mañana
  Cuando se pregunta "¿cómo está la agenda de mañana?"
  Entonces responde con los turnos agendados para el día siguiente, no los de hoy

Escenario: pregunta por inasistencias del mes
  Dado un turno marcado como "no vino" este mes
  Cuando se pregunta "¿cuántas inasistencias hubo este mes?"
  Entonces el número coincide con los turnos en estado `no_show` desde el inicio del mes

Escenario: pregunta por stock bajo
  Dado un producto con menos stock que su mínimo configurado
  Cuando se pregunta "¿qué productos tienen poco stock?"
  Entonces lo cuenta entre los que están por debajo de su mínimo

Escenario: pregunta por comisiones pendientes
  Dado una comisión devengada y no liquidada
  Cuando se pregunta "¿cuánto hay de comisiones pendientes de liquidar?"
  Entonces el total coincide con la suma de comisiones en estado "accrued"
```

## Supuestos (regla 2 de AGENTS.md)

- **Por qué estas cuatro y no otras**: se eligieron preguntas cuyo dato ya existe en un reporte o
  caso de uso propio (`AGE-16` inasistencias, inventario, liquidación de comisiones) — el
  copiloto no calcula nada nuevo, solo redacta un número que el sistema ya sabía responder. No se
  inventó ninguna métrica nueva.
- **Nivel de detalle de cada respuesta**: igual que las seis anteriores, un número agregado, sin
  identificar personas (stock bajo no nombra el producto más urgente, comisiones pendientes no
  lista profesionales) — mismo criterio de minimización ya usado en `pacientes_inactivos`.
- **Sin tocar el modelo real ni el catálogo de herramientas** (`CPL-01`/`CPL-02`/`CPL-05`..`CPL-08`
  del análisis funcional): siguen fuera de alcance, como ya estaba documentado. Esta historia es
  una ampliación del MVP de palabras clave existente, no una reconstrucción de esa arquitectura.

## Cómo verificar

1. Preguntar por la agenda de mañana con un turno cargado para ese día → cuenta ese turno, no los
   de hoy.
2. Marcar un turno como "no vino" este mes y preguntar por inasistencias → el número lo incluye.
3. Bajar el stock de un producto por debajo de su mínimo y preguntar por stock bajo → lo cuenta.
4. Devengar una comisión sin liquidar y preguntar por comisiones pendientes → el total la incluye.

## Criterios de aceptación

- Las cuatro preguntas nuevas se clasifican al intent correcto y no colisionan con las seis
  existentes (una pregunta por inactivos sigue yendo a `pacientes_inactivos`, no a inasistencias).
- Cada respuesta es verificable contra la consulta que ya resuelve el reporte/caso de uso
  equivalente.
- Sigue sin existir un camino para que el modelo invente una cifra (`assertGrounded` cubre también
  estos cuatro intents, sin cambios).

## Fuera de alcance

- Catálogo de métricas administrable, herramientas elegidas por el modelo, alertas proactivas,
  dictado a ficha, cuotas por plan (`CPL-01`, `CPL-02`, `CPL-05`, `CPL-06`, `CPL-07` del análisis
  funcional) — siguen sin construirse.
- Cualquier intent que necesite nombrar una persona o un producto puntual (ya alcanza con el
  agregado, igual que las seis consultas previas).
