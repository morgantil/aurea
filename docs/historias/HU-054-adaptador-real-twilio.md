| Campo         | Valor                                                                |
| ------------- | -------------------------------------------------------------------- |
| **Módulo**    | comms (ya existía desde `HU-014`)                                    |
| **Prioridad** | Should (`COM`, adaptador real)                                       |
| **Estado**    | lista                                                                |
| **Cubre**     | adaptador real de WhatsApp y SMS (correo queda fuera, ver supuestos) |

## Propósito

Que un mensaje encolado por `comms` salga de verdad por WhatsApp o SMS, con Twilio, en vez de
quedarse solo en `MemoryAdapter` como pasaba desde que el módulo existe. Sin pantalla ni endpoint
nuevo: el cambio es interno, detrás del mismo `MessagePort` que ya usan `enqueueMessage` y
`dispatchDue`.

## Contrato

No hay ruta nueva. Sigue igual:

```http
POST /v1/comms/messages    (encola, sin cambios)
POST /v1/comms/dispatch    (despacha lo que venció, sin cambios)
```

Lo que cambia es interno: `getMessagePort()` elige `TwilioAdapter` en vez de `MemoryAdapter`
cuando están las tres variables de Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`,
`TWILIO_API_KEY_SECRET`) — mismo criterio que ya usa `payments` con Mercado Pago.

## Escenarios

```gherkin
Escenario: con Twilio configurado, un WhatsApp se envía de verdad
  Dado un mensaje de canal "whatsapp" en cola, vencido
  Cuando se despacha
  Entonces Twilio lo recibe y el mensaje queda "sent" con el id real que devuelve

Escenario: Twilio rechaza el envío
  Dado un número que nunca hizo el "join" al sandbox de WhatsApp
  Cuando se despacha ese mensaje
  Entonces queda "failed" (o se reintenta, según el error), con el motivo real de Twilio, y el
    despacho de los demás mensajes de la cola sigue sin verse afectado

Escenario: un canal que Twilio no maneja no se envía por error
  Dado un mensaje de canal "email" con Twilio real configurado
  Cuando se despacha
  Entonces no se intenta contra la API de Twilio (no es su proveedor) y queda "failed", sin
    reintentar indefinidamente

Escenario: sin credenciales de Twilio, nada cambia
  Dado un entorno de desarrollo sin las tres variables de Twilio
  Cuando se despacha cualquier mensaje
  Entonces usa `MemoryAdapter`, igual que siempre
```

## Supuestos (regla 2 de AGENTS.md)

- **Alcance: WhatsApp y SMS, no correo.** `cobertura-requisitos.md` dice "falta adaptador real de
  correo/WhatsApp" — esta historia resuelve la parte de Twilio (WhatsApp y SMS comparten la misma
  API de Twilio, "Messages"); el correo real queda fuera porque su proveedor natural es otro
  (por ejemplo SendGrid), no Twilio, y no se definió ni se consiguió esa cuenta en esta sesión.
- **Autenticación con API Key, no con Auth Token**, siguiendo la recomendación de la propia guía
  de Twilio ("usar claves de API desde el día uno"): `Authorization: Basic` con
  `TWILIO_API_KEY_SID:TWILIO_API_KEY_SECRET`, con el `TWILIO_ACCOUNT_SID` en la URL.
- **Origen de WhatsApp**: el número de sandbox compartido de Twilio (`whatsapp:+14155238886`,
  público, el mismo para toda cuenta de prueba), salvo que `TWILIO_WHATSAPP_FROM` diga otro — para
  cuando haya un número de WhatsApp propio aprobado por Meta, sin tocar código.
- **SMS necesita `TWILIO_SMS_FROM`** (un número propio comprado). Hoy no existe: la cuenta de
  prueba no deja comprar un número sin verificar antes un teléfono personal del usuario (error
  21404 de Twilio, ver `pendientes.md`). El código queda listo; sin esa variable, un mensaje de SMS
  falla limpio con un motivo claro, en vez de romper el despacho de los demás.
- **Un canal que Twilio no sabe mandar (`email`, `internal`) falla rápido, no reintenta 5 veces
  de más**: el error que tira el adaptador para esos canales incluye la palabra "no existe", que
  `shouldRetry` ya trata como no reintentable (mismo mecanismo que un email inválido, nada nuevo).
- **Selección del puerto por variable de entorno**, mismo criterio que `payments`/`billing`:
  adaptador simulado en las pruebas (`MemoryAdapter`, explícito con `setMessagePort`, no por
  ausencia de variables — así las pruebas no dependen de que el entorno no tenga Twilio puesto),
  adaptador real en producción si están las credenciales.

## Cómo verificar

1. Sin las tres variables de Twilio: corren las pruebas de `comms.test.ts`, comportamiento
   idéntico al de siempre (`MemoryAdapter`).
2. Con las credenciales reales en `.env` y habiendo hecho el `join <código>` del sandbox desde un
   WhatsApp real (pendiente del usuario, ver `pendientes.md`): encolar un mensaje de canal
   `whatsapp` a ese número y despacharlo → llega de verdad al teléfono.
3. Encolar un mensaje de canal `email` con Twilio real configurado y despacharlo → queda `failed`
   en el primer intento, nunca `sent`, y no afecta el despacho de los demás mensajes de la cola.

## Criterios de aceptación

- El puerto elige `TwilioAdapter` solo si las tres variables de Twilio están presentes completas;
  si falta alguna, sigue como antes.
- Un envío que Twilio rechaza queda registrado con el motivo real de Twilio en `last_error`, sin
  romper el despacho de los demás mensajes de la cola (ya lo garantizaba `dispatchDue`, se verifica
  que sigue valiendo con el adaptador real).
- `email`/`internal` nunca llegan a pedirle nada a la API de Twilio.

## Fuera de alcance

- Adaptador real de correo (otro proveedor, no Twilio).
- Compra de un número de SMS propio (depende de que el usuario verifique un teléfono personal en
  Twilio, ver `pendientes.md`) — el código de SMS queda listo para cuando exista.
- Bandeja de conversaciones (`COM-08`) y webhooks de estado de entrega de Twilio (rebote,
  entregado) — hoy el estado queda en `sent` apenas Twilio acepta el envío, no en `delivered`.
- Registro de senders de WhatsApp fuera del sandbox (aprobación de Meta, cuenta de negocio).
