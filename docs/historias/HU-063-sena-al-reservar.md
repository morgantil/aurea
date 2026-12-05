| Campo         | Valor                                       |
| ------------- | ------------------------------------------- |
| **Módulo**    | payments + portal + scheduling (trabajador) |
| **Prioridad** | Should (`COB-03`)                           |
| **Estado**    | lista                                       |
| **Cubre**     | `COB-03`                                    |

## Propósito

Si el negocio lo pide, reservar un turno online exige pagar una seña. Si no se paga a tiempo, el
turno se libera solo — nadie tiene que acordarse de cancelarlo a mano.

`HU-053` ya dejó preparado el modelo de datos para esto (`payments.payment_intent.purpose =
'deposit'` y `appointment_id`, sin usar todavía) — esta historia es exactamente ese "flujo nuevo
que llena esos campos ya existentes, no una migración nueva" que su propia historia anticipaba.

## Contrato

```http
POST /v1/payments/deposit-policies
{ "amountMinor": "5000", "serviceId"? }      -- sin serviceId: política general del negocio
→ 201 { id }

GET /v1/payments/deposit-policies
→ 200 { policies: [...] }

POST /v1/payments/deposit-policies/:id/deactivate
→ 200 { id, active: false }
```

`POST /v1/portal/appointments` (reserva existente, sin cambio de ruta) ahora puede devolver, si
el servicio tiene seña configurada:

```json
{
  "appointmentId": "...",
  "startsAt": "...",
  "endsAt": "...",
  "deposit": {
    "paymentIntentId": "...",
    "initPoint": "...",
    "amountMinor": "5000",
    "expiresAt": "..."
  }
}
```

Permiso nuevo: `payments.deposit_policy.write` (alcance negocio, `sensitive: true` — es una
política de precios, mismo criterio que `catalog.price.write`).

## Qué pasa si no se paga a tiempo

Un nuevo trabajo programado (`payments.expire_deposits`, cada pocos minutos) busca intentos de
seña vencidos y sin pagar, y cancela el turno asociado con `scheduling.changeAppointmentStatus`
— la misma función de siempre, así que todo lo que ya reacciona a un turno cancelado (cancelar
sus recordatorios, ofrecerlo a la lista de espera) sigue funcionando sin tocar nada de eso.

## Escenarios

```gherkin
Escenario: reservar un servicio sin seña configurada no cambia nada
  Dado un servicio sin política de seña
  Cuando se reserva un turno
  Entonces la respuesta no incluye "deposit", igual que siempre

Escenario: reservar un servicio con seña devuelve el link de pago
  Dado un servicio con una política de seña de $50
  Cuando se reserva un turno de ese servicio
  Entonces la respuesta incluye un "deposit" con el link de Mercado Pago y el importe

Escenario: pagar la seña a tiempo no cambia el turno
  Dado un turno reservado con seña pendiente
  Cuando Mercado Pago confirma el pago por webhook
  Entonces el turno sigue reservado tal cual, y la cuenta corriente del paciente refleja el pago

Escenario: no pagar a tiempo libera el turno
  Dado un turno reservado con seña pendiente, vencida
  Cuando corre el trabajo programado de vencimientos
  Entonces el turno queda cancelado y el intento de seña también, y el horario vuelve a estar
    disponible

Escenario: la política de un servicio puntual gana sobre la general del negocio
  Dado un negocio con una política general y una política puntual para un servicio
  Cuando se reserva ese servicio
  Entonces se usa el importe de la política puntual

Escenario: solo con el permiso se puede configurar una política
  Cuando alguien sin `payments.deposit_policy.write` intenta crear una
  Entonces se rechaza con 403
```

## Supuestos (regla 2 de `AGENTS.md`)

- **No se inventó un estado nuevo de turno.** El turno reservado con seña pendiente sigue en
  `scheduled` (el mismo de siempre): ya ocupa el horario y bloquea a otros desde que se crea, que
  es lo que de verdad importa para no pisarse con otra reserva. Agregar un estado
  `pending_deposit` paralelo hubiera significado tocar seis archivos de cinco módulos distintos
  que ya enumeran los estados "activos" de un turno a mano (`iam`, `records`, `retention`,
  `scheduling`, `portal`) — un costo y un riesgo mucho mayor que lo que pide esta historia, para
  una diferencia que ya se puede saber mirando si el turno tiene un intento de seña sin pagar.
- **El importe es fijo, no un porcentaje del precio.** El documento funcional no dice cómo se
  calcula la seña. Un monto fijo por política es lo más simple que cumple "con política por
  negocio y por oferta"; un porcentaje queda para cuando se pida de verdad.
- **Vencimiento fijo: 30 minutos.** Tampoco está especificado. Es el mismo criterio que ya usan
  otras historias de esta sesión (umbral del 80 % en `HU-058`, por ejemplo): un valor razonable,
  documentado, no inventado como si fuera un requisito del análisis funcional.
- **Un pago rechazado no cancela el turno al instante** — solo lo hace el vencimiento. El
  paciente puede reintentar mientras no se haya cumplido el plazo. Cancelar apenas se rechaza no
  lo pidió esta historia.
- **El webhook no cambió.** `handleMercadoPagoWebhook` nunca miraba `purpose`: acredita igual a
  la cuenta corriente del paciente (`finance.registerPayment`) sea seña o saldo. Una seña pagada
  es plata real que el negocio cobró, así que entra al mismo libro mayor de siempre.
- **Si el turno ya cambió de estado (atendido, cancelado a mano) antes de que venza la seña**, el
  trabajo programado no fuerza la cancelación — `changeAppointmentStatus` ya rechaza una
  transición inválida, y el trabajador lo registra y sigue con el resto sin romperse.

## Cómo verificar

1. Crear una política de seña para un servicio.
2. Reservar un turno de ese servicio desde el portal: la respuesta trae el link de pago.
3. Simular el webhook aprobado: la cuenta corriente del paciente refleja el pago, el turno sigue
   igual.
4. Reservar otro turno del mismo servicio, no pagar, y llamar directamente a
   `expirePendingDeposits` + la cancelación que dispara: el turno queda cancelado.

## Criterios de aceptación

- Reservar un servicio con política de seña devuelve el link de pago y el importe.
- Pagar la seña acredita la cuenta corriente, sin tocar el estado del turno.
- No pagar a tiempo cancela el turno automáticamente.
- La política de un servicio puntual tiene prioridad sobre la general.
- Solo quien tiene el permiso puede configurar políticas.

## Fuera de alcance

- Seña como porcentaje del precio.
- Cancelación instantánea al rechazar el pago (solo el vencimiento libera).
- Pantalla propia para configurar políticas (API primero).
- Un estado de turno dedicado para "reservado con seña pendiente".
