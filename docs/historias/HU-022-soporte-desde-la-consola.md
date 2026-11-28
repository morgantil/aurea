# HU-022 — Soporte desde la consola del superadmin

**Módulo**: SUP · **Prioridad**: Should · **Estado**: lista (decisión tomada 2026-11-28) · **Pantalla**: `/admin` → detalle del centro

## Propósito

Poder ayudar a un cliente sin pedirle su contraseña: el superadmin abre una sesión **con motivo, con
vencimiento y con registro**, y todo lo que haga queda en la auditoría del centro.

## El hueco que bloquea esta historia

La API de soporte existente (`POST /v1/support/sessions`) pide:

```json
{ "operatorId": "...", "userId": "...", "reason": "...", "consent": true, "minutes": 30 }
```

`userId` es un **usuario del negocio**, y se envía con `x-tenant-id` del negocio. La consola del
superadmin, en cambio, opera **sobre** centros y hoy no tiene forma de listar los usuarios de uno.

Sin resolver eso, la pantalla tendría que pedir a mano un identificador que el operador no conoce. Por
eso la historia queda **bloqueada hasta definir el contrato**, y no se implementa a ciegas.

## Contrato propuesto

```http
POST /v1/platform/tenants/:tenantId/support-sessions
Authorization: Bearer <token de superadmin>
{ "reason": "no puede cargar un turno", "minutes": 30 }

201 Created
{ "sessionId": "...", "expiresAt": "...", "tenantId": "...", "userId": "...", "userEmail": "..." }
```

- El servidor elige **el administrador del centro** (no lo manda el operador).
- `minutes` por defecto 30, máximo 120.
- `reason` obligatorio, mínimo 10 caracteres.
- Queda registrado en la auditoría del negocio: quién, cuándo, por qué y por cuánto tiempo.

Y para cerrar antes de tiempo:

```http
DELETE /v1/platform/support-sessions/:sessionId
```

## Escenarios

```gherkin
Escenario: abrir una sesión de soporte
  Dado un centro activo
  Cuando el superadmin escribe el motivo y elige 30 minutos
  Entonces se crea la sesión y ve cuándo vence
  Y el centro ve un aviso de que hay una sesión abierta
  Y queda en la auditoría del centro con el motivo

Escenario: motivo demasiado corto
  Cuando el motivo tiene menos de 10 caracteres
  Entonces el botón está deshabilitado y se explica el mínimo

Escenario: la sesión vence sola
  Dado una sesión de 30 minutos
  Cuando pasan 30 minutos
  Entonces el operador deja de poder operar
  Y la sesión figura cerrada

Escenario: cerrar antes de tiempo
  Cuando el operador toca "Cerrar sesión de soporte"
  Entonces la sesión se cierra y queda registrada la hora

Escenario: no se puede abrir soporte a un centro suspendido
  Entonces el sistema lo rechaza y sugiere reactivarlo primero
```

## Casos límite

| Caso                                     | Qué debería pasar                            |
| ---------------------------------------- | -------------------------------------------- |
| Centro sin administrador                 | se rechaza con un mensaje que dice qué falta |
| Dos sesiones simultáneas al mismo centro | se rechaza la segunda o se cierra la primera |
| Sesión vencida sin cerrar                | figura vencida, no «abierta»                 |
| Operador desactivado                     | no puede abrir sesiones                      |
| Sesión de más de 120 minutos             | se rechaza con el máximo                     |

## Cómo verificar

1. Abrir un centro en `/admin`.
2. Escribir un motivo y abrir la sesión.
3. Comprobar en la auditoría del centro que quedó registrada.
4. Esperar el vencimiento (o abrir con `minutes: 1`) y comprobar que caduca.

## Fuera de alcance

- Ver o descargar historia clínica durante la sesión: el operador ve la aplicación como el cliente,
  pero **no** hay exportación de datos.
- Grabar la sesión.
- Notificar al cliente por correo (depende del adaptador real).

## Decisiones tomadas

**Se impersona al administrador del centro.** Definido por el responsable del producto el
2026-11-28. Motivos:

- Siempre existe: lo crea el alta del centro.
- Es quien puede ver todo lo que hace falta para ayudar.
- No requiere que alguien del centro esté disponible para autorizar en el momento.

Consecuencia: el servidor lo resuelve solo (`platform` busca el primer usuario activo con rol de
administrador del negocio) y el operador no envía identificadores de usuario.

## Qué falta antes de implementar

Construir los dos endpoints del contrato (hoy no existen). La pantalla depende de ellos.
