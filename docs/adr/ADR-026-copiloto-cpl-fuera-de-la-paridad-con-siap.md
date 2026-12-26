# ADR-026 · Módulo `CPL` (copiloto de IA): fuera de la medición de paridad con SIAP

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

El objetivo declarado del proyecto, repetido en cada sesión, es clonar SIAP función por función
antes de agregar nada nuevo: "no hagamos nada que SIAP no tiene". `docs/cobertura-requisitos.md`
mide "qué falta de verdad" contra ese objetivo, contando `CPL-01/02/05/06` (4 de los 8 requisitos
del módulo `CPL`) como `🔴` igual que cualquier otro gap de clonado.

Eso es un error de categoría: SIAP **no tiene ningún copiloto de IA**, ni siquiera una versión
básica. El módulo `CPL` no es una función de SIAP que falte clonar — es funcionalidad nueva que
AUREA agrega por encima del clon. Ya estaba señalado en
`docs/backlog-siap/pendientes-priorizados.md` ("SIAP puede no tener un copiloto de IA en
absoluto; confirmar antes de invertir acá") pero nunca se había sacado del conteo de paridad.

## Decisión

**El módulo `CPL` queda fuera de la medición de paridad con SIAP.** No es deuda de clonado, es
roadmap de producto propio, a evaluar con su propio criterio de valor cuando el proyecto decida
invertir en él — no compite por prioridad con los gaps reales de paridad.

Lo ya construido (`CPL-03` trazabilidad, `CPL-04` permisos y alcance, `CPL-07` cuotas por plan,
más el MVP de intención fija que resuelve parte de `CPL-01`) sigue construido y en uso: esto no
es retirar código, es dejar de medirlo contra SIAP. Lo que falta (`CPL-01` completo, `CPL-02`,
`CPL-05`, `CPL-06`) pasa de `🔴` a `⚪` en `docs/cobertura-requisitos.md`, con la aclaración de que
es una `⚪` distinta a las de `ADR-016`/`017`/`022`/`025`: ahí se decidió no construir nunca (o
hasta que cambie una condición externa); acá sigue abierto a construirse, solo que no cuenta como
"falta clonar algo que SIAP tiene".

## Cuándo revisar esto

Cuando el proyecto decida invertir en el copiloto como producto propio (catálogo de métricas
administrable, elección de herramientas por el modelo, alertas proactivas, dictado a ficha) — ahí
se evalúa como cualquier feature nueva, con historia, criterios de aceptación y priorización
propia, no arrastrada desde "qué falta clonar".

## Consecuencias

**Se gana**: la métrica de paridad con SIAP mide lo que dice medir — comparación contra el sistema
real, no una mezcla de deuda de clonado con roadmap de producto nuevo.

**Se pierde / queda pendiente**: `CPL-01/02/05/06` siguen sin construirse; si alguien busca el
copiloto completo en la cobertura general, ahora tiene que saber que está en `⚪` por este motivo,
no en `🔴`.
