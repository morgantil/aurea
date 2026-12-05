| Campo         | Valor              |
| ------------- | ------------------ |
| **Módulo**    | payments + finance |
| **Prioridad** | Should (`COB-06`)  |
| **Estado**    | lista              |
| **Cubre**     | `COB-06`           |

## Propósito

Devolverle a un paciente, total o parcialmente, un pago que ya se le acreditó online con
Mercado Pago — con el movimiento contable que corresponde (no solo marcar algo), un motivo
obligatorio y quedando todo registrado para consultarlo después.

## Contrato

```http
POST /v1/payments/:id/refund      -- :id es el payment_intent, no el pago de Mercado Pago
{ "reason": "el paciente canceló el tratamiento", "amount": "150.00" }   -- amount es opcional: sin él, reembolsa todo lo que quede disponible
→ 201 { refundId, amountMinor, entryId }
```

Permiso nuevo: `payments.refund.write` (alcance sucursal, `sensitive: true` — mueve dinero hacia
afuera, mismo criterio que ya tiene `finance.payment.reverse`). Solo `admin` lo tiene por
defecto.

## Escenarios

```gherkin
Escenario: reembolso total de un pago acreditado
  Dado un payment_intent en "paid" por $150
  Cuando se pide el reembolso completo con un motivo
  Entonces Mercado Pago lo aprueba, se genera el asiento compensatorio (la cuenta del paciente
    vuelve a subir, la contrapartida de banco baja) y el payment_intent queda en "refunded"

Escenario: reembolso parcial
  Dado el mismo payment_intent
  Cuando se pide un reembolso de $50
  Entonces el asiento es por $50, el payment_intent sigue en "paid" (todavía queda $100 por
    reembolsar) y queda registrado en payments.refund

Escenario: no se puede reembolsar más de lo disponible
  Dado un payment_intent con $50 ya reembolsados de $150
  Cuando se pide reembolsar $150 más
  Entonces se rechaza: solo quedan $100 disponibles

Escenario: no se puede reembolsar sin motivo
  Cuando se pide un reembolso sin "reason"
  Entonces se rechaza

Escenario: no se puede reembolsar un pago que nunca se acreditó
  Dado un payment_intent en "pending" o "rejected"
  Cuando se pide reembolsarlo
  Entonces se rechaza: no hay nada que devolver

Escenario: el proveedor rechaza el reembolso
  Dado un pago acreditado
  Cuando Mercado Pago rechaza la solicitud de reembolso
  Entonces no se genera ningún asiento ni se registra nada — se informa el rechazo

Escenario: hace falta el permiso
  Cuando alguien sin `payments.refund.write` lo pide
  Entonces se rechaza con 403
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Lo inicia el negocio, no el paciente.** El portal del paciente no tiene esta acción — es una
  decisión del consultorio, con un permiso sensible, igual que anular un cobro en efectivo.
- **La llamada a Mercado Pago es síncrona.** La API de reembolsos de Mercado Pago responde en el
  momento (a diferencia del checkout, que es un redirect asíncrono) — no hace falta un webhook
  nuevo ni esperar una confirmación posterior.
- **El asiento contable es el espejo exacto de `registerPayment`**: debita la contrapartida
  (banco/caja según el medio) y acredita la cuenta del paciente, por el importe reembolsado. Se
  agregó `finance.refundPayment`, reutilizando `ensureAccount`/`postJournal` tal cual existían,
  sin tocar `registerPayment`.
- **No se compara ni valida el estado del pago en Mercado Pago antes de llamar al reembolso.** Si
  Mercado Pago lo rechaza (por ejemplo, porque ya estaba reembolsado desde otro lado), se informa
  el rechazo tal cual — no se inventa una conciliación previa para esta historia.
- **Ventana de carrera conocida, no cerrada**: entre leer cuánto queda disponible y escribir el
  reembolso hay dos llamadas a Postgres separadas (la real a Mercado Pago queda afuera de la
  transacción, mismo criterio que ya usa `createBalancePayment`). Dos reembolsos simultáneos del
  mismo `payment_intent` podrían, en teoría, superponerse. Es una acción manual de poca frecuencia
  (no un webhook de alto volumen); se documenta en vez de agregar un `SELECT ... FOR UPDATE` que
  nadie pidió.
- **Sin pantalla propia.** Mismo patrón que ya usó `COB-07`: API primero. Un botón de "reembolsar"
  en alguna pantalla de cobros queda para cuando se construya.
- **`payments.refund` es de solo lectura una vez creado** (sin `UPDATE`/`DELETE` otorgado): es un
  registro de auditoría, no un estado editable.

## Cómo verificar

1. Pagar el saldo de un paciente con el adaptador de memoria (como en las pruebas de `HU-053`).
2. `POST /v1/payments/:intentId/refund` con un motivo y sin `amount`: reembolsa todo, el
   `payment_intent` queda en `refunded`, la cuenta del paciente vuelve a mostrar el saldo.
3. Repetir con un pago nuevo pidiendo un `amount` menor al total: queda en `paid`, con el saldo
   reembolsado reflejado y un segundo reembolso puede completar el resto.
4. Pedir un tercer reembolso que exceda lo disponible: 412.
5. `GET /v1/finance/invariants` después de todo lo anterior: sigue en cero.

## Criterios de aceptación

- Un reembolso (total o parcial) de un pago acreditado genera el asiento compensatorio y
  actualiza el estado del `payment_intent`.
- No se puede reembolsar más de lo que queda disponible, ni sin motivo, ni un pago que nunca se
  acreditó.
- Solo quien tiene `payments.refund.write` puede pedirlo.
- Un rechazo del proveedor no deja ningún rastro contable a medias.

## Fuera de alcance

- Pantalla propia para pedir el reembolso.
- Reembolso iniciado por el paciente desde el portal.
- Cerrar la ventana de carrera entre dos reembolsos simultáneos del mismo pago.
