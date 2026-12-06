# HU-083 · Aprobaciones para acciones sensibles

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | IAM (IAM-11) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

Última de las cuatro piezas que la revisión de `IAM` encontró sin construir, y la de mayor
alcance. El requisito da ejemplos ("eliminar movimientos, otorgar descuentos sobre el tope o
acceder a datos clínicos sin relación asistencial") pero dice "pueden requerir" — no es una lista
cerrada, y cuáles acciones concretas de **qué** módulo exigen esto es una decisión de negocio que
no está tomada (no hay, hoy, ninguna pantalla ni flujo que la pida). Siguiendo la regla 2 de
`AGENTS.md` ("si falta una definición, se anota el supuesto y se sigue"), esta historia construye
el **mecanismo genérico** —pedir, decidir, y exigir que la decisión exista antes de ejecutar— y
deja la integración de cada acción concreta de cada módulo fuera de alcance, anotada como
pendiente.

Esto no es una rebaja silenciosa del alcance: es exactamente lo que ya hizo esta misma revisión al
construir `IAM-13` (el alcance de una credencial es la misma lista de permisos que ya existía, no
un sistema nuevo) y lo que haría cualquier otra pieza de `IAM` — un mecanismo transversal que
cualquier módulo puede invocar, sin que este módulo tenga que saber nada de recepción, ventas o
fichas clínicas.

## Gherkin

```gherkin
Escenario: una acción queda pendiente hasta que alguien la decide
  Cuando alguien pide una aprobación para una acción
  Entonces queda "pending"
  Y la acción no puede ejecutarse todavía

Escenario: aprobada, la acción puede ejecutarse una sola vez
  Dada una aprobación "approved"
  Cuando la acción la consume
  Entonces se ejecuta
  Y una segunda consulta por la misma aprobación se rechaza — no hay vía alternativa para
    reusarla

Escenario: rechazada, nunca se puede ejecutar
  Dada una aprobación "rejected"
  Cuando la acción intenta consumirla
  Entonces se rechaza, para siempre — no hay una segunda oportunidad con la misma solicitud

Escenario: quien pide no puede decidir su propio pedido
  Cuando la misma persona que pidió la aprobación intenta decidirla
  Entonces se rechaza

Escenario: sin el permiso de decidir, no se puede aprobar ni rechazar
  Cuando alguien sin el permiso intenta decidir una solicitud
  Entonces se rechaza con 403
```

## Qué se construyó

- **Una tabla genérica** (`iam.approval_request`): `action_type` (texto libre, lo declara quien
  pide — "finance.payment.reverse", por ejemplo, pero `iam` no conoce ni valida ese catálogo,
  porque no es suyo), `payload` (jsonb, los datos de la acción concreta), `reason`, `status`
  (`pending`/`approved`/`rejected`), `requested_by`, `decided_by`, `decided_at`, `consumed_at`.
- `requestApproval(context, { actionType, payload, reason })`: cualquier usuario con sesión pide
  una aprobación. Queda `pending`.
- `decideApproval(context, { id, decision })`: aprueba o rechaza. **Quien pidió no puede decidir
  su propio pedido** — es, literalmente, la separación de funciones que pide el criterio de
  aceptación ("no se ejecuta por vías alternativas": si la misma persona pudiera pedir y aprobar,
  la aprobación no protegería nada). Exige el permiso `iam.approval.decide`.
- `consumeApproval(context, { id, actionType })`: **la pieza que hace cumplir "no se ejecuta por
  vías alternativas".** La llama el código de la acción sensible misma (de cualquier módulo),
  justo antes de ejecutar. Exige que la aprobación exista, esté `approved`, sea para ese
  `actionType` exacto, y **no se haya consumido antes** — una vez usada, no vuelve a servir, así
  que no hay manera de ejecutar la acción dos veces con la misma aprobación ni de aprobar una
  acción y usarla para otra. No es una ruta HTTP: es una función que otro módulo importa y llama
  desde su propio código, de la misma forma en que ya importa `requirePermission`.
- `listApprovalRequests(context, { status? })`: para ver qué está pendiente de decidir.
- Rutas nuevas: `POST /v1/iam/approvals` (pedir, solo sesión — pedir no es en sí mismo sensible,
  la acción que se pide sí), `POST /v1/iam/approvals/:id/decide` y
  `GET /v1/iam/approvals` (ambas con `iam.approval.decide`, porque ver qué está pendiente puede
  exponer datos de la acción concreta — ej. un descuento pedido).

## Supuestos (regla 2 de `AGENTS.md`)

- **Qué acciones concretas exigen aprobación no está decidido.** El requisito da ejemplos, no una
  lista cerrada ("pueden requerir"). Se construyó el mecanismo; conectarlo a una acción concreta
  de `finance`, `sales` o `records` es una decisión de producto aparte (¿cuál, exactamente? ¿bajo
  qué condición — siempre, o solo sobre un tope?) que no se inventó acá.
- **`iam` no valida el catálogo de `action_type`.** Es texto libre porque el conjunto de acciones
  posibles pertenece a cada módulo, no a `iam` — igual que `payload` es opaco para `iam`.
- **Una aprobación es de un solo uso.** El requisito no lo dice explícitamente, pero sin esto,
  "no se ejecuta por vías alternativas" sería falso: una aprobación reusable sería, en los
  hechos, una forma de ejecutar la acción las veces que se quiera con una sola decisión humana.
- **Pedir una aprobación no exige permiso propio.** El gatekeeper es `consumeApproval`, no
  `requestApproval` — pedir sin que nadie decida no ejecuta nada.

## Cómo verificar

1. Pedir una aprobación → queda `pending`; intentar consumirla todavía → rechaza
   (`PRECONDITION_FAILED`).
2. Aprobarla con **otro** usuario → queda `approved`; consumirla → funciona.
3. Consumir la misma aprobación una segunda vez → rechaza (`CONFLICT`).
4. Pedir una nueva, rechazarla → consumirla → rechaza, siempre.
5. Intentar decidir con el mismo usuario que la pidió → rechaza (`FORBIDDEN`).
6. Decidir sin el permiso `iam.approval.decide` → `403`.

## Criterios de aceptación

- La acción queda pendiente hasta la aprobación.
- Una vez decidida, no hay vía alternativa para ejecutarla sin esa decisión, ni para reusarla.
- Quien pide no puede ser quien decide.

## Fuera de alcance

- **Conectar el mecanismo a una acción concreta de otro módulo** (eliminar movimientos,
  descuentos sobre el tope, acceso a datos clínicos sin relación asistencial) — ver supuestos.
  Anotado en `pendientes.md` para cuando se decida cuál, exactamente.
- Notificar al aprobador (correo, whatsapp) de que hay algo pendiente — hoy se descubre
  consultando `GET /v1/iam/approvals`.
- Pantalla propia (API primero, mismo criterio que el resto de esta sesión).
