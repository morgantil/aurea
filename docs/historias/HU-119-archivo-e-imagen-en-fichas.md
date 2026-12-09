# HU-119 · Campos de archivo e imagen en fichas clínicas (REG-02, ADR-019)

| Campo         | Valor   |
| ------------- | ------- |
| **Módulo**    | records |
| **Prioridad** | Must    |
| **Estado**    | lista   |

## Propósito

`REG-02` pedía cuatro tipos de campo nuevos para las fichas clínicas. `HU-115` ya construyó
firma y calculado; esta historia cierra los dos que faltaban, archivo e imagen, después de
encontrar (revisando el código, no asumiendo) que `ADR-019` se había equivocado dos veces: la
primera con la firma (`HU-115` ya lo corrigió), la segunda con la premisa de que no había ningún
proveedor de almacenamiento elegido. `documents` ya tiene uno completo — puerto, adaptador y
flujo de subida de punta a punta — y ya admite que una ficha sea dueña de un archivo
(`ownerType: "record"`). No hacía falta inventar nada, solo conectar.

## Qué se construye

- **`packages/modules/records/package.json`**: depende de `@aurea/module-documents` (una sola
  puerta: solo su índice público, nunca sus archivos internos).
- **`packages/modules/records/src/domain/record.ts`**: `TemplateField.type` gana
  `"file" | "image"`. `assertFileField(template, key)`: confirma que la clave existe en la
  plantilla con uno de esos dos tipos, antes de subir nada.
- **`packages/modules/records/src/application/record.ts`**: `uploadRecordField(context,
  recordId, fieldKey, input, restrictToOwner?)`:
  1. Busca la ficha y su plantilla; si no existe, `NOT_FOUND`.
  2. Alcance de cartera (`assertPatientInCartera`, mismo patrón que el resto del módulo).
  3. `assertEditable` — solo una ficha en borrador admite subir un archivo nuevo por esta vía
     (igual que cualquier otro campo: una ficha firmada se enmienda, no se parchea).
  4. `assertFileField` — la clave tiene que ser de tipo `file`/`image` en la plantilla.
  5. Delega la subida entera a `documents.uploadDocument` (`ownerType: "record"`, `ownerId:
     recordId`) — valida tamaño/tipo, descuenta cupo de almacenamiento del plan, guarda en
     disco y registra el documento. `records` no sabe nada de bytes, cupos ni storage.
  6. Devuelve `{documentId, sha256, sizeBytes}` — el llamador completa el campo (`content[key]
     = documentId`) con el `PUT /v1/records/:id` que ya existía, igual que con cualquier otro
     valor de campo.
- **`packages/modules/records/src/interface/routes.ts`**: `POST
  /v1/records/:id/fields/:key/upload`, mismo permiso que editar la ficha
  (`records.record.write`), mismo body que ya usa `documents` para subir (`filename`,
  `contentType`, `content` en base64).
- **Lectura**: no se construye nada nuevo — el cliente ya puede pedir `GET
  /v1/documents/:id` (existente) con el `documentId` guardado en el campo, y recibe metadatos
  más un enlace firmado de descarga.

## Gherkin

```gherkin
Escenario: se sube un archivo a un campo de ese tipo en una ficha en borrador
  Dada una ficha en borrador con un campo de tipo "archivo"
  Cuando se sube un archivo a ese campo
  Entonces se obtiene un identificador de documento, y se guarda como valor del campo al grabar

Escenario: no se puede subir a una clave que no es de tipo archivo ni imagen
  Dada la misma ficha, con un campo "motivo" de tipo texto
  Cuando se intenta subir un archivo a la clave "motivo"
  Entonces se rechaza

Escenario: no se puede subir a una ficha ya firmada
  Dada una ficha firmada
  Cuando se intenta subir un archivo a uno de sus campos
  Entonces se rechaza: una ficha firmada se enmienda, no se le agregan archivos por esta vía

Escenario: el archivo subido respeta las mismas reglas que cualquier otro de `documents`
  Cuando se sube un archivo que excede el tamaño permitido, o un tipo no aceptado, o supera el
  cupo de almacenamiento del plan
  Entonces se rechaza con el mismo motivo que ya usa `documents` para cualquier subida
```

## Supuestos

- Para completar un campo de archivo/imagen hace falta que la ficha ya exista (aunque sea
  recién creada, sin ese campo todavía) — no se puede subir un archivo "antes" de tener un
  `recordId` al que asociarlo. Es un flujo de dos pasos (crear la ficha, después subir), igual
  que ya es dos pasos en `documents` (subir, después compartir/versionar).
- Enmendar una ficha firmada para cambiar un archivo adjunto no es parte de esta historia: la
  ruta nueva exige borrador. Si hiciera falta, es una pieza aparte — no estaba pedida.
- Ver un archivo adjunto exige el permiso `documents.document.read`, además de los permisos de
  `records` — no se otorga automáticamente a ningún rol en esta historia; es una decisión de
  catálogo de roles, no de este código.

## Cómo verificar

```bash
pnpm --filter @aurea/module-records test
pnpm --filter api test -- --run records.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Subir un archivo a un campo `file`/`image` de una ficha en borrador funciona de punta a
      punta y devuelve un `documentId` utilizable.
- [x] Subir a una clave que no es `file`/`image` se rechaza.
- [x] Subir a una ficha firmada se rechaza.
- [x] Las reglas de `documents` (tamaño, tipo, cupo) se heredan sin duplicarse.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- Enmendar archivos adjuntos de una ficha ya firmada.
- Cualquier pantalla nueva en `apps/web`.
- Otorgar `documents.document.read` a ningún rol por defecto.
