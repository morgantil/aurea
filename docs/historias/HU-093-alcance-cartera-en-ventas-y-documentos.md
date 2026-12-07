# HU-093 · Alcance "cartera" real en ventas y documentos

| Campo         | Valor                                                    |
| ------------- | -------------------------------------------------------- |
| **Módulo**    | VTA / DOC (hallazgo de seguridad, no un `XXX-NN` propio) |
| **Prioridad** | Must                                                     |
| **Estado**    | lista                                                    |

## Propósito

`HU-087` (CLI-08) encontró que el alcance `"cartera"` del catálogo de permisos de `iam` estaba
declarado en varios módulos desde el principio, pero solo se hacía cumplir en `crm.patient`.
`sales.quote.create`, `sales.quote.convert`, `sales.sale.cancel`, `documents.document.read`,
`documents.document.write` y `documents.document.delete` seguían con el mismo hueco: un rol con
alcance `"cartera"` sobre estos permisos podía, en los hechos, operar sobre cualquier cliente del
negocio — no solo los propios.
Esta historia repite el patrón ya construido (`iamEffectiveScope`, `assertPatientInCartera`
exportada por `crm`) en los dos módulos donde el alcance se resuelve igual que en `crm`: por el
`patientId` involucrado en la acción.

**El hallazgo completo es más grande**: una revisión exhaustiva del catálogo encontró 14
permisos con `scope: "cartera"` en 9 módulos, no 4: además de los de `crm` (ya resueltos en
`HU-087`) y los de `sales`/`documents` (esta historia), quedan `scheduling.appointment.write`,
`records.record.write`/`sign`/`amend`/`read`, `comms.message.send`, `portal.token.write` y
`finance.account.read` — todos resolubles con el mismo patrón, por `patientId` — y los de
`engagement` (9 permisos) y `copilot.ask`, que no lo son. Esta historia cierra solo `sales` y
`documents`, los dos ya anunciados; el resto queda detallado en `pendientes.md`.

## Gherkin

```gherkin
Escenario: con alcance de cartera, ventas y documentos de otro cliente dan "no existe"
  Dado un usuario con alcance de cartera
  Y un cliente que no es suyo
  Cuando crea un presupuesto, convierte uno o sube/lee un documento para ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de tenant o sucursal, no cambia nada
  Cuando el mismo usuario con alcance amplio hace lo mismo
  Entonces la acción funciona igual que siempre
```

## Qué se construyó

- `sales.createQuote`/`addQuoteLine`/`convertQuote`/`cancelSale` ganan `restrictToOwner?`: cada
  una ya conocía o podía resolver el `patientId` involucrado (`addQuoteLine` y `cancelSale`
  sumaron `patient_id` a su `SELECT`, que no traían); con el alcance activo, llaman
  `assertPatientInCartera` (exportada por `crm` desde `HU-087`) antes de escribir nada.
- `documents.uploadDocument`/`getDocument`/`listDocuments`/`deleteDocument` con el mismo
  criterio, pero solo cuando `ownerType === "patient"` — los demás tipos de dueño (`record`,
  `appointment`, `sale`, `supplier`, `tenant`) no tienen un cliente al que anclar la
  restricción, así que "cartera" no las acota (supuesto, ver abajo).
- Las rutas de `sales` y `documents` leen `request.iamEffectiveScope` igual que ya hace `crm`, y
  pasan `restrictToOwner` solo cuando el alcance resuelto es `"cartera"`.
- `sales` y `documents` ganan `@aurea/module-crm` como dependencia (no la tenían).

## Supuestos

- La anulación de una venta (`sales.sale.cancel`) usa el `patient_id` de `sales.sale`, no el de
  la venta original si hubiera cambiado — no hay forma de que cambie hoy, así que es el mismo
  dato.
- No se tocó `engagement` ni `copilot`: ahí "cartera" no tiene un único `patientId` al que
  anclar la restricción (una campaña toca un segmento completo; el copiloto responde preguntas
  agregadas). Resolverlo ahí exige decidir qué significa "cartera" para una acción que no es
  sobre un cliente — queda anotado en `pendientes.md`, no se inventa acá.
- Un documento con `ownerType` distinto de `"patient"` no queda restringido por cartera aunque
  el permiso lo sea — no hay cliente al que anclar la regla, y restringir por otro criterio no
  está pedido.

## Cómo verificar

```bash
pnpm --filter api test -- --run sales.test.ts documents.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Con alcance de cartera, crear/convertir un presupuesto o anular una venta de un cliente
      ajeno da `NOT_FOUND`.
- [ ] Con alcance de cartera, subir o leer un documento de un cliente ajeno da `NOT_FOUND`.
- [ ] Con alcance de tenant o sucursal, nada cambia.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries` y las pruebas intermitentes ya
      anotadas, ninguna relacionada).

## Fuera de alcance

- `engagement` y `copilot` — ver Supuestos, queda en `pendientes.md`.
