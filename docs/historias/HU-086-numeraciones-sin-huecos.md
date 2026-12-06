# HU-086 · Numeraciones sin huecos ni repeticiones

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | ORG (ORG-09) |
| **Prioridad** | Must         |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `app.sequence` (secuencias por sucursal y
clave) existía en la migración desde el principio, pero ningún código la usaba — lo único
relacionado era `formatSequence()`, un formateador de texto sin ninguna garantía de concurrencia.
El criterio de aceptación de `ORG-09` ("dos emisiones simultáneas no obtienen el mismo número") no
tenía ninguna implementación real.

Esto no es solo un hueco teórico: `pendientes.md` (2026-11-25) ya documentaba el síntoma exacto en
`finance`: _"El número de recibo se calcula contando filas (`count(*) + 1`). Con dos cajas
cobrando a la vez en la misma sucursal pueden chocar."_ Esta historia construye el mecanismo
genérico en `org` y lo usa para arreglar ese bug conocido — no se inventa un segundo caso de uso
para justificar la generalidad: el caso real (recibos) ya estaba esperando.

## Gherkin

```gherkin
Escenario: dos pedidos del mismo contador no se repiten
  Dado un contador para una sucursal y una clave
  Cuando dos pedidos ocurren a la vez
  Entonces cada uno recibe un número distinto, consecutivo, sin huecos

Escenario: un cobro usa el contador real, no cuenta filas
  Cuando se emiten dos recibos de la misma sucursal, uno detrás del otro
  Entonces los números son consecutivos y nunca coinciden, incluso en paralelo
```

## Qué se construyó

- `org.nextSequenceValue(context, { branchId?, key })`: un solo `INSERT ... ON CONFLICT (tenant_id,
  branch_id, key) DO UPDATE SET next_value = next_value + 1 ... RETURNING next_value - 1`. La fila
  nueva se inserta con `next_value = 2` para que la resta deje el primer número en `1` — el mismo
  cálculo sirve para el alta y para la actualización, sin dos pasos. El `UPDATE` implícito en el
  `ON CONFLICT` toma el lock de fila: dos transacciones concurrentes para la misma clave se
  serializan ahí, no hay forma de que lean el mismo valor.
- `finance.nextReceiptNumber` (antes `SELECT count(*) + 1 FROM finance.receipt`) ahora llama a
  `org.nextSequenceValue` con `key: "finance.receipt"`. El formato del número
  (`receiptNumber()`, `PREFIJO-000123`) no cambió.

## Supuestos

- `ORG-08` (agrupación de sucursales) no se resuelve en esta historia: su criterio de aceptación
  ("un permiso otorgado sobre un grupo aplica a sus sucursales activas") exige cambiar la
  resolución de permisos de `iam` (`authorize`/`getGrants`) para expandir un grupo a sus
  sucursales — un cambio sobre el núcleo de autorización, no una tabla más. Además la migración de
  `org` ya tiene `app.branch_group` pero sin ninguna tabla de membresía (qué sucursal pertenece a
  qué grupo) — el hueco es más grande de lo que decía `pendientes.md`. Queda para cuando se decida
  encarar con más cuidado, no apurado dentro de este bloque.

## Cómo verificar

```bash
pnpm --filter @aurea/module-org test
pnpm --filter @aurea/module-finance test
pnpm --filter api test -- --run collections.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Dos llamadas concurrentes a `nextSequenceValue` para la misma clave devuelven valores
      distintos y consecutivos.
- [ ] Un recibo nuevo usa el número real de la secuencia, no un conteo de filas.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `ORG-08` (agrupación de sucursales) — ver Supuestos.
- `ORG-03` (horarios/feriados) y `ORG-10` (vista consolidada) no se tocan acá.
