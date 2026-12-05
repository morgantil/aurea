# HU-067 · Adaptador real del modelo para el copiloto

| Campo         | Valor         |
| ------------- | ------------- |
| **Módulo**    | copilot (CPL) |
| **Prioridad** | Should        |
| **Estado**    | lista         |

## Propósito

El copiloto (`HU-018`/`HU-050`) ya tenía un puerto para el modelo (`ModelPort`/`getModel`/
`setModel`) con un adaptador simulado (`DeterministicModel`) que no llama a ningún proveedor:
cuando hay un modelo real, **solo redacta** la respuesta a partir de los hechos ya calculados por
el sistema — nunca elige qué consultar, nunca agrega un número que no esté en los hechos
(`assertGrounded` lo descarta si lo intenta, y el llamador cae al texto determinista sin que la
pregunta falle). Esta historia agrega el adaptador real: Claude, vía la API de Anthropic, cuando
hay `ANTHROPIC_API_KEY` configurada. Mismo patrón que ya se usó para `payments` (`HU-062`) y
`comms` (`HU-064`): real si hay credencial, simulado si no, nunca al revés — y se escribió y se
probó sin necesitar la clave real, con `fetch` reemplazado en cada prueba.

## Qué NO resuelve esta historia (regla 2 de `AGENTS.md`)

`cobertura-requisitos.md` marca `CPL` 🟡 con una lista de siete requisitos (`CPL-01` a `CPL-07`)
que describen una arquitectura mucho más grande: un catálogo de métricas administrable con
permiso declarado por cada una, el modelo **eligiendo** herramienta y filtros (no solo
redactando), trazabilidad formal con enlace al reporte equivalente, alcance por usuario, alertas
proactivas, dictado a ficha y cuotas por plan con costo registrado. Nada de eso se construye
acá. Lo que sigue decidido en `HU-050` sigue decidiendo qué se consulta — un clasificador por
palabras clave, cerrado a diez preguntas — y esta historia solo le da, opcionalmente, una voz más
natural. Construir la arquitectura real de `CPL-01` a `CPL-07` es trabajo nuevo, grande, con
decisiones de producto que no están en los documentos fuente (qué significa "catálogo de
métricas administrable" en la consola, por ejemplo) — no algo para resolver de paso.

## Qué se construyó

- `AnthropicModel` (`packages/modules/copilot/src/application/anthropic-adapter.ts`): llama a
  `POST https://api.anthropic.com/v1/messages` con la instrucción explícita de no agregar ningún
  número que no esté en los hechos recibidos. Aunque el modelo igual lo hiciera, `assertGrounded`
  (dominio, ya existía) descarta la respuesta — este adaptador no es la única defensa.
- `getModel()` ahora elige `AnthropicModel` si hay `ANTHROPIC_API_KEY`, y sigue cayendo a
  `DeterministicModel` si no la hay.
- `.env.example`: `ANTHROPIC_API_KEY=`.

## Supuestos

- Modelo por defecto: `claude-haiku-5-5` (rápido y barato, apropiado para redactar una o dos
  frases a partir de hechos ya calculados — no para razonar). Configurable por parámetro del
  constructor, no por variable de entorno nueva: no hay ningún pedido de poder elegir el modelo
  desde afuera, y agregar esa variable sin que nadie la vaya a tocar sería inventar un requisito.
- Sin probar contra la API real (como el resto de los adaptadores reales de esta sesión): la
  clave de Anthropic es del usuario, y usarla de verdad implicaría un costo y una llamada externa
  que no corresponde hacer sin que el usuario la pida.

## Cómo verificar

1. Sin `ANTHROPIC_API_KEY`: el copiloto responde igual que siempre (texto determinista).
2. Con `ANTHROPIC_API_KEY` configurada: `pnpm vitest run packages/modules/copilot` sigue en
   verde; `getModel()` devuelve `AnthropicModel`.
3. Pedirle al copiloto algo fuera de sus diez preguntas sigue devolviendo la negativa explícita,
   nunca una invención del modelo.

## Criterios de aceptación

- `getModel()` selecciona el adaptador real solo si hay credencial, igual que `payments`/`comms`.
- Ninguna prueba llama a la API real de Anthropic.
- El copiloto sigue sin poder responder nada fuera de sus diez consultas cerradas, con o sin
  modelo real configurado.
