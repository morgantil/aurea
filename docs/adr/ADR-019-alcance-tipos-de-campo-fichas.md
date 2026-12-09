# ADR-019 · Alcance de los tipos de campo nuevos en fichas (REG-02)

**Estado**: aceptado, revisado dos veces · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`REG-02` pide cuatro tipos de campo que las fichas clínicas todavía no tienen: archivo, imagen,
firma y campo calculado. El dueño del producto pidió explícitamente empezar por "lo más sencillo
y más económico, después agregamos más" — había que traducir eso a cuáles construir primero.

## Primera decisión (2026-12-08): firma y calculado ahora, archivo e imagen después

Se aprobó construir primero firma y calculado, y diferir archivo/imagen por la supuesta falta de
un proveedor de almacenamiento elegido en el proyecto.

**Corregido al implementar (mismo día), dos veces:**

1. Firma: se asumió que `records.signRecord` ya capturaba un trazo visual — no es cierto, solo
   cambia el estado a `signed` con autor y momento. Se construyó igual (el trazo entra como
   texto en el mismo `content`, sin storage nuevo) — ver `HU-115`.
2. Archivo e imagen: se asumió que "no hay ningún proveedor de almacenamiento elegido en todo el
   proyecto" — **tampoco es cierto**. `documents` ya tiene un puerto de almacenamiento completo
   (`StoragePort`/`LocalStorage`, bytes a disco con URL firmada) **y** un flujo de subida de
   punta a punta (`uploadDocument`) que ya admite `ownerType: "record"` — una ficha ya puede ser
   dueña de un archivo, el modelo lo contempla desde antes de esta historia. La premisa que
   justificaba diferirlos era falsa.

## Decisión final: se construyen los cuatro

No queda ninguna pieza de `REG-02` sin decisión ni sin camino de construcción:

- **Archivo/imagen** (`HU-119`): un campo de ese tipo guarda, no el binario, sino el
  `documentId` que devuelve `documents.uploadDocument({ownerType: "record", ownerId:
  recordId, ...})` — la ficha sube el archivo a través de `documents` (una sola puerta, no se
  reimplementa storage en `records`), y el campo lo referencia como cualquier otro dato. La
  lectura reusa `GET /v1/documents/:id`, ya construido.

## Cuándo revisar esto

No queda nada por revisar: los cuatro tipos de campo de `REG-02` tienen su decisión y su
construcción.

## Consecuencias

**Se gana**: `REG-02` queda completo, sin inventar ningún mecanismo nuevo — se reusó lo que ya
existía en `documents`, dos veces mal descartado por error antes de revisarlo.

**Se pierde / queda pendiente**: nada de `REG-02`. Queda como lección (ver `pendientes.md`):
antes de declarar "no existe" algo en este proyecto, conviene buscarlo primero — ya pasó dos
veces en el mismo ADR.
