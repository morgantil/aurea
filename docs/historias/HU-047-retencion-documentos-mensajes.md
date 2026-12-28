| Campo         | Valor                                                  |
| ------------- | ------------------------------------------------------ |
| **Módulo**    | RETENTION                                              |
| **Prioridad** | Deuda técnica (sin requisito numerado — ver Supuestos) |
| **Estado**    | lista                                                  |
| **Cubre**     | —                                                      |

## Propósito

`retention.expiryReport`/`sweepRetention` (`HU-038`) solo trataba la entidad `patients`, aunque
`retention.policy` ya permite configurar plazos para `records`, `documents`, `sales`, `messages`
y `audit` (y el negocio cero ya trae políticas de fábrica para cuatro de ellas, sembradas en
`0020-retention.sql`). Para `documents` y `messages`, el informe de vencimientos ahora también
encuentra lo elegible y la ejecución programada lo trata de verdad.

## Contrato

Sin cambios de forma: `GET /v1/retention/expiry` y `sweepRetention()` ya existían (`HU-038`). Lo
que cambia es que ahora también aparecen filas con `entity: "documents"` y `entity: "messages"`,
y `sweepRetention()` devuelve además `purgedDocuments: string[]` y `purgedMessages: string[]`
(se mantiene `anonymized: string[]` tal como estaba, sin romper lo que ya dependía de ese campo).

```http
GET /v1/retention/expiry
→ 200 {
  asOf, eligible,
  items: [
    { entity: "patients", patientId, lastActivity, action, eligible, reason? },
    { entity: "documents", patientId, itemId, lastActivity, action, eligible, reason? },
    { entity: "messages", patientId, itemId, lastActivity, action, eligible, reason? },
    ...
  ]
}
```

## Escenarios

```gherkin
Escenario: un documento vencido y sin bloqueo se purga en la corrida programada
  Dado un documento de un paciente, cargado directo (no vía ficha ni venta), más viejo que el
    plazo de la política de "documents"
  Cuando corre `sweepRetention`
  Entonces el documento queda con status "deleted" (igual que un borrado manual, con motivo) y
    su `id` aparece en `purgedDocuments`

Escenario: un mensaje vencido se purga de verdad, no se anonimiza
  Dado un mensaje enviado a un paciente, más viejo que el plazo de la política de "messages"
  Cuando corre `sweepRetention`
  Entonces la fila de `comms.message` (y su bitácora en `comms.message_event`) ya no existen

Escenario: un bloqueo legal del paciente también protege sus documentos y mensajes
  Dado un paciente con un bloqueo legal vigente
  Cuando uno de sus documentos o mensajes está vencido según la política
  Entonces no se trata: aparece con `eligible: false` y el motivo del bloqueo

Escenario: lo que no está vencido no se toca
  Dado un documento o mensaje reciente, dentro del plazo
  Cuando corre la ejecución programada
  Entonces no aparece como elegible y sigue intacto

Escenario: correrla de nuevo no reprocesa lo ya tratado
  Dado que un documento o mensaje ya fue purgado en una corrida anterior
  Cuando se vuelve a correr `sweepRetention`
  Entonces no vuelve a aparecer como candidato (el documento ya no tiene `status = 'stored'`; el
    mensaje ya no existe)
```

## Supuestos (regla 2 de AGENTS.md)

- **Por qué no tiene un `RET-0X`**: la sigla `RET` del análisis funcional real es "Retención,
  CRM y fidelización" (segmentos, campañas, puntos) — un backlog completamente distinto que este
  módulo de código (`packages/modules/retention`, privacidad/legal) no toca, como ya quedó
  anotado en `cobertura-requisitos.md` desde `HU-038`. Esta historia paga deuda técnica propia
  del módulo (su tipo `RetentionEntity` prometía 6 entidades, `expiryReport` solo trataba una),
  no un requisito del documento fuente.
- **Qué significa cada acción, para cada entidad**: no se inventó — ya estaba decidido en el seed
  de `0020-retention.sql`, con su fundamento legal citado ahí mismo:
  - `documents` → `purge`, 120 meses ("documentación de respaldo"): se interpretó como el mismo
    borrado lógico que ya existe (`deleteDocument` de `HU-029`: marca `status = 'deleted'`, borra
    el binario, conserva la fila para auditar) — no uno nuevo para este caso.
  - `messages` → `purge`, 24 meses ("minimización de datos"): a diferencia de un documento, un
    mensaje no tiene una obligación de guarda detrás — acá "purgar" se interpretó en su sentido
    literal, se borra la fila (y su bitácora en `comms.message_event`). Es la única entidad de
    esta historia donde se elimina de verdad, y es deliberado: el propio dominio (`assertPolicy`)
    ya distingue que sólo bloquea `purge` para `records`, precisamente porque para el resto sí
    significa eliminar.
- **Qué entidades quedan afuera de esta historia, y por qué** (no es "no llegué", es que la
  decisión no es técnica):
  - `sales` (política de fábrica: `archive`, 120 meses, "obligación contable"): `sales.sale` solo
    tiene los estados `open`/`cancelled` — agregar un estado "archivado" sin saber qué pantallas y
    reportes deben seguir contándolo (control de caja, comisiones, rentabilidad) es una decisión
    de negocio sobre los reportes financieros, no algo para inventar sin que alguien del negocio
    lo confirme.
  - `records` (política de fábrica: `anonymize`, 120 meses, Ley 26.529): el `content` de una
    ficha es texto libre de plantilla clínica. Un anonimizador automático (como el que ya se usa
    para `crm.patient`) no puede garantizar que no queden datos identificatorios sueltos en el
    texto — scrubbing real de free text clínico es un problema de PLN, no un `anonymizeText`
    determinístico, y equivocarse acá significa alterar un registro médico.
  - `audit` (sin política de fábrica): el modelo entero de `expiryReport`/`sweepRetention` es por
    paciente (cada fila tiene un `patientId`); `audit.log` no tiene `patient_id` — es un registro
    por tenant, no por persona. Encajarlo en este mismo mecanismo necesita un diseño distinto
    (purga por antigüedad a nivel tenant), no una entidad más del mismo bucle.
- **De dónde sale el `patientId` de un documento/mensaje**: para documentos, solo se consideran
  los cargados directo a un paciente (`owner_type = 'patient'`) — no los que cuelgan de una
  ficha, turno o venta (resolver el dueño final de esos exigiría atravesar varias tablas con
  reglas propias de cada una, fuera de esta historia). Para mensajes, `comms.message.patient_id`
  ya es una columna directa.
- **Nada de esto corre solo**: igual que `HU-038`, la ejecución programada (`sweepRetention`) no
  tiene todavía un disparador real (cron, worker) — se invoca a mano o desde una prueba. Eso sigue
  pendiente y es aparte de esta historia.

## Cómo verificar

1. Cargar un documento directo a un paciente (`owner_type: "patient"`), forzar su `created_at` a
   más de un mes atrás, fijar una política de `documents` a 1 mes. Correr `sweepRetention`: el
   documento queda `status = 'deleted'` y su id aparece en `purgedDocuments`.
2. Enviar un mensaje a ese paciente, forzar su `created_at` igual de atrás, fijar una política de
   `messages` a 1 mes. Correr `sweepRetention`: el mensaje ya no existe en `comms.message` y su id
   aparece en `purgedMessages`.
3. Repetir con un bloqueo legal vigente sobre el paciente: ni el documento ni el mensaje se tocan.
4. Repetir con datos recientes (sin forzar fecha): no aparecen como elegibles.
5. Correr `sweepRetention` una segunda vez sobre lo ya tratado: no vuelve a aparecer nada para esa
   persona en esas dos entidades.

## Criterios de aceptación

- `expiryReport` incluye filas de `documents` y `messages`, con la misma lógica de elegibilidad
  que ya usa `patients` (plazo, bloqueo legal vigente del paciente dueño).
- `sweepRetention` purga de verdad lo elegible de esas dos entidades y lo reporta por separado
  (`purgedDocuments`, `purgedMessages`), sin tocar el comportamiento ni el campo `anonymized` que
  ya existían para `patients`.
- Un documento o mensaje ya tratado no vuelve a aparecer como candidato en una corrida posterior.
- `sales`, `records` y `audit` siguen sin tratarse, documentado como fuera de alcance con motivo.

## Fuera de alcance

- Las entidades `sales`, `records` y `audit` (ver Supuestos).
- Un disparador real (cron/worker) para `sweepRetention` — ya estaba fuera de alcance desde
  `HU-038`.
- Documentos cargados por otra vía que no sea directo a un paciente (`owner_type <> 'patient'`).
