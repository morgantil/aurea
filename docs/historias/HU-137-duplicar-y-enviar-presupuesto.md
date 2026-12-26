# HU-137 · Duplicar presupuesto y enviarlo por correo (VTA-12, VTA-13)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | VTA       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`VTA-12`/`VTA-13`: ninguno de los dos tiene un número explícito propio en
`docs/source/AUREA-Analisis-Funcional-v1.0.md` (no estaban en el documento original); se
agregaron al backlog como hallazgo del relevamiento en vivo de SIAP del 2026-12-26 (ver
`docs/pendientes.md`, auditoría de esa fecha), porque el análisis funcional describe el ciclo de
presupuesto/venta en general sin listar cada acción posible de la pantalla.

**Relevamiento en vivo de SIAP** (misma instancia, cliente real `CORIA, JESICA`, id `15544`):
tanto en el listado de presupuestos por cliente
(`/do.php?controller=quote&screen=list&tab=5&client=15544`, al desplegar una fila) como en el
detalle de un presupuesto ya convertido
(`/do.php?controller=quote&client=15544&quote_id=59684&back=list&screen=view&tab=5`), aparecen
los mismos enlaces de acción: **"Duplicar"** (`action=duplicate`) y **"E-Mail"**
(`action=send_by_mail`), junto a "Ver", "Imprimir", "Seguimiento", "Facturar" y "Mercado Pago". Es
decir: **ambas acciones están disponibles incluso después de convertido el presupuesto en venta**
— no se restringen a presupuestos todavía en borrador.

No se encontró ninguna opción de "ajuste posterior de venta" en esa misma pantalla (`VTA-15`,
documentado como no confirmado en `pendientes.md`).

## Decisión de diseño

**Duplicar (`VTA-12`)**: crea un presupuesto nuevo en estado `draft`, con el mismo cliente,
sucursal, asesor, origen y líneas que el original — sin importar en qué estado esté el original
(`draft`, `converted`, lo que sea), igual que en SIAP. No copia `validUntil`: un presupuesto
duplicado con la misma fecha de vencimiento ya vencida no tendría sentido, y SIAP no muestra
evidencia de qué fecha le pone a la copia, así que se deja sin fecha (el usuario la define si
quiere). Tampoco copia ningún estado de autorización pendiente: la copia siempre arranca limpia.

**Enviar por correo (`VTA-13`)**: se modela como un mensaje **transaccional** del módulo `comms`
(`enqueueMessage`), igual que un recordatorio de turno — el cliente pidió el presupuesto, no es
una comunicación de marketing, así que no exige el consentimiento de `marketing` (`COM-01`). El
cuerpo del correo es el detalle de líneas y el total, formateado con la moneda del presupuesto
(`format` de `@aurea/kernel`, ya usado en el resto del proyecto — nunca un `$` fijo). El destino
lo resuelve `enqueueMessage` solo (correo del cliente en `crm.patient.email`); si el cliente no
tiene correo cargado, falla con el mismo error que cualquier otro envío por `email` sin destino.

**Permiso**: se reutiliza `sales.quote.create` para las dos rutas nuevas — es el mismo permiso que
ya protege agregar una línea a un presupuesto; no se inventa un permiso más granular sin que el
análisis funcional o SIAP distingan ese caso.

## Supuestos

- Ninguna de las dos acciones valida el estado del presupuesto (a diferencia de `convert`, que sí
  lo hace): SIAP las ofrece en cualquier estado, según lo relevado.
- El cuerpo del correo es un resumen en texto plano (líneas + total), no una réplica visual del
  PDF de SIAP — no hay generación de PDF en AUREA todavía, y el criterio de aceptación es que el
  cliente reciba el detalle, no un documento idéntico pixel a pixel.

## Gherkin

```gherkin
Escenario: duplicar un presupuesto crea un borrador nuevo con las mismas líneas
  Dado un presupuesto con dos líneas
  Cuando se duplica
  Entonces existe un presupuesto nuevo en estado "draft" con las mismas líneas y el mismo total

Escenario: duplicar funciona también sobre un presupuesto ya convertido
  Dado un presupuesto ya convertido en venta
  Cuando se duplica
  Entonces se crea un presupuesto nuevo en estado "draft", sin tocar la venta original

Escenario: enviar por correo encola un mensaje transaccional con el detalle
  Dado un presupuesto con líneas y un cliente con correo cargado
  Cuando se envía por correo
  Entonces se encola un mensaje de canal "email" y tipo "transactional" al correo del cliente
```

## Qué se construyó

- **`packages/modules/sales/src/application/quote.ts`**: `duplicateQuote(context, quoteId,
  restrictToOwner?)` y `sendQuoteByEmail(context, quoteId, restrictToOwner?)`.
- **Rutas nuevas**: `POST /v1/sales/quotes/:id/duplicate` y `POST
  /v1/sales/quotes/:id/send-email` (permiso `sales.quote.create`).
- **`packages/modules/sales/package.json`**: nueva dependencia `@aurea/module-comms`, para
  reutilizar `enqueueMessage` en vez de duplicar la lógica de envío/consentimiento/supresión.

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/sales.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Duplicar un presupuesto crea uno nuevo en `draft` con las mismas líneas y el mismo total,
      sin importar el estado del original.
- [x] Enviar por correo encola un mensaje de canal `email`, tipo `transactional`, al correo del
      cliente.
- [x] Ambas rutas declaran su permiso (`sales.quote.create`) y pasan `check:authz`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Generar un PDF del presupuesto para adjuntar al correo: SIAP lo muestra como vista HTML al
  hacer clic en "E-Mail"/"Imprimir", no se confirmó que adjunte un PDF real; se deja para cuando
  se releve con certeza.
- `VTA-15` (ajuste posterior de venta): sin evidencia en SIAP, documentado en `pendientes.md`.
- `VTA-14` (listado general de presupuestos/ventas con filtros): inconcluso, documentado en
  `pendientes.md`.
