| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | payments + platform |
| **Prioridad** | Must (`COB-07`)     |
| **Estado**    | lista               |
| **Cubre**     | `COB-07`            |

## Propósito

Detectar cuando Mercado Pago dice que un pago se acreditó pero `payments.payment_intent` no
quedó en `paid` — por ejemplo porque el webhook nunca llegó, o llegó y algo falló al procesarlo.
Sin esto, un pago real que el negocio cobró puede no reflejarse nunca en la cuenta corriente, sin
que nadie se entere.

## Por qué es una operación de plataforma, no por negocio

`COB-07` pide comparar "las operaciones registradas" contra "las informadas por el proveedor".
Hoy, con una sola cuenta de Mercado Pago compartida por `MERCADOPAGO_ACCESS_TOKEN`
(`docs/pendientes.md`, "la firma del webhook usa un único secreto global — debe ser por
conexión"), **un negocio no tiene su propia credencial todavía** (`COB-01` no está construido):
la relación con Mercado Pago la tiene la plataforma, no cada negocio. Por eso la conciliación se
expone como una operación de operador (`requireOperator`, el mismo esquema que ya usan las rutas
de `/v1/platform/*`), no como un reporte dentro de la sesión de un negocio — y por eso puede
haber un hueco **sin negocio conocido todavía**: un pago que Mercado Pago dice aprobado y que no
aparece en ningún `payment_intent` de ningún negocio no tiene, por definición, un `tenant_id` que
mostrar. El día que `COB-01` dé credenciales propias por negocio, esto se puede mover a una
pantalla de "Plan y consumo" como las demás, con el token de ese negocio en vez del global.

## Contrato

```http
GET /v1/payments/reconcile?from=2026-12-01&to=2026-12-31
Authorization: Bearer <token de operador>
→ 200
{
  "checked": 42,
  "gaps": [
    { "providerPaymentId": "mp-123", "tenantId": "...", "amountMinor": "50000",
      "externalReference": "...", "dateApproved": "2026-12-03T10:00:00.000Z",
      "reason": "status_mismatch" },
    { "providerPaymentId": "mp-456", "tenantId": null, "amountMinor": "12000",
      "externalReference": null, "dateApproved": "2026-12-05T08:00:00.000Z",
      "reason": "missing" }
  ]
}
```

`reason`:

- `"missing"`: Mercado Pago dice aprobado y no hay ningún `payment_intent` con ese id ni esa
  referencia — `tenantId` es `null` porque no hay con qué atribuirlo.
- `"status_mismatch"`: hay un `payment_intent` de ese pago, pero su estado no es `paid` —
  `tenantId` es el del negocio al que pertenece.

## Escenarios

```gherkin
Escenario: un pago aprobado y bien reflejado no es un hueco
  Dado un payment_intent en estado "paid" que corresponde a un pago aprobado en Mercado Pago
  Cuando se concilia el período que lo incluye
  Entonces no aparece en los huecos

Escenario: un pago aprobado sin ningún payment_intent es un hueco sin negocio conocido
  Dado un pago que Mercado Pago informa como aprobado en el período
  Y ningún payment_intent de ningún negocio coincide con su id ni su referencia
  Cuando se concilia ese período
  Entonces aparece con reason "missing" y tenantId null

Escenario: un pago aprobado con el intento en otro estado es un hueco con negocio conocido
  Dado un payment_intent que quedó en "pending" (el webhook nunca llegó o falló)
  Y Mercado Pago informa ese mismo pago como aprobado
  Cuando se concilia el período
  Entonces aparece con reason "status_mismatch" y el tenantId correcto

Escenario: solo un operador de plataforma puede conciliar
  Cuando se llama sin token de operador, o con uno inválido
  Entonces se rechaza con 401
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Alcance: aprobados, no todo estado.** Se compara contra lo que Mercado Pago informa como
  `approved` en el rango — es lo único que puede quedar "ausente" de forma dañina (un pago
  rechazado que falte no le cuesta plata a nadie).
- **No se compara el monto.** Si el `payment_intent` existe, está en `paid`, pero el monto no
  coincide con lo que informa el proveedor, esta historia no lo detecta — el documento funcional
  pide detectar lo "ausente", no una auditoría de montos. Documentado como siguiente paso posible,
  no inventado acá.
- **Sin paginar.** El adaptador real pide hasta 100 pagos aprobados del período en una sola
  consulta a la API de búsqueda de Mercado Pago. Alcanza para el volumen actual; paginar si el
  negocio crece es trabajo de otra historia, anotado en `pendientes.md`.
- **Es de solo lectura.** Esta historia detecta y lista — no reintenta el webhook ni acredita
  nada por su cuenta. Qué hacer con un hueco encontrado (reprocesar el webhook a mano, por
  ejemplo) queda para quien lo use, con la información que esto le da.

## Cómo verificar

1. Simular un pago aprobado en Mercado Pago cuya referencia es un `payment_intent` ya pagado:
   `GET /v1/payments/reconcile` no lo lista.
2. Simular un pago aprobado sin ningún `payment_intent` que coincida: aparece con `"missing"` y
   `tenantId: null`.
3. Crear un `payment_intent` en `pending` y simular que Mercado Pago ya lo dio por aprobado (sin
   pasar por el webhook): aparece con `"status_mismatch"` y el `tenantId` del negocio.
4. Llamar sin `Authorization` o con un token inválido: 401.

## Criterios de aceptación

- Un pago aprobado en el proveedor sin reflejo en `payment_intent` se detecta y se lista.
- Un pago aprobado en el proveedor cuyo `payment_intent` no está en `paid` se detecta y se lista,
  con el negocio correcto.
- Un pago bien reflejado no aparece como hueco.
- Solo un operador de plataforma puede pedir la conciliación.

## Fuera de alcance

- Credenciales de Mercado Pago por negocio (`COB-01`).
- Comparación de montos entre lo registrado y lo informado.
- Reintento o corrección automática de un hueco encontrado.
- Paginar más de 100 resultados por consulta.
