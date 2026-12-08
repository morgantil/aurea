# HU-111 · Un insumo inactivo no interrumpe el consumo automático al atender

| Campo         | Valor      |
| ------------- | ---------- |
| **Módulo**    | INV        |
| **Prioridad** | Must (fix) |
| **Estado**    | lista      |

## Propósito

Corrección sobre `HU-109`, encontrada en un repaso posterior: el bloqueo que `HU-109` agregó en
`moveInTx` para que un insumo inactivo no se pueda "consumir ni comprar" (`INV-01`) rompía el
contrato de `consumeForAppointment` — la función que descuenta insumos **automáticamente** al
marcar un turno como atendido (`HU-055`). Esa función está deliberadamente diseñada para nunca
interrumpir la atención de un paciente: "si un insumo no alcanza, se informa y se sigue". Un
insumo inactivo, en cambio, hacía que `moveInTx` lanzara un error — y
`apps/worker/src/handlers.ts` llama a `consumeForAppointment` **sin try/catch**, después de ya
haber devengado la comisión del profesional. Un turno atendido con un insumo desactivado en su
receta hubiera roto todo el manejador del evento a mitad de camino.

## Decisión de diseño

Mismo tratamiento que el stock insuficiente: antes de intentar el movimiento, se consulta si el
insumo está activo; si no lo está, se agrega a `missing` con su propio motivo y se sigue con el
resto de la receta — nunca se interrumpe. El bloqueo de `moveInTx` (`HU-109`) sigue intacto para
cualquier llamada directa (alta manual de movimiento, recepción de lote, consumo manual de lote):
solo `consumeForAppointment` necesitaba el chequeo previo, porque es la única que promete no
interrumpir nunca.

## Qué se construye

- **`packages/modules/inventory/src/application/inventory.ts`**: `consumeForAppointment` chequea
  `active` antes de llamar a `moveInTx` por cada insumo de la receta; si está inactivo, lo agrega
  a `missing` con el motivo `"el insumo está inactivo"` y continúa con el resto.

## Cómo verificar

```bash
pnpm --filter api test -- --run inventory.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un insumo inactivo en la receta de un tratamiento no interrumpe el consumo automático: el
      turno se puede marcar como atendido y el resto de la receta se aplica igual.
- [x] El insumo inactivo aparece en `missing`, no en `applied`.
- [x] El bloqueo de `moveInTx` para llamadas directas (`HU-109`) sigue intacto.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Agregar manejo de errores genérico al `worker` (`apps/worker/src/handlers.ts`) para cualquier
  otro error no relacionado con esto: es una robustez preexistente más amplia, no parte de esta
  corrección puntual.
