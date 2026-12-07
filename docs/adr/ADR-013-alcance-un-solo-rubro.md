# ADR-013 · AUREA se vende solo para estética, por ahora

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

El diseño original de AUREA (`docs/source/`) describe un núcleo "agnóstico del rubro" con packs
por vertical, el primero de ellos estética. Para sostener esa promesa, `org` tiene un diccionario
de terminología pensado para mostrar "paciente" según el rubro, y el requisito `RT-11` exige que
el núcleo de `packages/modules/*` no tenga la palabra "paciente" hardcodeada.

La auditoría de cobertura de requisitos (2026-12-06) encontró que, en los hechos, `patient`/
`paciente` está hardcodeado en el dominio, en nombres de archivo y en columnas (`patient_id`) de
8 módulos (`crm`, `documents`, `payments`, `finance`, `iam`, `copilot`, `comms`, `engagement`). El
diccionario de terminología existe pero nadie lo usa. Resolverlo de raíz es un refactor grande y
riesgoso: toca columnas de base de datos y nombres de dominio en todos esos módulos, sin ningún
beneficio visible mientras no haya un segundo rubro que vender.

## Decisión

**AUREA se vende, por ahora, exclusivamente para centros de estética.** No se persigue el núcleo
agnóstico de rubro como objetivo activo. En consecuencia:

- `RT-11` queda **resuelto por decisión, no pendiente**: no aplica mientras esta decisión esté
  vigente. No se refactoriza el vocabulario hardcodeado.
- El diccionario de terminología de `org` sigue existiendo (no se desarma — no hay razón para
  tocarlo), pero no se exige su uso en nuevo código.
- Ningún trabajo futuro de "pack por vertical" se construye salvo que esta decisión cambie.

## Cuándo revisar esto

Esta decisión deja de valer el día que el negocio decida vender AUREA a un segundo rubro (por
ejemplo veterinarias, gimnasios). Ese día, antes de escribir la primera línea de ese pack, hay que
retomar `RT-11` explícitamente — cuanto más código nuevo se construya hablando de "paciente" en el
medio, más caro sale ese refactor después. No es una decisión para "revisar en algún momento"; es
una decisión para revisar **en el momento en que cambie el supuesto que la sostiene**.

## Consecuencias

**Se gana**: se deja de cargar, en cada decisión de diseño, con la pregunta "¿esto rompe si algún
día vendemos a otro rubro?" — la respuesta es "no aplica, fue decisión del negocio", documentada
acá.

**Se pierde / queda pendiente**: si el negocio vende un segundo rubro sin revisar esta decisión
primero, la migración de vocabulario será más cara que si se hubiera hecho ahora. El costo es
diferido, no evitado.
