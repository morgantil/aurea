# HU-097 · Alcance "cartera" real en retención y fidelización (`engagement`)

| Campo         | Valor                                              |
| ------------- | -------------------------------------------------- |
| **Módulo**    | RET (hallazgo de seguridad, no un `XXX-NN` propio) |
| **Prioridad** | Must                                               |
| **Estado**    | lista                                              |

## Propósito

`HU-093` dejó `engagement` (y `copilot`) explícitamente afuera: "decidir primero qué es
`'cartera'` para una acción que no es sobre un único cliente". Los 13 permisos de `engagement`
declaran `scope: "cartera"` como su alcance **por defecto** en el catálogo (no es una opción más
entre varias, como en `scheduling`/`records`: es el alcance pensado para este módulo) — así que
el hueco pesa más acá que en los módulos ya cerrados: un rol pensado para ver solo lo suyo, hoy ve
todo el negocio.

Esta historia decide qué significa "cartera" módulo por módulo (algunas acciones tienen un
`patientId` claro, otras no tienen ninguno) y hace cumplir esa decisión donde corresponde, mismo
patrón de siempre: `assertPatientInCartera` para una acción puntual, un filtro
`AND ($N::uuid IS NULL OR owner_user_id = $N)` (precedente: `crm.searchPatients`, `HU-087`) para
una lista.

## Decisión: qué es "cartera" en cada submódulo

| Submódulo               | Tiene `patientId`/lista de clientes                              | Es definición o agregado del negocio                                          |
| ----------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `follow_up`             | `createFollowUp`, `closeFollowUp`, `listFollowUps`, `listAlerts` | —                                                                             |
| `loyalty`               | `applyLoyaltyRule`, `loyaltyBalance`, `loyaltyMovements`         | `createLoyaltyRule`, `listLoyaltyRules` (reglas)                              |
| `membership`            | `membershipStatus`, `recalculateMembership`, `membershipHistory` | `createMembershipTier`, `listMembershipTiers` (niveles)                       |
| `survey`                | `surveyByAppointment`, `respondSurvey`                           | `surveyResults` (agregado)                                                    |
| `segment`               | `segmentMembers` (lista)                                         | crear/editar/copiar/desactivar/listar segmentos (definición + conteo en vivo) |
| `campaign`              | — (una campaña apunta a un segmento completo, no a un cliente)   | todo el submódulo                                                             |
| `dashboard` (retención) | `atRisk.patients` (hereda el filtro de `listAlerts`)             | `recurrence`/`visitFrequency`/`cohorts` (agregados del negocio)               |

Regla aplicada: si la acción identifica a un cliente (o puede filtrar una lista de clientes por
`owner_user_id`), "cartera" restringe. Si la acción es sobre una definición compartida (una regla,
un nivel, un segmento como concepto) o un agregado de todo el negocio (un conteo, un promedio, una
cohorte), "cartera" no tiene nada que restringir — mismo criterio que ya se usó para excluir
`comms.dispatchDue` en `HU-095` y las campañas de esta misma historia.

## Gherkin

```gherkin
Escenario: con alcance de cartera, seguimientos y alertas de un cliente ajeno no se ven
  Dado un usuario con alcance de cartera sobre `engagement.follow_up.read`/`write`
  Y un cliente que no es suyo
  Cuando crea, cierra o lista un seguimiento de ese cliente, o pide las alertas
  Entonces el seguimiento ajeno se rechaza como si el cliente no existiera
  Y las alertas y la lista no incluyen a ese cliente

Escenario: con alcance de cartera, los puntos y la membresía de un cliente ajeno no se ven
  Dado un usuario con alcance de cartera sobre `engagement.loyalty.*`/`engagement.membership.*`
  Y un cliente que no es suyo
  Cuando aplica una regla de puntos, consulta el saldo/movimientos, o consulta/recalcula la
   membresía de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, una encuesta de un cliente ajeno no se ve
  Dado un usuario con alcance de cartera sobre `engagement.survey.*`
  Y un cliente que no es suyo
  Cuando consulta o responde la encuesta de ese cliente
  Entonces la acción se rechaza como si el cliente no existiera

Escenario: con alcance de cartera, los miembros de un segmento se filtran a los clientes propios
  Dado un usuario con alcance de cartera sobre `engagement.segment.read`
  Cuando pide los miembros de un segmento
  Entonces solo aparecen los clientes que le pertenecen, el total también lo refleja

Escenario: con alcance de cartera, el tablero de retención no cambia salvo "en riesgo"
  Dado un usuario con alcance de cartera sobre `engagement.dashboard.read`
  Cuando pide el tablero de retención
  Entonces la recurrencia, la frecuencia de visita y las cohortes son las mismas que con alcance
   de tenant
  Y la lista de clientes en riesgo solo incluye a los suyos

Escenario: definiciones y agregados no cambian con el alcance
  Cuando un usuario con alcance de cartera crea o lista reglas de puntos, niveles de membresía,
   segmentos, o pide resultados agregados de encuestas o campañas
  Entonces ve y puede operar sobre lo mismo que con cualquier otro alcance

Escenario: con alcance de tenant o sucursal, nada cambia
  Cuando el mismo usuario con alcance amplio hace lo mismo
  Entonces la acción funciona igual que siempre
```

## Qué se construye

`engagement` gana `@aurea/module-crm` como dependencia (no la tenía). Todas las rutas tocadas leen
`authed.iamEffectiveScope` y pasan `restrictToOwner` solo cuando el alcance resuelto es
`"cartera"`, igual que el resto de los módulos desde `HU-087`.

- **`follow-up.ts`**: `createFollowUp` asiste sobre `input.patientId`. `closeFollowUp` suma
  `patient_id` a su `SELECT ... FOR UPDATE` (ya existente) para poder resolver el dueño antes del
  `UPDATE` — mismo cuidado de orden que `HU-095` (nunca mutar antes de chequear). `listFollowUps`
  suma `JOIN crm.patient p ON p.id = patient_id` y el filtro `AND ($N::uuid IS NULL OR
  p.owner_user_id = $N)`; si además viene `filter.patientId`, se valida con
  `assertPatientInCartera` (evita el falso 200-vacío de "no es tuyo pero no aviso"). `listAlerts`
  suma el mismo filtro a sus tres subconsultas (`inactivos` ya tiene `FROM crm.patient p`;
  `presupuestos` y `reclamos` ya hacen `JOIN crm.patient p`).
- **`loyalty.ts`**: `applyLoyaltyRule` asiste sobre `input.patientId`. `loyaltyBalance` y
  `loyaltyMovements` asisten sobre su `patientId`.
- **`membership.ts`**: `membershipStatus`, `recalculateMembership` y `membershipHistory` asisten
  sobre su `patientId`.
- **`survey.ts`**: `surveyByAppointment` asiste sobre `fila.patient_id` ya resuelto, antes de
  devolver. `respondSurvey` suma `patient_id` a su `SELECT ... FOR UPDATE` (ya existente) para
  poder asistir antes del `UPDATE`.
- **`segment.ts`**: `segmentMembers` agrega el filtro de dueño al `WHERE` que ya construye
  `buildWhere`, tanto en el conteo como en la lista paginada.
- **`retention-dashboard.ts`**: `retentionDashboard` recibe `restrictToOwner` y lo pasa a
  `atRiskPatients` → `listAlerts`; el resto de las cifras no cambia (ver Decisión).

Sin cambios: `campaign.ts`/`campaign-routes.ts` completos; `createSegment`/`updateSegment`/
`copySegment`/`deactivateSegment`/`listSegments`/`seedPredefinedSegments`; `createLoyaltyRule`/
`listLoyaltyRules`; `createMembershipTier`/`listMembershipTiers`; `surveyResults`.

## Supuestos

- `copilot` sigue sin resolver, mismo motivo que `HU-093`/`HU-095`: queda para cuando se decida
  qué significa "cartera" para una conversación con el asistente.
- El conteo en vivo de `listSegments` sigue siendo tenant-wide incluso con alcance de cartera: un
  segmento es una definición compartida, no una lista de "mis clientes" — el mismo criterio que ya
  se aplicó a `surveyResults` y a los conteos de reglas/niveles.

## Cómo verificar

```bash
pnpm --filter api test -- --run engagement.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Con alcance de cartera, crear/cerrar/listar un seguimiento o pedir las alertas de un cliente
      ajeno lo excluye o da `NOT_FOUND`, según corresponda.
- [ ] Con alcance de cartera, aplicar una regla de puntos o consultar saldo/movimientos/membresía
      de un cliente ajeno da `NOT_FOUND`.
- [ ] Con alcance de cartera, consultar o responder la encuesta de un cliente ajeno da
      `NOT_FOUND`.
- [ ] Con alcance de cartera, los miembros de un segmento (y su total) se filtran a los clientes
      propios.
- [ ] Con alcance de cartera, el tablero de retención filtra solo la lista de clientes en riesgo;
      el resto de las cifras no cambia.
- [ ] Definiciones (reglas, niveles, segmentos) y agregados (resultados de encuestas, conteo de
      segmentos) no cambian con ningún alcance.
- [ ] Con alcance de tenant o sucursal, nada cambia.
- [ ] `pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`/`boundaries.test.ts`
      por versión de Node, el lint de Markdown de historias viejas, y las pruebas dependientes del
      reloj anotadas en `pendientes.md` desde `HU-096` — ninguna relacionada).

## Fuera de alcance

- `copilot` — ver Supuestos.
- `campaign` — ver Decisión: no hay `patientId` al que anclar la regla.
