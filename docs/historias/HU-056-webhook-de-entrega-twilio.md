| Campo         | Valor                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Módulo**    | comms (ya existía desde `HU-014`)                                                                                                  |
| **Prioridad** | Should (`COM-07`, completa un requisito ya parcialmente cumplido)                                                                  |
| **Estado**    | lista                                                                                                                              |
| **Cubre**     | `COM-07` (estado real de entrega) — la bandeja de conversaciones (`COM-08`) queda para una historia aparte, ver "Fuera de alcance" |

## Propósito

`COM-07` pide que un envío pueda llegar a "entregado" o "rebotado", con reintento acotado. El
reintento acotado ya existía (`shouldRetry`/`nextAttemptAt`, y desde `HU-055` corre solo). Lo que
faltaba es que un mensaje pudiera _llegar_ a "entregado" o "rebotado": `comms.message.status`
nunca pasaba de `'sent'` por nuestro lado, porque nadie procesaba el aviso que manda el proveedor
después de aceptar el envío. Esta historia agrega ese webhook para Twilio (WhatsApp/SMS, el
adaptador real que ya existe desde `HU-054`) y, con él, que un rebote duro deje de intentarse para
siempre.

## Supuestos (regla 2 de `AGENTS.md`)

- **Un "undelivered" o "failed" posterior al envío se trata siempre como rebote duro**, sin mirar
  el `ErrorCode` de Twilio (hay decenas, documentados como sujetos a cambio). Una supresión de más
  se deshace a mano cuando alguien la note; reintentarle para siempre a una dirección muerta es el
  error que sale más caro. Si en el futuro hace falta distinguir (por ejemplo, un error transitorio
  de red vs. un número que no existe), se revisa esta decisión con la lista real de `ErrorCode` en
  mano, no antes.
- **La firma se valida a mano, sin el SDK de Twilio.** Twilio recomienda usar su SDK porque el
  conjunto de parámetros puede cambiar. Se decidió no sumar el paquete `twilio` completo (trae
  axios, jsonwebtoken, dayjs y más solo para una función) y, en cambio, implementar el algoritmo
  documentado pasando **todos** los parámetros recibidos (nunca un subconjunto elegido a mano, que
  es el error que Twilio señala como más común). El algoritmo es estable desde hace más de una
  década.
- **Sin `TWILIO_AUTH_TOKEN` configurado, el webhook rechaza todo con 403** (falla cerrado), en vez
  de aceptar sin validar. No hay un camino intermedio razonable.
- **La URL se fija por variable de entorno (`API_PUBLIC_URL`), no se reconstruye del `request`.**
  Mismo criterio que ya usa `payments` para el `notificationUrl` de Mercado Pago: evita depender de
  cabeceras de proxy (`X-Forwarded-*`) que esta API todavía no configura (`trustProxy` apagado).
- **La bandeja de conversaciones (`COM-08`) queda para otra historia.** Es un alcance bastante
  más grande (mensajes entrantes, resolver el paciente por teléfono, un hilo con pantalla propia)
  y mezclarlo con el webhook de entrega hubiera roto la regla 1 de `AGENTS.md` (un cambio, una
  historia).

## Contrato

```http
POST /v1/comms/webhooks/twilio/status
Content-Type: application/x-www-form-urlencoded
X-Twilio-Signature: <firma>

MessageSid=SM...&MessageStatus=delivered|undelivered|failed|read|...
```

Siempre responde `204` si la firma es válida (Twilio no necesita saber si procesamos algo) y
`403` si no lo es. Sin ruta nueva de cara al negocio: el estado del mensaje (`GET
/v1/comms/patients/:id/messages`) ya existía, ahora solo puede mostrar más valores.

## Escenarios

```gherkin
Escenario: Twilio confirma la entrega
  Dado un mensaje que ya se mandó (status "sent", con su provider_id)
  Cuando llega el aviso con MessageStatus=delivered y firma válida
  Entonces el mensaje queda "delivered"

Escenario: Twilio informa que no pudo entregar
  Dado un mensaje "sent"
  Cuando llega el aviso con MessageStatus=undelivered y firma válida
  Entonces el mensaje queda "bounced" y su dirección queda suprimida

Escenario: una dirección suprimida no vuelve a recibir nada
  Dado una dirección ya suprimida por un rebote anterior
  Cuando se intenta encolar un mensaje nuevo a esa dirección
  Entonces queda "suppressed", con motivo "dirección con rebote duro"

Escenario: firma inválida
  Cuando llega un aviso sin la firma correcta
  Entonces se responde 403 y no se toca ningún mensaje
```

## Pruebas

- `packages/modules/comms/src/application/twilio-signature.test.ts` (nueva): el algoritmo
  documentado produce la firma esperada; una firma alterada no valida.
- `apps/api/src/comms.test.ts`: webhook con firma válida marca "delivered"; webhook con
  MessageStatus "undelivered" marca "bounced" y suprime la dirección; un mensaje nuevo a esa
  misma dirección queda suprimido; firma inválida responde 403 sin tocar nada.

## Fuera de alcance (queda en `pendientes.md`)

- Bandeja de conversaciones (`COM-08`): mensajes entrantes, hilo por cliente/canal, respuesta
  desde el sistema.
- Distinguir el `ErrorCode` real de Twilio para no suprimir de más.
- Webhooks de entrega para un adaptador de correo real (no existe todavía, ver `HU-054`).
