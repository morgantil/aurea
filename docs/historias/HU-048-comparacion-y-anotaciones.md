| Campo         | Valor                                                                  |
| ------------- | ---------------------------------------------------------------------- |
| **Módulo**    | DOC (interfaz)                                                         |
| **Prioridad** | Should (`DOC-04`) / Could (`DOC-05`, la mitad de interfaz que faltaba) |
| **Estado**    | lista                                                                  |
| **Cubre**     | `DOC-04`, remanente de `DOC-05`                                        |

## Propósito

La galería de fotos (`DOC-03`/`HU-035`) y el versionado (`DOC-05`/`HU-036`) ya existían en la API,
pero sin pantalla: `apps/web` no tenía ninguna galería, solo una lista genérica de archivos
(`componentes/Archivos.tsx`). Esta historia agrega la pantalla: ver la galería de un paciente,
comparar dos fotos lado a lado (`DOC-04`) y marcar sobre una foto dejando la original intacta
(`DOC-05`).

## Contrato

Sin rutas nuevas de negocio — todo ya existía:

- `GET /v1/documents/gallery?patientId=` (`HU-035`)
- `GET /v1/documents/:id` → enlace firmado (`HU-029`)
- `POST /v1/documents/:id/versions` y `GET /v1/documents/:id/versions` (`HU-036`)

Un solo cambio de forma, en la propia `photoGallery` (`documents.ts`): además de
`id, filename, doc_type, created_at, professional_name, treatment_name`, ahora también devuelve
`root_document_id` y `version_number`, y **cada foto aparece una sola vez: la de su versión más
reciente**, ordenada por la fecha de la versión original (no la de la última anotación). Antes,
anotar una foto la hacía aparecer dos veces en la galería (la original y la anotada) porque cada
versión es una fila propia — eso ya pasaba con cualquier documento versionado, pero recién se nota
al usar la galería desde una pantalla.

```http
GET /v1/documents/gallery?patientId=...
→ 200 {
  photos: [
    { id, filename, doc_type, created_at, root_document_id, version_number,
      professional_name, treatment_name },
    ...
  ]
}
```

## Escenarios

```gherkin
Escenario: la galería muestra las fotos de un paciente
  Dado un paciente con fotos cargadas
  Cuando se abre su ficha
  Entonces se ve una grilla con las miniaturas, ordenadas cronológicamente

Escenario: comparar dos fotos no modifica nada
  Dado al menos dos fotos en la galería
  Cuando se eligen dos para comparar
  Entonces se ven lado a lado, alineadas y a la misma escala, sin alterar los archivos originales

Escenario: anotar una foto conserva la original
  Dado una foto de la galería
  Cuando se dibuja sobre ella y se guarda
  Entonces queda una versión nueva (vinculada a la original y a quien la anotó, por el mismo
    mecanismo de `HU-036`) y la galería sigue mostrando una sola miniatura: la más reciente

Escenario: la galería no se infla con cada anotación
  Dado una foto ya anotada una vez
  Cuando se vuelve a abrir la galería
  Entonces aparece una sola vez, con el contenido de la versión más reciente
```

## Supuestos (regla 2 de AGENTS.md)

- **Qué es "anotar"**: dibujar líneas a mano libre sobre la foto con el mouse y guardar el
  resultado. No se construyó un editor de capas ni formas geométricas — el análisis funcional solo
  pide "marcas sobre una foto", y una línea a mano libre ya es una marca. Herramientas de dibujo
  más ricas (texto, flechas, colores) quedan fuera, igual que un editor de imágenes de verdad.
- **Cómo se guarda la marca**: se compone la imagen original más el dibujo en un `<canvas>` y el
  resultado (PNG) se sube como una versión nueva del mismo documento, con `POST
  /v1/documents/:id/versions` — el mecanismo que ya existía para versionar, no uno nuevo. La
  "conservación de la versión original sin alterar" ya la garantiza esa ruta (nunca toca la fila
  original); esta historia no le agrega nada a esa garantía, solo la usa desde una pantalla.
- **Quién es "el autor" de la anotación**: `created_by` de la versión nueva, que ya completa
  `createDocumentVersion` con el usuario de la sesión — dato que ya existía, no se agregó nada. La
  pantalla no muestra ese id (es un UUID sin nombre resuelto en ningún lado del frontend todavía;
  mostrarlo sin nombre no ayuda a nadie) — la vinculación la exige el criterio de aceptación a
  nivel de datos, no a nivel de interfaz.
- **Por qué la galería ahora deja solo la última versión por foto**: sin este cambio, cada vez que
  alguien anota una foto, la galería mostraría dos miniaturas de "la misma" foto (la original y la
  anotada), que es confuso para quien la usa. El historial completo de versiones sigue existiendo
  y consultable (`GET /v1/documents/:id/versions`, ya construido en `HU-036`) — esta historia no
  agrega una pantalla de "ver todas las versiones", porque no hay un criterio de aceptación que la
  pida; alcanza con que el dato esté ahí.
- **Enlaces firmados para las miniaturas**: la pantalla pide un enlace por foto al cargar la
  galería (mismo endpoint que ya usaba "Abrir" en `Archivos.tsx`, `GET /v1/documents/:id`, vence a
  los 10 minutos en vez del defecto de 5 — una galería se queda abierta más que una descarga
  puntual). No se construyó una ruta de miniaturas aparte: no hay un requisito que la pida y la
  imagen completa ya sirve.

## Cómo verificar

1. Abrir la ficha de un paciente con fotos cargadas (sección "Galería"): se ve la grilla.
2. Elegir dos fotos (clic): aparecen lado a lado en "Comparar", misma altura, sin recortar.
3. Elegir "Anotar" en una foto, dibujar una línea, "Guardar": la miniatura de esa foto cambia a la
   versión anotada; la galería sigue mostrando una sola miniatura para esa foto, no dos.
4. Confirmar en la base que existen dos filas en `documents.document` (la original intacta y la
   nueva), vinculadas por `root_document_id`.

## Criterios de aceptación

- Existe una pantalla de galería por paciente, alcanzable desde la ficha.
- Elegir dos fotos las muestra lado a lado, alineadas y a la misma escala, sin modificar los
  documentos originales.
- Anotar una foto crea una versión nueva vinculada a la original y a su autor, y la original
  queda intacta — la galería muestra la más reciente, una sola vez.

## Fuera de alcance

- Herramientas de dibujo más allá de una línea a mano libre (formas, texto, colores, deshacer).
- Pantalla dedicada de historial de versiones (el dato ya es consultable por API).
- Miniaturas livianas (hoy la "miniatura" es la imagen completa, redimensionada por CSS).
- Comparación de más de dos fotos a la vez.
