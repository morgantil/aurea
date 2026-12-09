# ADR-021 · El alcance de "cartera" no aplica a acciones agregadas

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`HU-093` catalogó 14 permisos con `scope: "cartera"` en 9 módulos. Dos grupos ya se resolvieron
(`HU-087`, `HU-093`, `HU-095`): acciones sobre un cliente puntual, donde "cartera" significa "solo
tus clientes asignados". Quedó un tercer grupo sin resolver porque la acción no es sobre un
cliente puntual: segmentos, seguimientos, campañas, puntos de fidelización, membresías, encuestas
y el tablero de `engagement`, más `copilot.ask`. Faltaba decidir qué significa "cartera" para una
acción que opera sobre el negocio entero (una campaña no le pertenece a un cliente, el copiloto
responde preguntas agregadas).

## Decisión

**No aplica.** Estas acciones se quedan sin restricción de cartera — se comportan igual que hoy,
sin ningún cambio de código.

Una campaña, un segmento o una pregunta al copiloto operan sobre el negocio como conjunto, no
sobre un cliente puntual: no hay una lectura razonable de "cartera" para ellas que no termine en
ocultar datos agregados que ya pertenecen al negocio entero, no a un cliente de nadie en
particular. Forzar un filtro ahí sería inventar un comportamiento que ningún requisito pide.

## Cuándo revisar esto

Si en el futuro se agrega una acción a este grupo que sí pueda operar sobre un subconjunto de
clientes con sentido de "cartera" (por ejemplo, armar un segmento _restringido a mi cartera_,
si eso llega a pedirse como funcionalidad propia), se evalúa en esa historia puntual — no cambia
esta decisión para las acciones ya listadas.

## Consecuencias

**Se gana**: se cierra una decisión que estaba pendiente desde `HU-093`, sin construir nada que
nadie pidió.

**Se pierde / queda pendiente**: nada — es la confirmación del comportamiento actual, no un
cambio.
