# HU-109 · Insumo con proveedor habitual, conservación, y bloqueo al estar inactivo (INV-01)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | INV   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`INV-01` es _Must_: "insumo con código, nombre, unidad de medida, proveedor habitual y
condiciones de conservación. → Aceptación: un insumo inactivo no se puede consumir ni comprar."
Faltaban las dos últimas piezas de la definición (`proveedor habitual`, `condiciones de
conservación`) y, al revisar el código para agregarlas, se encontró que la aceptación tampoco se
cumplía: `active` solo se usaba para filtrar listados (`listProducts`, `stockByBranch`) — nada
impedía recibir ni consumir stock de un insumo ya desactivado.

## Decisión de diseño

**Campos simples, sin tabla nueva.** `proveedor habitual` y `condiciones de conservación` son
texto libre en el análisis funcional (no hay un catálogo de proveedores en ningún otro lado del
sistema todavía) — se agregan como columnas en `inventory.product`, igual que el resto de sus
atributos.

**El bloqueo se hace en `moveInTx`, el punto único por el que pasa cualquier entrada o salida.**
"Consumir" (`out`, usado por `moveStock`, `consumeForAppointment` y `consumeLot`) y "comprar"
(`in`, usado por `moveStock` y `receiveLot`) son los dos casos que el requisito nombra
explícitamente. Un ajuste (`adjust`) o una transferencia (`transfer_in`/`transfer_out`) no están
en el texto del requisito y tienen un motivo real para seguir permitidos aun con el insumo
desactivado — por ejemplo, vaciar el stock de un insumo que se dejó de usar antes de darlo de
baja del todo. Bloquearlos también hubiera sido inventar una restricción que nadie pidió.

## Gherkin

```gherkin
Escenario: un insumo con proveedor y conservación se crea y se lista con esos datos
  Cuando se crea un insumo con proveedor habitual y condiciones de conservación
  Entonces aparece con esos dos datos en el listado

Escenario: un insumo inactivo no se puede comprar
  Dado un insumo desactivado
  Cuando se intenta registrar una entrada de stock
  Entonces se rechaza

Escenario: un insumo inactivo no se puede consumir
  Dado el mismo insumo desactivado
  Cuando se intenta registrar una salida de stock
  Entonces se rechaza

Escenario: un ajuste por conteo sigue permitido en un insumo inactivo
  Cuando se ajusta el stock de un insumo desactivado por un conteo físico
  Entonces no se rechaza — no es "consumir" ni "comprar"
```

## Qué se construye

- **Migración `inventory/0024-proveedor-y-conservacion.sql`**: `inventory.product.supplier` y
  `inventory.product.storage_conditions` (texto libre, ambos opcionales).
- **`packages/modules/inventory/src/domain/inventory.ts`**: `assertProductActive`.
- **`packages/modules/inventory/src/application/inventory.ts`**: `createProduct` acepta
  `supplier`/`storageConditions`; `moveInTx` rechaza un movimiento `in`/`out` sobre un producto
  inactivo, antes de tocar el stock.

## Supuestos

- Ajustes y transferencias siguen permitidos con el insumo inactivo: el requisito solo nombra
  "consumir" y "comprar".

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/inventory/src/domain/inventory.test.ts
pnpm --filter api test -- --run inventory.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un insumo se puede crear con proveedor habitual y condiciones de conservación, y aparece
      así en el listado.
- [x] Un insumo inactivo no admite una entrada (`in`) ni una salida (`out`) de stock.
- [x] Un ajuste por conteo sobre un insumo inactivo sigue permitido.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Catálogo de proveedores como entidad propia (con contacto, condiciones comerciales, etc.): el
  requisito solo pide "proveedor habitual" como dato del insumo, no un módulo de proveedores.
