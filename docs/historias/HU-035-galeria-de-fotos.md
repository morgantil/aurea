# HU-035 — Galería de fotos y organización de archivos por tipo

**Módulo**: DOC · **Prioridad**: Must · **Estado**: lista
**Cubre**: DOC-02 (organización por cliente y tipo) y DOC-03 (galería de fotos) del análisis
funcional.

## Propósito

Hoy un archivo tiene dueño (`ownerType`/`ownerId`) pero no tiene **tipo**: no hay forma de pedir
"las fotos de evolución de este paciente" ni de saber qué profesional o qué tratamiento generó
una foto. DOC-02 pide agrupar por cliente y por tipo; DOC-03 pide, específicamente para fotos,
fecha, tipo (evolución/antes/después), profesional y tratamiento, en una galería ordenada
cronológicamente.

## El hueco

`documents.document` no tiene ninguna columna para esto. `uploadDocument`/`listDocuments` no
aceptan ni devuelven tipo, profesional o tratamiento. No existe ninguna ruta de galería.

## Contrato

```http
POST /v1/documents
{ "ownerType": "patient", "ownerId": "...", "filename": "...", "contentType": "...", "content": "...",
  "docType": "foto_evolucion", "professionalId": "...", "treatmentId": "..." }
→ 201 { "documentId": "..." }

GET /v1/documents?ownerType=patient&ownerId=...&docType=foto_evolucion
→ 200 { documents: [...] }

GET /v1/documents/gallery?patientId=...
→ 200 { photos: [{ id, filename, docType, professionalName, treatmentName, createdAt, url }] }
```

`docType` es texto libre con un conjunto sugerido para fotos (`foto_evolucion`, `foto_antes`,
`foto_despues`); para el resto de los documentos (consentimientos, recetas, etc.) es el mismo
campo, sin restricción — DOC-02 pide agrupar por tipo, no inventar una taxonomía cerrada que
después haya que migrar.

## Escenarios

```gherkin
Escenario: una foto queda asociada a su profesional y tratamiento
  Cuando subo una foto con docType "foto_antes", un profesional y un tratamiento
  Entonces la galería del paciente la muestra con esos tres datos

Escenario: la galería se ordena cronológicamente
  Dadas varias fotos subidas en distintos momentos
  Cuando pido la galería de un paciente
  Entonces vienen ordenadas por fecha

Escenario: un documento sin cliente va al espacio general del negocio
  Cuando subo un documento con ownerType "tenant"
  Entonces no aparece en la galería de ningún paciente, pero sí en el listado general por tipo

Escenario: la galería respeta permisos
  Cuando alguien sin "documents.document.read" pide la galería
  Entonces se rechaza, igual que el resto de las rutas de archivos
```

## Supuestos (regla 2 de `AGENTS.md`)

- **"Tratamiento" es `catalog.service`**: no existe una entidad "tratamiento" separada en el
  dominio; el resto del sistema (receta de consumo en `inventory`, por ejemplo) ya usa `service`
  para lo mismo.
- **`professionalId`/`treatmentId` son opcionales y libres de validación cruzada con el dueño**:
  una foto es de un paciente, pero quién la tomó y en qué tratamiento son metadatos descriptivos,
  no una relación que la base deba imponer (un profesional externo o un tratamiento dado de baja
  después no deberían bloquear ver una foto vieja).
- **La galería no es una ruta nueva de permisos**: reutiliza `documents.document.read`.

## Cómo verificar

1. Subir tres fotos de un paciente con tipos distintos, profesional y tratamiento.
2. Pedir la galería del paciente: vienen las tres, ordenadas por fecha, con los tres datos.
3. Pedir el listado general filtrando por `docType`: aparecen junto con otros documentos del
   mismo tipo, sin importar el dueño.

## Criterios de aceptación

- Subir un documento acepta `docType`, `professionalId` y `treatmentId` opcionales.
- `GET /v1/documents/gallery` devuelve las fotos de un paciente, ordenadas cronológicamente, con
  nombre de profesional y de tratamiento resueltos.
- `GET /v1/documents` filtra por `docType`.

## Fuera de alcance

- Comparación antes/después en una sola vista (DOC-04, historia aparte).
- Taxonomía cerrada de tipos de documento (se deja como texto libre, a propósito).
