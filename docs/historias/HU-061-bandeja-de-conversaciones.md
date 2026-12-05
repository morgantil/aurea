| Campo         | Valor             |
| ------------- | ----------------- |
| **Módulo**    | comms + crm       |
| **Prioridad** | Should (`COM-08`) |
| **Estado**    | lista             |
| **Cubre**     | `COM-08`          |

## Propósito

Cuando un paciente contesta un WhatsApp o un SMS, que no se pierda: resolverlo contra su ficha
por el número de teléfono, guardarlo en el hilo de esa conversación y poder responderle desde el
sistema — sin mezclar su respuesta con la cola de envíos salientes normales.

**Alcance de esta historia: API, no pantalla.** Mismo patrón que ya se usó para `AGE`/`DOC`
(API primero, pantalla después) y para `COB-07` (operación por API sin UI propia todavía). La
pantalla de bandeja queda para una historia aparte.

## Por qué se resuelve por teléfono entre todos los negocios, no por sucursal

Igual que Mercado Pago (`HU-059`), hoy hay **una sola cuenta de Twilio** para toda la plataforma
(`TWILIO_ACCOUNT_SID`/`TWILIO_API_KEY_*`, sin credenciales por negocio). El número de WhatsApp/SMS
al que escribe el paciente es el mismo para todos los negocios que usan AUREA. Por eso, igual que
ya hace el webhook de estado (`HU-056`), el mensaje entrante se resuelve contra `crm.patient` en
una transacción de plataforma (`withPlatformTx`), no contra el negocio de quien llama al webhook
(no hay sesión: lo llama Twilio).

## Contrato

```http
POST /v1/comms/webhooks/twilio/inbound     (sin sesión — lo llama Twilio, firma verificada)
{ "MessageSid", "From", "To", "Body" }
→ 204 (siempre que la firma sea válida; si no hay paciente con ese teléfono, se descarta sin error)

GET /v1/comms/conversations/:patientId/:channel
→ 200 { thread: [ { direction: "inbound"|"outbound", body, address, status, createdAt }, ... ] }
  -- en orden cronológico, canal = "sms" | "whatsapp"

POST /v1/comms/conversations/:patientId/:channel/reply
{ "body": "Te esperamos el martes a las 10" }
→ 201 { messageId, status }      -- mismo permiso que enviar un mensaje: comms.message.send
```

`enqueueMessage` (ya existente) ahora acepta `body` en vez de `templateCode` para un envío
puntual sin plantilla — la respuesta de un hilo no tiene por qué tener una plantilla preaprobada
detrás. Todo lo demás (consentimiento, horario de silencio, supresión, cupo del plan) se aplica
exactamente igual que a cualquier otro mensaje: una respuesta de un hilo no es un envío especial.

## Escenarios

```gherkin
Escenario: un paciente conocido escribe y queda en su hilo
  Dado un paciente con teléfono registrado
  Cuando Twilio avisa un mensaje entrante de ese número
  Entonces el mensaje queda en comms.inbound_message del negocio de ese paciente
  Y aparece en GET /v1/comms/conversations/:patientId/:channel

Escenario: un número desconocido no genera ningún registro
  Cuando Twilio avisa un mensaje entrante de un número que no es de ningún paciente
  Entonces no se guarda nada, en ningún negocio, y el webhook igual responde 204

Escenario: el mismo aviso repetido no duplica el mensaje
  Cuando Twilio reintenta el mismo MessageSid
  Entonces el hilo tiene una sola entrada para ese mensaje

Escenario: el hilo mezcla entrantes y salientes en orden
  Dado un recordatorio enviado y una respuesta del paciente después
  Cuando se consulta el hilo
  Entonces aparecen los dos, en el orden en que ocurrieron

Escenario: responder desde el sistema respeta el consentimiento
  Dado un paciente que pidió no ser contactado
  Cuando el negocio le responde desde el hilo
  Entonces el envío queda suprimido, igual que cualquier otro mensaje a ese paciente

Escenario: sin firma válida, el webhook se rechaza
  Cuando el aviso no trae la firma correcta de Twilio
  Entonces se responde 403 y no se procesa nada
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Números repetidos entre negocios: ambigüedad conocida, no resuelta.** Si dos pacientes de dos
  negocios distintos tienen registrado el mismo número (normalizado a los últimos 10 dígitos,
  igual criterio que ya usa `crm.normalizePhone`), la búsqueda cruzada toma el primero que
  encuentra. Mismo tipo de límite que ya tiene `COB-07` por la cuenta compartida — no inventado
  acá, heredado de la misma causa.
- **Número desconocido: se descarta, no hay bandeja de "no identificados".** Construir una
  bandeja para mensajes sin paciente conocido es una pieza nueva (¿quién la mira? ¿de qué
  negocio?) que esta historia no pide.
- **La respuesta usa el mismo mecanismo de envío de siempre** (`enqueueMessage`, ahora con `body`
  opcional en vez de `templateCode`): mismo consentimiento, misma supresión, mismo cupo del plan
  (`COM-09`), mismo despacho cada minuto del trabajador (no es instantáneo, se encola como
  cualquier otro mensaje).
- **`GET /v1/comms/conversations/...` queda sin permiso propio**, mismo criterio ya existente en
  este módulo para `GET /v1/comms/patients/:id/messages` y `GET /v1/comms/messages/:id/trail` —
  no es una decisión nueva de esta historia, es seguir la misma línea ya trazada.
- **Solo WhatsApp y SMS** (no hay "inbound" de email ni de canal interno — no tiene sentido para
  esos canales).
- **Sin respuesta automática (TwiML).** El webhook solo reconoce el mensaje (204); contestar es
  una acción del negocio desde el hilo, no algo que Twilio dispare en el momento.

## Cómo verificar

1. Crear un paciente con teléfono.
2. Simular (en pruebas) o mandar de verdad (con el sandbox de WhatsApp) un mensaje al número de
   Twilio desde ese teléfono.
3. `GET /v1/comms/conversations/:patientId/whatsapp`: aparece el mensaje entrante.
4. `POST .../reply` con un texto: queda encolado y el trabajador lo despacha dentro del minuto.
5. Repetir el mismo `MessageSid` del paso 2: no se duplica.

## Criterios de aceptación

- Un mensaje entrante de un paciente conocido queda en su hilo, en el negocio correcto.
- Un número desconocido no genera ningún registro ni error.
- El mismo `MessageSid` repetido no duplica el mensaje.
- El hilo intercala entrantes y salientes en orden cronológico.
- Responder respeta consentimiento, supresión y cupo, igual que cualquier mensaje.
- Sin firma válida, el webhook rechaza con 403.

## Fuera de alcance

- Pantalla de bandeja de conversaciones.
- Bandeja para números no identificados.
- Respuesta automática (TwiML) desde el propio webhook.
- Credenciales de Twilio por negocio (desbloquearía resolver por sucursal en vez de por teléfono
  cruzando todos los negocios).
