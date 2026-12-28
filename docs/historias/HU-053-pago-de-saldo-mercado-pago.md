| Campo         | Valor                              |
| ------------- | ---------------------------------- |
| **Módulo**    | payments (nuevo) + POR + FIN       |
| **Prioridad** | Should (`POR-04`)                  |
| **Estado**    | lista                              |
| **Cubre**     | `POR-04` (alcance: saldo, no seña) |

## Propósito

Pagar el saldo pendiente desde el portal del paciente, con Mercado Pago, y que el pago aprobado
se refleje en la cuenta corriente sin que nadie del consultorio tenga que tocar nada.

El módulo `payments` existía como scaffold vacío desde el principio del proyecto — esta es su
primera historia real, igual que pasó con `hr` en `HU-044`.

## Contrato

```http
POST /v1/portal/payments
→ 201 { paymentIntentId, initPoint }
# initPoint: URL de Mercado Pago a la que se redirige al paciente para pagar

POST /v1/payments/webhooks/mercadopago   (sin sesión — lo llama Mercado Pago)
{ "type": "payment", "data": { "id": "..." } }
→ 200 (siempre, aunque el pago no corresponda a nada conocido — Mercado Pago reintenta si no
  responde 200, y un pago de otro sistema no es un error nuestro)
```

Nada más cambia: `GET /v1/portal/me` (saldo) y `GET /v1/finance/patients/:id/account` ya existen
y reflejan el pago apenas se acredita, por el mismo mecanismo que un cobro en efectivo.

## Escenarios

```gherkin
Escenario: el paciente paga su saldo y la cuenta se actualiza sola
  Dado un paciente con saldo pendiente
  Cuando inicia el pago desde el portal, completa el pago en Mercado Pago y Mercado Pago avisa
    por el webhook que fue aprobado
  Entonces su cuenta corriente baja ese importe, sin que nadie del consultorio intervenga

Escenario: un paciente sin saldo no puede iniciar un pago
  Cuando pide pagar sin tener saldo pendiente
  Entonces se rechaza: no hay nada que cobrarle

Escenario: el webhook es idempotente
  Cuando Mercado Pago avisa dos veces el mismo pago aprobado (reintento normal del proveedor)
  Entonces la cuenta se acredita una sola vez

Escenario: un pago rechazado no toca la cuenta
  Cuando el paciente intenta pagar y Mercado Pago lo rechaza
  Entonces la cuenta corriente sigue igual, y se puede reintentar
```

## Supuestos (regla 2 de AGENTS.md)

- **Alcance: saldo total, no seña por turno**. El análisis funcional dice "pago de la seña o del
  saldo" — esta historia resuelve la mitad más simple y la deja **abierta** para la otra sin
  rehacer nada: `payments.payment_intent` ya tiene `purpose` (`'balance'` hoy, `'deposit'`
  reservado) y `appointment_id` (nulo hoy, para cuando un pago esté atado a un turno puntual). El
  día que se pida seña al reservar, es un flujo nuevo que llena esos campos ya existentes, no una
  migración nueva.
- **El pago aprobado usa el mecanismo de cobro que ya existía**: `finance.registerPayment`, con
  un método nuevo (`'online'`) agregado a la lista que ya tenía `cash`/`card`/`transfer`/`other` —
  no se escribió contabilidad nueva, el mismo libro mayor de siempre, con su propia prueba de
  invariantes.
- **Resolver el negocio desde un webhook sin sesión**: igual que `portal.authenticate` resuelve el
  negocio a partir de un token sin cabecera de tenant, el webhook busca el `payment_intent` por su
  `external_id` en una transacción de plataforma (`withPlatformTx`) y de ahí saca el `tenant_id` —
  mismo patrón ya usado, no uno nuevo.
- **Sucursal del pago**: un pago desde el portal no está atado a una sucursal elegida por el
  paciente — se usa la primera sucursal activa del negocio, igual criterio que ya usa el portal
  para reservar un turno (`datos.branches[0]`). `finance.payment` exige una sucursal por diseño
  anterior a esta historia; no se cambió esa exigencia.
- **El webhook siempre responde 200**, incluso si el pago no corresponde a ningún
  `payment_intent` conocido (podría ser de otra integración de la misma cuenta de Mercado Pago, o
  un reintento tardío de uno ya cancelado) — devolver error ahí haría que Mercado Pago reintente
  indefinidamente algo que nunca va a coincidir.
- **Proveedor detrás de un puerto** (`PaymentPort`), mismo criterio que ya usan `comms` y
  `billing`: adaptador simulado en las pruebas, Mercado Pago real por variable de entorno
  (`MERCADOPAGO_ACCESS_TOKEN`). En desarrollo, sin esa variable, el puerto simulado permite probar
  todo el flujo sin pegarle a la API real.

## Cómo verificar

1. Con un paciente con saldo, `POST /v1/portal/payments` → devuelve un `initPoint` de Mercado
   Pago real (con las credenciales de prueba) y un `paymentIntentId`.
2. Simular la notificación del webhook con el pago aprobado → la cuenta corriente del paciente
   baja el importe pagado, con un asiento nuevo en el libro mayor que balancea.
3. Mandar la misma notificación dos veces → se acredita una sola vez.
4. Sin saldo pendiente, intentar pagar → se rechaza con un mensaje claro.
5. Correr `node tools/db/check-invariants` (o el chequeo de invariantes de finanzas) después de
   todo lo anterior → sigue en cero.

## Criterios de aceptación

- El pago aprobado actualiza la cuenta corriente sin intervención manual.
- El mismo aviso de pago, repetido, no duplica el crédito.
- Un pago rechazado no modifica la cuenta.
- Los invariantes de `finance` (todo asiento balancea) siguen en verde con pagos online de por
  medio.

## Fuera de alcance

- Seña al reservar un turno (`appointment_id`/`purpose: 'deposit'` quedan en el modelo, sin
  flujo todavía).
- Otros medios de pago online además de Mercado Pago.
- Reintegros/devoluciones de un pago online ya acreditado.
- Factura fiscal por el pago (`COB`, sigue bloqueada por AFIP).
