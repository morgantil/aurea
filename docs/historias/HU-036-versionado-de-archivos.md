# HU-036 — Versionado de archivos

**Módulo**: DOC · **Prioridad**: Could · **Estado**: lista
**Cubre**: DOC-05 (anotaciones y versiones) del análisis funcional — la parte de versionado; las
anotaciones sobre una foto quedan fuera (ver "Fuera de alcance").

## Propósito

Subir una versión nueva de un archivo (una foto retocada, un estudio corregido) sin perder la
original. DOC-05 pide que "cada versión derivada quede vinculada a la original y a su autor", y
hoy no existe ninguna forma de versionar: subir de nuevo crea un documento sin relación con el
anterior.

## Contrato

```http
POST /v1/documents/:id/versions
{ "filename": "...", "contentType": "...", "content": "..." }
→ 201 { "documentId": "...", "versionNumber": 2 }

GET /v1/documents/:id/versions
→ 200 { versions: [{ id, versionNumber, filename, createdAt, createdBy }, ...] }  -- orden ascendente
```

La nueva versión hereda `ownerType`/`ownerId`/`branchId`/`docType`/`professionalId`/`treatmentId`
del documento sobre el que se versiona — es el mismo documento, una versión más nueva, no un
archivo distinto con otro dueño.

## Escenarios

```gherkin
Escenario: versionar no toca la original
  Dado un documento ya subido
  Cuando subo una versión nueva sobre él
  Entonces la original sigue intacta, accesible y descargable

Escenario: las versiones quedan todas vinculadas
  Dadas tres versiones sucesivas de un documento
  Cuando pido las versiones de cualquiera de las tres
  Entonces veo las tres, en orden, con quién subió cada una

Escenario: versionar respeta los mismos controles que subir
  Cuando la versión nueva es de un tipo de archivo no permitido
  Entonces se rechaza igual que un alta común
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Cada versión es su propia fila** en `documents.document` (mismo patrón que
  `records.record`/`amendRecord`): la original nunca se actualiza ni se borra. Versionar no es
  editar, es agregar.
- **`rootDocumentId` es un campo plano**, no una cadena de `supersedes` para recorrer: cualquier
  versión puede resolver todas las demás con una sola consulta.
- **Borrar una versión no afecta a las demás**: `deleteDocument` ya funciona por fila; una versión
  borrada simplemente desaparece del listado, el resto sigue.

## Cómo verificar

1. Subir un documento.
2. Subir dos versiones sucesivas sobre él.
3. Pedir las versiones desde el id original: vienen las tres, en orden, cada una con su autor.
4. Descargar la primera: sigue intacta.

## Criterios de aceptación

- `POST /v1/documents/:id/versions` crea una fila nueva, nunca modifica la original.
- `GET /v1/documents/:id/versions` devuelve todas las versiones del documento, en orden, sin
  importar desde cuál de ellas se pida.
- La nueva versión hereda dueño, tipo, profesional y tratamiento del original.

## Fuera de alcance

- Anotaciones/marcas sobre una foto (la otra mitad de DOC-05): es edición de imagen, una historia
  de interfaz aparte, no de este backend.
