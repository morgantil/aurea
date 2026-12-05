| Campo         | Valor           |
| ------------- | --------------- |
| **Módulo**    | payments        |
| **Prioridad** | Must (`COB-01`) |
| **Estado**    | lista           |
| **Cubre**     | `COB-01`        |

## Propósito

Hoy hay **una sola cuenta de Mercado Pago para toda la plataforma** (`MERCADOPAGO_ACCESS_TOKEN`
global). Esta historia le da a cada negocio la opción de configurar su propia credencial, por
sucursal si quiere, con un entorno de prueba y uno de producción que no se mezclan nunca.

## Contrato

```http
POST /v1/payments/credentials
{ "environment": "production", "accessToken": "APP_USR-...", "publicKey": "...", "branchId"? }
→ 201 { id }

GET /v1/payments/credentials
→ 200 { credentials: [ { id, branchId, environment, active, createdAt }, ... ] }
  -- nunca devuelve el token: ni entero ni parcial

POST /v1/payments/credentials/:id/deactivate
→ 200 { id, active: false }
```

Permiso nuevo: `payments.credential.write` (alcance negocio, `sensitive: true`) para las dos
rutas que escriben; la lectura usa el mismo permiso (configurar la pasarela es una acción de
administración, no algo que cualquiera vea).

## Qué cambia en los flujos existentes

- `createBalancePayment` (pago del saldo desde el portal) y `refundBalancePayment` (`HU-060`)
  ahora resuelven primero si el negocio (o la sucursal del pago) tiene una credencial propia
  activa. Si la tiene, la usan. Si no, siguen con el token global de siempre — nadie que ya
  estaba usando el sistema se rompe por esta historia.
- Si el negocio **configuró** al menos una credencial pero ninguna está activa (la desactivó sin
  poner otra), el pago se rechaza con un mensaje claro — nunca cae de vuelta al token global ni a
  una de prueba en su lugar. Eso es literalmente lo que pide el criterio de aceptación de
  `COB-01`.
- El webhook de Mercado Pago (que no tiene sesión ni sabe de qué negocio es hasta que lo
  averigua) ahora también tiene que probar con las credenciales propias configuradas, no solo con
  la global — ver el supuesto de abajo, es la parte más delicada de esta historia.

## Escenarios

```gherkin
Escenario: un negocio sin credencial propia sigue funcionando con la cuenta global
  Dado un negocio que nunca configuró nada
  Cuando paga el saldo de un paciente
  Entonces usa el token global, igual que antes de esta historia

Escenario: un negocio con credencial propia la usa en vez de la global
  Dado un negocio con una credencial de producción activa
  Cuando paga el saldo de un paciente
  Entonces el checkout se crea con ESA credencial, no con la global

Escenario: sin ninguna credencial activa, el pago se rechaza con un mensaje claro
  Dado un negocio que configuró una credencial y la desactivó sin poner otra
  Cuando intenta pagar el saldo
  Entonces se rechaza con un mensaje que explica que no hay credencial activa — nunca se cae al
    token global ni a una de prueba

Escenario: la credencial de una sucursal puntual tiene prioridad sobre la del negocio
  Dado un negocio con una credencial general y otra específica de una sucursal
  Cuando se paga un cargo de esa sucursal
  Entonces se usa la de la sucursal, no la general

Escenario: el token nunca se devuelve
  Cuando se listan las credenciales configuradas
  Entonces la respuesta no incluye el valor del token en ningún campo

Escenario: sin la clave de cifrado del servidor, no se puede guardar una credencial
  Cuando se intenta guardar una credencial sin `CREDENTIALS_ENCRYPTION_KEY` configurada
  Entonces se rechaza — nunca se guarda un secreto sin cifrar
```

## Supuestos (regla 2 de `AGENTS.md`)

- **El token se cifra en reposo** (AES-256-GCM, clave de 32 bytes en `CREDENTIALS_ENCRYPTION_KEY`,
  nunca en el repo — regla 10). No existía ningún mecanismo de cifrado de campo en el proyecto
  todavía; se armó uno chico y específico para esto, no uno genérico para "cualquier secreto
  futuro" que nadie pidió.
- **"Activa" en vez de "entorno activo"**: en lugar de inventar un segundo concepto ("qué entorno
  está en uso" separado de qué credenciales existen), cada negocio puede tener varias
  credenciales guardadas (una de prueba, una de producción) pero **como máximo una activa a la
  vez** por alcance (negocio o sucursal) — la que está activa es, directamente, la que se usa.
  Pasar de prueba a producción es activar la nueva y la vieja queda desactivada sola, en la misma
  transacción. Esto ya cumple "nunca cae a un entorno de prueba silenciosamente": no hay below
  implícito al que caer, solo hay "activa" o "no hay ninguna".
- **El webhook de Mercado Pago, con credenciales por negocio, tiene un problema real sin
  solución limpia sin OAuth.** El aviso del proveedor (`{type, data: {id}}`) no dice de qué
  negocio es — hoy se lo averigua llamando a la API con el token y mirando el
  `external_reference` que devuelve. Con un token por negocio, no se sabe con cuál token llamar
  _antes_ de saber de qué negocio es, y no se sabe de qué negocio es sin llamar. La solución
  correcta de punta a punta es que Mercado Pago sea una integración OAuth ("Marketplace"), donde
  cada autorización por negocio sí viaja en el aviso — eso es una integración bastante más grande
  que configurar un token (alta como aplicación de Mercado Pago, flujo de autorización por
  negocio, refresco de tokens) y **no es lo que pide esta historia**. Para no dejar roto "un
  negocio con token propio nunca puede confirmar sus propios pagos", se prueba el aviso contra
  cada credencial activa configurada (y la global, al final) hasta que una devuelva un pago real
  — los ids de Mercado Pago son globales, así que el primero que lo reconoce es el correcto. Es
  correcto, pero no escala sin límite: documentado en `pendientes.md` como lo que habría que
  resolver con OAuth el día que haya muchos negocios con credencial propia.
- **La conciliación (`COB-07`) queda sin tocar, a propósito.** Sigue mirando solo la cuenta
  global compartida. Un negocio con token propio no se concilia todavía — es un hueco conocido,
  anotado, no inventado como alcance de esta historia.
- **Por sucursal es opcional, por negocio es el caso común.** `branchId` nulo = aplica a todo el
  negocio; una credencial con `branchId` puntual gana por sobre la general cuando el pago es de
  esa sucursal.

## Cómo verificar

1. Sin `CREDENTIALS_ENCRYPTION_KEY`: `POST /v1/payments/credentials` rechaza.
2. Con la clave puesta: guardar una credencial de prueba; `GET` la lista sin ver el token.
3. Pagar el saldo de un paciente de ese negocio con el `MemoryAdapter` simulando que esa
   credencial es la que se usó (no la global).
4. Desactivarla sin poner otra: el próximo pago se rechaza con 412 y un motivo claro.
5. Simular el webhook: se confirma igual, probando la credencial propia antes de caer a la
   global.

## Criterios de aceptación

- Un negocio puede guardar una o más credenciales, por negocio o por sucursal, cada una marcada
  de prueba o de producción.
- El token nunca se expone de vuelta, en ninguna respuesta.
- Un negocio sin credencial propia sigue usando la global (compatibilidad).
- Un negocio con credenciales configuradas pero ninguna activa rechaza el pago con un mensaje
  claro, sin caer a la global ni a una de prueba.
- El webhook confirma correctamente pagos de negocios con token propio.

## Fuera de alcance

- Integración OAuth/Marketplace real de Mercado Pago.
- Reconciliación (`COB-07`) para negocios con token propio.
- Pantalla propia para configurar la credencial (API primero).
- Credenciales por negocio para Twilio (mismo patrón, pero otra historia si se pide).
