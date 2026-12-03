| Campo         | Valor                                                   |
| ------------- | ------------------------------------------------------- |
| **Módulo**    | POR                                                     |
| **Prioridad** | Must (`POR-05`, `POR-08`) / Should (`POR-06`, `POR-07`) |
| **Estado**    | lista                                                   |
| **Cubre**     | `POR-05`, `POR-06`, `POR-07`, `POR-08`                  |

## Propósito

Cuatro autogestiones del portal que no dependen de ningún proveedor externo (a diferencia de
`POR-04`, pago online, que sigue bloqueado): leer y firmar un consentimiento desde el portal,
ver sus propios documentos y recetas, ver la evolución con fotos que el negocio decidió compartir,
y manejar sus preferencias de contacto con baja efectiva.

## Contrato

```http
# POR-05 — consentimientos con firma versionada
POST /v1/crm/consent-documents  (staff)
{ "kind", "title", "body" }
→ 201 { id, versionNumber }

GET /v1/portal/consent-documents/:kind
→ 200 { id, versionNumber, title, body, signedByMe: boolean }

POST /v1/portal/consent-documents/:kind/sign
→ 201 { signatureId, consentDocumentId, signedAt }

# POR-06 — documentos y recetas
GET /v1/portal/documents
→ 200 { documents: [{ id, filename, doc_type, created_at }, ...] }

GET /v1/portal/documents/:id
→ 200 { url, filename }

# POR-07 — fotos compartidas
POST /v1/documents/:id/share  (staff)
{ "shared": boolean }
→ 200 { documentId, sharedWithPatient }

GET /v1/portal/photos
→ 200 { photos: [{ id, doc_type, created_at }, ...] }

# POR-08 — preferencias de contacto
GET /v1/portal/consents
→ 200 { consents: [{ kind, granted, source }, ...] }

POST /v1/portal/consents
{ "kind", "granted" }
→ 200 { kind, granted }
```

## Escenarios

```gherkin
Escenario: el paciente lee y firma el consentimiento vigente
  Dado un consentimiento publicado por el negocio para un tipo de tratamiento
  Cuando el paciente lo abre desde el portal y lo firma
  Entonces queda una firma vinculada a esa versión exacta, con fecha y origen, y no se puede
    editar después

Escenario: una nueva versión del consentimiento pide firmar de nuevo
  Dado que el negocio publica una versión nueva del mismo tipo
  Cuando el paciente entra al portal
  Entonces ve que la versión vigente todavía no la firmó, aunque ya hubiera firmado la anterior

Escenario: el paciente ve sus propios documentos, nunca los de otro
  Cuando pide la lista de documentos desde el portal
  Entonces solo aparecen los suyos, y pedir el de otro paciente por id se rechaza

Escenario: una foto solo se ve si el negocio la compartió
  Dado una foto de evolución cargada por el negocio, sin compartir
  Cuando el paciente consulta su historial de fotos
  Entonces no aparece; al marcarla como compartida, sí

Escenario: la baja de un canal de contacto es efectiva
  Cuando el paciente retira su consentimiento de WhatsApp desde el portal
  Entonces una consulta posterior a esa preferencia ya refleja la baja
```

## Supuestos (regla 2 de AGENTS.md)

- **`kind` del consentimiento es texto libre que define el negocio** (por ejemplo
  `tratamiento_laser`, `politica_privacidad`) — no se inventó un catálogo cerrado de tipos de
  consentimiento, porque el análisis funcional no lo define.
- **Versionado por reemplazo, nunca edición**: publicar una nueva versión de un `kind` marca la
  anterior `active = false` y crea una fila nueva — mismo patrón que `documents.document` y
  `records.record` en este proyecto. Una firma siempre apunta a la fila exacta que existía en el
  momento de firmar, así que vieja o nueva, la firma sigue siendo verificable.
- **La firma es un registro de solo inserción** (como `retention.action_log` o `audit.log`): una
  vez firmada, no se puede borrar ni editar.
- **"Origen" de la firma** se interpretó como `source` (siempre `"portal"`, ya que solo se firma
  desde ahí) + la IP de la request, igual que ya hace `audit.log` — no se inventó un campo nuevo,
  se reusó el mismo criterio.
- **Compartir una foto es una acción explícita del staff**, no automática al subirla — coherente
  con "el negocio controla qué se muestra" del propio criterio de aceptación de `POR-07`. Se
  reutiliza el permiso `documents.document.write` que ya existía, no uno nuevo.
- **Documentos del portal (`POR-06`) son todos los que el paciente ya posee como dueño**
  (`owner_type = 'patient'`), sin el filtro de "compartido" que sí aplica a `POR-07` — son dos
  historias con criterios de aceptación distintos: `POR-06` no dice "el negocio controla qué se
  muestra", `POR-07` sí.
- **Preferencias de contacto reusan `crm.consent`** (ya existía desde antes de esta sesión, con
  los `kind` `transactional`/`marketing`/`clinical`/`whatsapp`/`email`) — no se creó una tabla
  nueva para esto, es exactamente el mismo mecanismo que ya usa `setConsent`.

## Cómo verificar

1. Publicar un consentimiento (`kind: "tratamiento_laser"`), abrir el portal del paciente, leerlo
   y firmarlo → la firma queda registrada con la versión exacta.
2. Publicar una segunda versión del mismo `kind` → el portal ya no lo marca como firmado por esa
   versión.
3. Subir un documento al paciente, pedirlo desde el portal → aparece; pedir el de otro paciente
   por id → 403.
4. Subir una foto de evolución sin compartir → no aparece en `/v1/portal/photos`; compartirla →
   aparece.
5. Retirar el consentimiento de `whatsapp` desde el portal → `GET /v1/portal/consents` lo refleja
   al instante.

## Criterios de aceptación

- Un consentimiento firmado queda vinculado a la versión exacta del documento, con fecha y origen,
  y esa firma no se puede editar ni borrar.
- El paciente solo ve sus propios documentos; pedir el de otro se rechaza.
- Una foto solo es visible para el paciente si el negocio la marcó como compartida.
- Retirar un consentimiento de contacto desde el portal es efectivo de inmediato.

## Fuera de alcance

- Editor de consentimientos con formato enriquecido (el cuerpo es texto plano).
- Notificar al paciente cuando hay un consentimiento nuevo para firmar (necesitaría mensajería).
- Pantalla de administración de consentimientos en `apps/web` más allá del alta por API (no la
  pidió esta historia; se puede dar de alta por la ruta de staff).
