# Backlog de paridad con SIAP — punto de entrada

> Para quien retome este proyecto (persona o IA) sin haber estado en las conversaciones previas.
> Leé esto antes que nada más de esta carpeta.

## Qué es AUREA y qué se está haciendo

AUREA clona SIAP (sistema original de gestión de centros de estética) funcionalidad por
funcionalidad, con el mismo criterio con el que se construyó hasta ahora: **primero paridad 1:1
con SIAP, recién después funcionalidad nueva que SIAP no tiene.** No se agrega nada que SIAP no
tenga mientras esta etapa no esté cerrada.

Las reglas de trabajo no se repiten acá — están en `/AGENTS.md`, en la raíz del repo, y todo agente
de IA las lee al iniciar sesión (regla explícita del propio archivo). Si no las leíste, empezá por
ahí. Lo más importante para esta carpeta: regla 2 (no inventar requisitos, preguntar si falta una
definición), regla 3 (pruebas antes que implementación) y regla 12 (historia antes que código).

## El error que ya cometimos una vez (para no repetirlo)

Al principio se comparó contra `docs/source/AUREA-Analisis-Funcional-v1.0.md` (el documento de
relevamiento) en vez de contra SIAP real. Ese documento es más flaco que el sistema real en varios
puntos (ejemplo: `FIN-16` describía "moneda distinta a la del negocio" en una frase, sin que
existiera ningún concepto de "país del negocio" en ningún lado). Resultado: historias con alcance
incompleto hasta que se detectaba la brecha después.

**Regla nueva, a partir de ahora**: antes de escribir una historia de esta lista, entrar a SIAP real
y mirar la pantalla exacta que se va a clonar. Las credenciales están en
`/home/leonardo/Escritorio/AUREA/SIAP.TXT` (fuera del repo, nunca commitear ese archivo ni su
contenido — regla 10 de `AGENTS.md`, secretos jamás en el repo). Con eso se anota, campo por campo,
qué tiene esa pantalla — ni más ni menos — y **eso**, no el documento de relevamiento, es el
criterio de aceptación real de la historia.

## Cómo seguir, paso a paso

1. Elegir un ítem de `pendientes-priorizados.md` (están ordenados por impacto).
2. Entrar a SIAP real con las credenciales del archivo mencionado arriba y recorrer la pantalla o
   flujo exacto de ese ítem. Anotar campos, validaciones, qué botones hay, qué pasa en los bordes
   (vigencias, totales calculados, etc.).
3. Si algo no queda claro mirando SIAP (una regla de negocio que no se ve en la pantalla), **no
   inventar** — preguntarle a quien esté a cargo del proyecto. Si la respuesta tarda, anotar el
   supuesto tomado en la historia y seguir (regla 2 de `AGENTS.md`).
4. Escribir la historia en `docs/historias/HU-<n>-<slug>.md` con `docs/plantilla-historia.md`,
   usando como criterios de aceptación exactamente lo relevado en el paso 2. Marcar explícitamente
   en "Fuera de alcance" cualquier cosa que AUREA ya tenga o tiende a tener que SIAP no tiene, para
   no colarla.
5. Pruebas primero (regla 3): escribir los criterios de aceptación como pruebas, verlas fallar,
   recién ahí implementar.
6. Antes de marcar la historia como `lista`: `pnpm verify` completo, y una comparación visual
   (pantalla de SIAP al lado de la pantalla de AUREA) — mismo método que se usó en `HU-124` a
   `HU-127` con Chromium headless.
7. Actualizar `docs/estado.md`, `docs/pendientes.md` (ambos append-only para lo que ya pasó) y
   marcar el ítem como resuelto en `pendientes-priorizados.md` de esta carpeta (ésta sí se puede
   reescribir: es un tablero de trabajo, no una bitácora).

## Qué leer antes de arrancar, en orden

1. `/AGENTS.md`
2. `docs/estado.md` — qué está hecho y verificado hoy
3. `docs/pendientes.md` — deuda y decisiones ya tomadas sobre qué queda fuera
4. `docs/cobertura-requisitos.md` — el detalle módulo por módulo del análisis funcional (más
   extenso que el punch list de esta carpeta, útil si un ítem necesita más contexto)
5. `pendientes-priorizados.md` (en esta misma carpeta) — el punch list priorizado

## Historias ya construidas en esta misma tanda (para contexto, no para repetir)

`HU-124` (sucursales), `HU-125` (catálogo de tratamientos), `HU-126` (lotes y vencimientos),
`HU-127` (país y moneda base del negocio) — las cuatro en `docs/historias/`. Siguieron el patrón
"el backend ya existía, faltaba la pantalla" en los primeros tres casos; `HU-127` fue la primera en
necesitar backend nuevo. Sirven de referencia de estilo y de nivel de detalle esperado en una
historia nueva.
