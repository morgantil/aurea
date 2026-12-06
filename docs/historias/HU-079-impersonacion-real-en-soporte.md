# HU-079 · Impersonación real en soporte

| Campo         | Valor                    |
| ------------- | ------------------------ |
| **Módulo**    | PLT/IAM/audit (HU-005.4) |
| **Prioridad** | Should                   |
| **Estado**    | lista                    |

## Propósito

Cierra lo último que había quedado pendiente de `HU-005`: la sesión de soporte registraba quién,
por qué y hasta cuándo, pero `abrirSoporte` no emitía ningún token para entrar como el cliente —
era una bitácora de intención, no la función que describe el escenario.

## Gherkin (de `HU-005.4`, ya escrito, ahora completo)

```gherkin
Escenario: entrar como el cliente
  Cuando el superadmin abre una sesión de soporte
  Entonces pide un motivo y un tiempo máximo
  Y el cliente ve un aviso de que hay una sesión abierta
  Y todo lo que haga el superadmin queda en la auditoría del centro

Escenario: la sesión vence sola
  Dado un tiempo máximo de 30 minutos
  Cuando pasa ese tiempo
  Entonces la sesión se cierra y el superadmin no puede seguir operando
```

## Qué se construyó

- `iam.session` ahora tiene dos columnas nuevas, ambas opcionales: `support_session_id` (a qué
  sesión de soporte pertenece, si es una) y `expires_at` (un vencimiento propio, más corto que
  las 12 horas normales de cualquier sesión). `sessionUser` — el único lugar por el que pasa
  **todo** pedido autenticado del sistema — ahora también rechaza un token cuyo `expires_at` ya
  pasó, además de lo que ya revisaba.
- `abrirSoporte` ya no solo registra la intención: emite un token real de sesión para el
  administrador del centro, con el mismo vencimiento que la sesión de soporte. Es, literalmente,
  "entrar como el cliente" — el superadmin puede usar ese token contra la API del negocio como si
  fuera su propio administrador.
- `cerrarSoporte` revoca ese token de inmediato (no espera a que venza solo) — cerrar la sesión
  de soporte antes de tiempo también corta el acceso antes de tiempo.
- `activeSupportSession` (ya existía, sin usarse desde ningún lado) ahora acepta consultarse solo
  por `userId`, sin necesitar saber de antemano qué operador la abrió — así el propio
  administrador impersonado puede preguntar "¿tengo una sesión de soporte abierta ahora?" sin
  tener ese dato. Es el aviso del escenario: una consulta, no un empuje.
- Nada cambia en la auditoría: cada acción del superadmin, mientras usa ese token, ya quedaba
  registrada con el `userId` del administrador — exactamente lo que pide "todo lo que haga el
  superadmin queda en la auditoría del centro", porque el superadmin **es** esa sesión mientras
  dura.

## Supuestos (regla 2 de `AGENTS.md`)

- **El aviso es una consulta, no una notificación empujada.** El escenario dice "el cliente ve
  un aviso" — se interpretó como "puede preguntar y se le dice la verdad", no como un mensaje que
  aparece solo sin que nadie lo pida. Construir un canal de notificación en tiempo real para esto
  sería una historia de infraestructura mucho más grande que lo que pide `HU-005.4`.
- **No hay un endpoint nuevo para "emitir un token para cualquier usuario".** `issueSupportSessionToken`
  solo se llama desde `abrirSoporte`, nunca se expone directo — emitir una sesión sin contraseña
  para otra persona es, por diseño, una operación que solo el flujo de soporte ya auditado puede
  disparar.
- **El vencimiento de la sesión de soporte y el del token son el mismo.** No se inventó una
  ventana distinta para cada uno — sería dos números para una sola garantía.

## Cómo verificar

1. Abrir una sesión de soporte con `minutes: 1` → la respuesta trae un `token`.
2. Usar ese token (`Authorization: Bearer <token>`, `x-user-id` del administrador) contra
   cualquier endpoint de negocio del centro → funciona, como si fuera el administrador.
3. Pasado el minuto, el mismo token deja de funcionar (401).
4. Abrir otra sesión y cerrarla antes de que venza → el token deja de funcionar de inmediato, no
   recién al minuto.
5. `GET /v1/support/sessions/active?userId=<administrador>` (sin `operatorId`) dice que hay una
   sesión activa mientras dura, y nada apenas se cierra o vence.

## Criterios de aceptación

- El token de una sesión de soporte funciona contra la API real del negocio.
- Vence solo al llegar su tiempo máximo, y se puede cortar antes si se cierra la sesión.
- Ninguna acción tomada con ese token pasa desapercibida: queda con el `userId` del administrador,
  igual que cualquier acción suya.

## Fuera de alcance

- Pantalla propia de aviso en tiempo real (push/websocket) — el aviso es una consulta.
- Elegir a qué usuario impersonar (sigue siendo siempre el administrador, por diseño previo).
- Revocar sesiones de soporte vencidas por lote (quedan simplemente inválidas al pedírselas a
  `sessionUser`; no hace falta una tarea de limpieza para que dejen de funcionar).
