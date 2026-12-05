| Campo         | Valor                                   |
| ------------- | --------------------------------------- |
| **Módulo**    | web (comms)                             |
| **Prioridad** | Should (`COM-08`, la mitad de pantalla) |
| **Estado**    | lista                                   |

## Propósito

`HU-061` dejó el backend de la bandeja de conversaciones listo (mensaje entrante resuelto por
teléfono, hilo por paciente/canal, responder desde el sistema), explícitamente sin pantalla —
"API primero, pantalla después". Esta historia agrega esa pantalla, dentro de la misma de
Comunicación que ya existía, no como una pantalla nueva aparte.

## Qué se construyó

Dentro de `Comunicacion.tsx`, una vez elegido un paciente, una sección nueva "Conversación con
{paciente}" con:

- Selector de canal (`whatsapp`/`sms`).
- El hilo completo (`GET /v1/comms/conversations/:patientId/:channel`), entrantes y salientes
  en orden, cada uno como una burbuja con quién lo escribió, su estado y la hora.
- Un cuadro de texto y un botón para responder (`POST .../reply`), que respeta consentimiento,
  supresión y cupo del plan exactamente igual que cualquier otro mensaje (ya lo hacía el
  backend desde `HU-061`; la pantalla no agrega ninguna regla nueva).

## Verificado en el navegador, de punta a punta

Con el negocio de demostración (`demo@aurea.local`) contra la base real: elegir un paciente,
responder desde el hilo, ver la burbuja nueva aparecer con su estado "En cola" y la hora. Sin
errores de consola.

**Bug encontrado y corregido en el camino**: la sección "Mensajes de {paciente}" de arriba (el
historial general, todos los canales mezclados, que ya existía) no se actualizaba después de
responder desde el hilo nuevo — solo se refrescaba al enviar por la vía de plantillas de más
arriba. Se corrigió para que `responder()` también refresque esa lista, igual que ya hacía
`enviar()`.

## Supuestos (regla 2 de `AGENTS.md`)

- **Misma pantalla, no una nueva.** La bandeja vive dentro de "Comunicación" porque ya existía
  el flujo de elegir paciente ahí — duplicar esa búsqueda en una pantalla aparte hubiera sido
  repetir trabajo sin ganar nada.
- **Solo `whatsapp`/`sms` en el selector** — igual que el backend, `email`/`internal` no tienen
  mensajes entrantes.
- **Sin paginación del hilo.** El backend ya limita a 50 mensajes (`HU-061`); una conversación de
  un paciente puntual no llega a necesitar más por ahora.

## Cómo verificar

1. Entrar como `demo@aurea.local` (o cualquier usuario del negocio), ir a "Mensajes"
   (Comunicación).
2. Elegir un paciente.
3. En "Conversación con...", escribir una respuesta y mandarla: aparece como burbuja saliente,
   "En cola".
4. La sección "Mensajes de..." de arriba también refleja el envío nuevo.

## Criterios de aceptación

- El hilo muestra entrantes y salientes en orden, distinguibles.
- Responder encola el mensaje y lo refleja en el hilo sin recargar la página.
- El historial general también se actualiza al responder desde el hilo.

## Fuera de alcance

- Lista de conversaciones (qué pacientes escribieron) — hoy se entra por el mismo buscador de
  paciente que ya tenía la pantalla.
- Notificación en tiempo real de un mensaje entrante nuevo (sondeo o websocket).
