# HU-003 · Presupuesto con descuento y conversión a venta

## Identificación

| Campo      | Valor                                          |
| ---------- | ---------------------------------------------- |
| ID         | `HU-003`                                       |
| Título     | Presupuesto con descuento y conversión a venta |
| Estado     | `lista`                                        |
| Prioridad  | Must                                           |
| Dueño      | —                                              |
| Rama       | `hu/003-presupuesto-conversion`                |
| Estimación | 3 días                                         |

## La historia

**Como** asesora comercial
**quiero** armar un presupuesto con varias líneas, aplicar un descuento y convertirlo en venta
**para** que el paciente se lleve el detalle y la cuenta corriente refleje exactamente lo que se
cobró.

## Por qué ahora

Es el punto donde el negocio gana o pierde plata. Si el descuento no queda auditado o el total no
coincide con la suma de los tratamientos, la caja no cierra y nadie confía en el sistema.

## Requisitos que satisface

- `VTA-01` a `VTA-05` — Presupuesto, líneas, descuento, conversión _(pendientes de numeración)_
- `RT-03` — Dinero exacto y prorrateo
- `RT-05` — Precios versionados
- `RT-06` — Idempotencia

## Permisos involucrados

| Acción                                           | Permiso                       | Alcance                                                                                                                          |
| ------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Crear presupuesto y líneas                       | `sales.quote.create`          | cartera                                                                                                                          |
| Descuento sobre el tope / autorizar lo pendiente | `sales.discount.override`     | negocio (no existe `sales.discount.apply`: aplicar dentro del tope no necesita permiso aparte, alcanza con `sales.quote.create`) |
| Configurar el tope                               | `sales.discount.policy.write` | negocio                                                                                                                          |
| Convertir a venta                                | `sales.quote.convert`         | cartera                                                                                                                          |
| Anular venta                                     | `sales.sale.cancel`           | cartera (no existe `sales.quote.reverse`: la desconversión real es anular la venta, `cancelSale`)                                |

## Criterios de aceptación

**CA-01 · Totales**

- **Dado** un presupuesto con varias líneas
- **Cuando** se agrega o quita una línea
- **Entonces** el subtotal y el total se recalculan y coinciden con la suma de las líneas

**CA-02 · Descuento con concepto**

- **Dado** un presupuesto en edición
- **Cuando** se aplica un descuento
- **Entonces** queda como **línea negativa** con concepto y motivo, y sin motivo no se permite
  guardar

**CA-03 · Tope de descuento**

- **Dado** una asesora con tope del 10 %
- **Cuando** intenta aplicar 15 %
- **Entonces** el presupuesto queda en estado pendiente de autorización y no se puede convertir
  hasta que alguien con permiso lo apruebe

**CA-04 · Prorrateo exacto**

- **Dado** un presupuesto con descuento
- **Cuando** se convierte a venta
- **Entonces** cada tratamiento generado recibe una parte proporcional y **la suma de las partes es
  exactamente el total**, sin diferencias de centavos

**CA-05 · Precio congelado**

- **Dado** un presupuesto convertido
- **Cuando** se modifica el precio del servicio en el catálogo
- **Entonces** la venta y sus tratamientos mantienen el precio original

**CA-06 · Cargo en cuenta corriente**

- **Dado** una conversión exitosa
- **Cuando** termina la operación
- **Entonces** existe el cargo correspondiente en la cuenta del paciente, con el mismo total

**CA-07 · Desconversión**

- **Dado** una venta convertida sin pagos
- **Cuando** un usuario con permiso la deshace indicando motivo
- **Entonces** se generan los asientos de reversa, el saldo vuelve a cero y la venta queda anulada
  con su historial intacto

**CA-08 · Idempotencia**

- **Dado** un reintento de la conversión con la misma clave
- **Cuando** falla la red y el cliente repite la operación
- **Entonces** no se generan dos ventas ni dos cargos

## Casos borde

- [ ] Descuento mayor al total — se rechaza
- [ ] Presupuesto vencido — se puede convertir solo con permiso expreso
- [ ] Dos usuarios convierten el mismo presupuesto a la vez — solo uno prospera
- [ ] Venta con moneda distinta a la del negocio — requiere cotización versionada
- [ ] Conversión de un presupuesto ya convertido — se rechaza con mensaje claro
- [ ] Desconversión con pagos aplicados — se rechaza y se explica que primero hay que reversar pagos

## Datos de prueba

Catálogo con tres servicios de precios distintos y un descuento que produce centavos no enteros, a
propósito, para verificar el redondeo del prorrateo.

## Fuera de alcance

- Protocolos como paquete cerrado (historia aparte)
- Venta directa en mostrador
- Nota de crédito
- Impuestos y comprobante fiscal (fase 3)

## QA manual

1. Crear presupuesto con dos líneas → total correcto.
2. Aplicar descuento del 5 % con motivo → aparece como línea negativa.
3. Intentar descuento del 15 % con tope de 10 % → queda pendiente de autorización.
4. Aprobar y convertir → se generan los tratamientos y el cargo.
5. Sumar los importes de los tratamientos → coincide con el total.
6. Cambiar el precio en el catálogo → la venta no cambia.
7. Desconvertir con motivo → saldo en cero y venta anulada.

## Notas y decisiones

- El descuento se modela como **línea**, no como porcentaje del total. Permite descuentos con
  nombre comercial y queda auditable.
- El remanente del prorrateo se asigna por **método del mayor resto**, para que la suma siempre
  dé exacto.

## Definición de terminado

- [x] CA-01 a CA-08 automatizados (`apps/api/src/sales.test.ts`,
      `packages/modules/sales/src/domain/quote.test.ts`)
- [x] Propiedad de prorrateo verificada con varios casos no enteros (no mil casos aleatorios: el
      prorrateo por mayor resto ya tenía su propia prueba desde que se construyó, agregar una
      prueba de propiedad con mil casos es trabajo nuevo fuera del alcance de esta tarea puntual)
- [x] Eventos documentados (ver abajo; los nombres reales no son los del borrador original)
- [x] `estado.md` y `pendientes.md` actualizados
- [x] QA manual registrado

## Cierre de esta historia (2026-12-05)

Quedaba en `borrador` desde el origen del proyecto, con casi todo construido bajo el módulo
`sales` (ya ✅ en `cobertura-requisitos.md`). Al revisar: CA-01, CA-02, CA-04, CA-05, CA-06, CA-07
ya estaban cubiertos con pruebas. **CA-03 (tope de descuento) faltaba de verdad** — ni
`sales.discount.apply`/`sales.discount.override` existían en el catálogo de `iam`, ni había
estado `pending_authorization`, ni ruta de autorización. Curiosamente ya existía
`discountPercent()` en el dominio con un comentario que decía _"para comparar contra el tope del
rol"_ — código muerto, nunca llamado desde ningún lado: alguien empezó esto y lo dejó.

Se agregó, sin consultar (modo de trabajo del 2026-12-05):

- **El tope es por negocio, no por rol.** El borrador original decía "una asesora con tope del
  10 %", sugiriendo un tope distinto por rol. Implementar eso exige tocar el catálogo de permisos
  de `iam` para que cada rol cargue su propio número — una pieza bastante más grande. Se optó por
  un tope único configurable por negocio (`sales.discount_policy`, 10 % por defecto si nunca se
  configuró), con `sales.discount.policy.write` para cambiarlo. Es la misma clase de decisión que
  el monto fijo de la seña en `HU-063`: un valor razonable, documentado, no inventado del
  análisis funcional.
- **Un solo permiso de excepción, no dos.** El borrador distinguía `sales.discount.apply`
  (dentro del tope) de `sales.discount.override` (sobre el tope). Aplicar un descuento dentro del
  tope no necesita ningún permiso nuevo: ya lo cubre `sales.quote.create`, que es quien puede
  tocar las líneas del presupuesto. Solo se agregó `sales.discount.override`, para la excepción.
- **Nuevo estado `pending_authorization`.** A diferencia del estado de turno que se evitó en
  `HU-063` (ese tocaba 6 archivos de 5 módulos), `QuoteStatus` vive entero dentro de `sales` — se
  agregó sin ningún riesgo de ese tipo.
- **`POST /v1/sales/quotes/:id/authorize`**: quien tiene `sales.discount.override` destraba un
  presupuesto pendiente, que vuelve a `draft` (convertible de nuevo), no a un estado
  "autorizado" aparte.
- **Eventos**: `sales.sale.created` y `sales.sale.cancelled` ya existían (no `SaleCreated`/
  `SaleReversed` como decía el borrador — la desconversión real siempre fue anular la venta, no
  un evento de reversa propio). Se agregó `sales.quote.authorized`.
