# ADR-023 · Un lote con saldo insuficiente bloquea el consumo puntual, no reparte solo (INV-05)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`HU-101` (lotes y vencimientos) dejó anotado en la historia y en `pendientes.md` que, si para un
consumo puntual el lote elegido no tiene saldo suficiente, qué debía pasar era "una pieza aparte
con su propia decisión de producto". Faltaba decidir: ¿bloquear y pedir elegir otro lote, repartir
automáticamente entre varios lotes por orden de vencimiento (FEFO), o no construir nada?

## Decisión

**Bloquear y pedir elegir otro lote.** No se reparte automáticamente.

Al revisar el código de `consumeLot` (`packages/modules/inventory/src/application/inventory.ts`)
para implementar esta decisión, se encontró que **ya hace exactamente esto**: si
`remaining < quantityScaled`, lanza `PRECONDITION_FAILED` ("el lote no tiene saldo suficiente")
sin tocar nada. No hace falta ningún cambio de código — esta decisión cierra la nota pendiente
confirmando el comportamiento ya construido, no abre trabajo nuevo.

## Cuándo revisar esto

Si en el uso real resulta tedioso elegir el lote a mano cada vez que uno se queda corto (por
ejemplo, si pasa seguido con insumos de alta rotación), se reconsidera el reparto automático como
una historia propia — no es una decisión para anticipar sin ese uso real delante.

## Consecuencias

**Se gana**: se cierra una decisión que estaba pendiente sin escribir ni una línea de código —
ya estaba bien resuelta.

**Se pierde / queda pendiente**: nada.
