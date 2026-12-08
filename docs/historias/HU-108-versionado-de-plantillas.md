# HU-108 · Versionado de plantillas de ficha (REG-05)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | REG   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`REG-05` es _Must_: "cada publicación crea una versión inmutable; editar la plantilla no altera
registros existentes. → Aceptación: una ficha guardada con la versión 2 se sigue leyendo igual
después de publicar la 3." Hoy `records.template` solo tiene `createTemplate`/`listTemplates` —
no existe ninguna forma de publicar una plantilla nueva una vez creada. No es (todavía) un bug
activo porque nada edita una plantilla en producción, pero tampoco está construido: un negocio
que necesita agregar un campo a su plantilla de ficha no tiene cómo hacerlo sin tocar la base
directamente, lo que sí rompería las fichas ya guardadas.

## Decisión de diseño

**`records.template` sigue siendo la identidad y el estado "vigente"** (código, nombre,
especialidad, campos) — lo que ya lee `listTemplates`/`startRecord` no cambia. Se agrega
`records.template_version`, de solo inserción (mismo `forbid_mutation` que ya usa
`records.record_version`): cada publicación agrega una fila con su número de versión, nombre,
especialidad y campos en ese momento. Publicar una plantilla nueva actualiza `records.template`
(el estado vigente, para quien arranca una ficha hoy) y agrega la versión inmutable
correspondiente — no reemplaza ninguna fila existente.

**Una ficha guarda con qué versión se validó, no solo con qué plantilla.** `records.record` gana
`template_version` (el número de versión vigente al momento de abrirla). Así, "una ficha guardada
con la versión 2 se sigue leyendo igual después de publicar la 3" es verificable: `GET
/v1/records/templates/:id/versions/:versionNumber` devuelve exactamente los campos que tenía esa
versión, sin importar cuántas se publicaron después.

## Gherkin

```gherkin
Escenario: crear una plantilla la deja en la versión 1
  Cuando se crea una plantilla
  Entonces existe una versión 1 con esos mismos campos

Escenario: publicar una versión nueva no altera la anterior
  Dado una plantilla en su versión 1
  Cuando se publica una versión 2 con campos distintos
  Entonces la versión 1 sigue existiendo con sus campos originales, sin cambios

Escenario: una ficha guarda la versión con la que se validó
  Dado una plantilla en su versión 2
  Cuando se abre una ficha nueva con esa plantilla
  Entonces la ficha queda asociada a la versión 2

Escenario: publicar una versión 3 no altera lo que ya leía una ficha de la versión 2
  Dado la ficha anterior y una versión 3 publicada después
  Cuando se consulta la versión 2 de la plantilla
  Entonces sigue devolviendo los mismos campos que tenía cuando se creó la ficha
```

## Qué se construye

- **Migración `0066-versionado-de-plantillas.sql`**: `records.template_version` (de solo
  inserción), `records.template.current_version` (vigente), `records.record.template_version`
  (capturada al abrir la ficha).
- **`packages/modules/records/src/application/record.ts`**: `createTemplate` también inserta la
  versión 1; `publishTemplateVersion` publica una versión nueva (actualiza el estado vigente de
  `records.template` y agrega la fila inmutable); `getTemplateVersion` devuelve una versión
  puntual; `startRecord` captura `template_version` en la ficha nueva.
- **Rutas**: `POST /v1/records/templates/:id/versions` (`records.template.write`, reutilizado),
  `GET /v1/records/templates/:id/versions/:versionNumber` (sin permiso, mismo criterio que
  `GET /v1/records/templates`).

## Supuestos

- No se migran fichas ya existentes con un `template_version` retroactivo: antes de esta
  historia no existía el concepto, así que no hay una versión "real" a la que asignarlas. Quedan
  con `template_version = NULL` — no afecta su lectura, que sigue siendo por `content` propio.
- No se valida la forma de `fields` más allá de lo que ya exigía `createTemplate` (no se inventa
  una validación nueva de estructura de campos).

## Cómo verificar

```bash
pnpm --filter api test -- --run records.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Crear una plantilla la deja en la versión 1.
- [x] Publicar una versión nueva no altera ninguna versión anterior.
- [x] Una ficha nueva queda asociada a la versión vigente al momento de abrirla.
- [x] Consultar una versión puntual siempre devuelve los mismos campos, sin importar cuántas se
      publicaron después.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Resolver automáticamente los campos históricos al abrir una ficha vieja (`openRecord` sigue
  devolviendo solo `content`/`templateId`/`templateVersion`; resolver los campos de esa versión
  puntual es responsabilidad de quien la lee, con el endpoint nuevo).
- Migrar o reconstruir un historial de versiones para plantillas creadas antes de esta historia.
