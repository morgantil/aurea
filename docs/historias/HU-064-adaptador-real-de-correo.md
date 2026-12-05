| Campo         | Valor                                    |
| ------------- | ---------------------------------------- |
| **Módulo**    | comms                                    |
| **Prioridad** | Should (`COM`, adaptador de correo real) |
| **Estado**    | lista                                    |

## Propósito

El canal `email` nunca tuvo un proveedor real: si Twilio estaba configurado (WhatsApp/SMS), un
envío por `email` directamente **fallaba** (`TwilioAdapter.send()` lanza un error para ese canal
a propósito, Twilio no hace correo). Esta historia agrega el proveedor real para `email` sin
tocar cómo se eligen los de WhatsApp/SMS.

## Decisión tomada sin consultar (a pedido explícito del usuario)

**Proveedor: SendGrid.** Es de Twilio (misma cuenta, mismo tipo de API key que usa `TWILIO_API_KEY_*`
conceptualmente), lo que mantiene consistencia con el resto de `comms`. No se evaluaron otros
proveedores de correo transaccional porque el usuario pidió avanzar sin consultas en bloqueos de
este tipo.

## Qué cambia

`comms.getMessagePort()` dejaba de ser "un solo adaptador para todos los canales" (eso era el
bug: Twilio nunca pudo mandar email, ni iba a poder). Ahora es un **enrutador por canal**:
`whatsapp`/`sms` van al mismo `TwilioAdapter` de siempre; `email` va a `SendGridAdapter` si
`SENDGRID_API_KEY`/`SENDGRID_FROM_EMAIL` están puestas, o a `MemoryAdapter` si no (mismo criterio
de siempre: simulado en desarrollo, real en producción). `internal` sigue sin proveedor externo.

`setMessagePort(...)` (el que usan las pruebas) sigue reemplazando **todo** de una — nada de esto
le afecta, porque nunca pasa por el enrutador.

## Supuestos (regla 2 de `AGENTS.md`)

- **Sin dominio verificado propio.** SendGrid exige verificar el dominio o al menos la dirección
  de origen antes de poder mandar de verdad — eso es una acción del lado del usuario en la
  consola de SendGrid, igual que verificar el teléfono en Twilio para el SMS. Documentado como
  pendiente del usuario, no bloquea el código.
- **Contenido de texto plano, sin HTML todavía.** Las plantillas de `comms.template` guardan
  texto; se manda como `text/plain`. Agregar HTML es una extensión futura si se pide.
- **El id de SendGrid viene del encabezado `X-Message-Id`**, no del cuerpo de la respuesta (la
  API de envío no devuelve cuerpo en el éxito, `202`).
- **Sin webhook de entrega para email todavía.** `HU-056` conectó el de Twilio; un
  `X-Message-Id` guardado hoy no tiene con qué confirmarse. Queda igual que estaba: el mensaje
  llega a `sent` y ahí se queda, hasta una historia que conecte el Event Webhook de SendGrid
  (`twilio-sendgrid-webhooks`), mismo patrón que `HU-056`.

## Cómo verificar

1. Sin `SENDGRID_API_KEY`: un mensaje por `email` se simula (`MemoryAdapter`), igual que siempre.
2. Con la clave puesta (en un entorno real, no en esta sesión): `POST /v3/mail/send` recibe el
   `from`/`to`/`subject`/`body` correctos y el `providerId` devuelto es el `X-Message-Id`.
3. Un envío por `whatsapp`/`sms` sigue yendo a Twilio exactamente igual que antes — no se tocó
   esa selección.

## Criterios de aceptación

- Un envío por `email` ya no falla cuando Twilio está configurado para WhatsApp/SMS.
- `email` y `whatsapp`/`sms` se resuelven de forma independiente, cada uno con su propia
  variable de entorno.
- Sin ninguna credencial de correo, se simula sin romper nada (mismo criterio que el resto del
  proyecto).

## Fuera de alcance

- HTML en el cuerpo del correo.
- Webhook de entrega para email (`Event Webhook` de SendGrid).
- Verificación de dominio (acción del usuario, fuera del código).
