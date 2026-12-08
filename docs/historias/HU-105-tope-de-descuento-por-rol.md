# HU-105 · Tope de descuento por rol y separación pedir/decidir (VTA-04)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | VTA   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`VTA-04` es _Must_: "cada rol tiene un tope. Superarlo deja el presupuesto pendiente de
autorización. → Aceptación: un presupuesto pendiente de autorización no se puede convertir; la
aprobación queda auditada con usuario y fecha." `HU-003`/`0011-sales-discount-authorization.sql`
ya habían construido la mitad — un tope único por negocio, y el presupuesto que lo supera queda
`pending_authorization` sin poder convertirse — dejando anotado explícitamente en la propia
migración: _"el tope es por negocio (no por rol: un tope por rol exigiría tocar el catálogo de
permisos de `iam`, fuera de alcance acá)"_. Esta historia cierra lo que quedó pendiente: el tope
por rol, y las dos partes de la aceptación que todavía no se cumplían — que quien pide el
descuento no sea quien lo autoriza, y que la autorización quede auditada en un lugar consultable.

## Decisión de diseño

**Tope por rol, no un permiso binario nuevo.** `sales.discount.override` ya existe y sigue igual
— sin tope, cualquier descuento se aplica directo. Lo nuevo es `sales.discount_cap_role`: un rol
puede declarar su propio tope en puntos porcentuales. Al cargar un descuento, se busca el tope
más alto entre los roles que tiene el usuario con un tope configurado; si ninguno tiene uno, se
sigue usando el tope del negocio (`sales.discount_policy`, sin cambios) — mismo comportamiento
que antes para quien no tiene ningún rol con tope propio. "Más alto gana" es el mismo criterio
que ya usa la resolución de permisos del proyecto: un usuario tiene la unión de lo que le dan sus
roles, nunca la intersección.

**Separación pedir/decidir, igual que `IAM-11`.** `sales.quote` gana `discount_requested_by`: el
usuario que cargó el descuento que dejó el presupuesto pendiente. `authorizeQuote` ahora rechaza
si quien autoriza es la misma persona que lo pidió — mismo mensaje y mismo criterio que
`iam.decideApproval` (`HU-083`): "quien pide no puede decidir". No se reutilizó el mecanismo
genérico de `iam.approval_request` porque el estado a vigilar ya es el propio presupuesto
(`pending_authorization`); agregar una solicitud de aprobación aparte hubiera sido mantener el
mismo hecho dos veces.

**La auditoría ya existía como mecanismo, solo faltaba usarla acá.** `authorizeQuote` nunca
llamaba a `audit.record` — solo publicaba un evento de dominio, que no es lo mismo que "quedar
auditado con usuario y fecha" de forma consultable. Se agrega el registro, mismo patrón que
`catalog.price.changed` (`HU-084`): antes/después, consultable por `GET
/v1/audit/entity/sales.quote/:id`.

## Gherkin

```gherkin
Escenario: un rol con tope propio más alto permite un descuento mayor sin quedar pendiente
  Dado un rol con tope de descuento del 50 %, por encima del tope del negocio (10 %)
  Cuando un usuario con ese rol carga un descuento del 20 %
  Entonces el presupuesto queda en borrador, no pendiente

Escenario: sin ningún rol con tope propio, rige el tope del negocio
  Cuando un usuario sin ningún rol con tope configurado carga un descuento sobre el tope del
   negocio
  Entonces el presupuesto queda pendiente de autorización, igual que antes de esta historia

Escenario: quien pidió el descuento no puede autorizarlo
  Dado un presupuesto pendiente por el descuento de un usuario
  Cuando ese mismo usuario intenta autorizarlo
  Entonces se rechaza

Escenario: otra persona con el permiso de excepción sí puede autorizarlo, y queda auditado
  Cuando otra persona con `sales.discount.override` autoriza el mismo presupuesto
  Entonces se acepta, el presupuesto vuelve a borrador y se puede convertir, y queda un registro
   de auditoría con quién autorizó y cuándo
```

## Qué se construye

- **Migración `0012-tope-por-rol.sql`**: `sales.discount_cap_role` (rol, tope) y columna
  `sales.quote.discount_requested_by`.
- **`packages/modules/sales/src/application/quote.ts`**: `discountCapPercent` resuelve el tope
  más alto entre los roles con tope propio del usuario, o el del negocio si ninguno tiene uno.
  `addQuoteLine` guarda `discount_requested_by` al dejar el presupuesto pendiente. `authorizeQuote`
  rechaza la autorización de quien pidió el descuento, y registra la autorización en `audit.log`.
  `setDiscountCapForRole`/`getDiscountCapForRole` nuevas.
- **`packages/modules/sales/src/interface/routes.ts`**: `PUT`/`GET
  /v1/sales/discount-policy/roles/:roleId` (`sales.discount.policy.write`, reutilizado).
- **`packages/modules/sales/package.json`**: dependencia nueva de `@aurea/module-audit`.

## Supuestos

- "Más alto gana" entre los roles con tope propio de un usuario — no hay un criterio de
  precedencia distinto en el análisis funcional, y es el mismo criterio que ya usa la resolución
  de permisos del proyecto.
- No se reutilizó `iam.approval_request` (ver Decisión de diseño): el estado del presupuesto ya
  cumple el mismo rol.

## Cómo verificar

```bash
pnpm --filter api test -- --run sales.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un rol con tope propio más alto que el del negocio permite un descuento mayor sin quedar
      pendiente.
- [x] Sin ningún rol con tope propio, rige el tope del negocio (comportamiento previo intacto).
- [x] Un presupuesto pendiente de autorización no se puede convertir.
- [x] Quien pidió el descuento no puede autorizar el mismo presupuesto.
- [x] La autorización queda auditada con usuario y fecha, consultable por
      `GET /v1/audit/entity/sales.quote/:id`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Conectar esto al mecanismo genérico de aprobaciones de `IAM-11` (`iam.approval_request`): el
  estado del presupuesto ya resuelve lo mismo para este caso puntual; `IAM-11` sigue sin ninguna
  acción real que lo use, ver `pendientes.md`.
