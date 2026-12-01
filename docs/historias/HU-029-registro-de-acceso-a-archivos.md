# HU-029 — Registro de acceso a archivos

**Módulo**: DOC · **Prioridad**: Must · **Estado**: lista
**Cubre**: DOC-07 (registro de accesos) del análisis funcional.

> Esta historia documenta solo DOC-07. El resto del módulo de archivos (DOC-01 a DOC-08) ya está
> construido desde antes de este proceso de documentación y **todavía no tiene su propia
> historia** — es deuda pendiente, anotada en `pendientes.md`, no inventada ni resuelta acá
> (regla 12 de `AGENTS.md`: la deuda se paga escribiéndola, no declarándola conocida).

## Propósito

Que quede quién descargó qué archivo clínico o administrativo, y cuándo — no alcanza con que el
permiso lo autorice; un acceso legítimo también tiene que quedar trazado, igual que ya pasa con
las fichas clínicas (`records.record.read` + su propia bitácora).

## El hueco

`audit.recordAccess` existe desde el módulo de auditoría original (`packages/modules/audit`) pero
ningún otro módulo lo llamaba nunca — ni `documents`, ni ningún otro. `GET
/v1/documents/:id/content` ya exigía `documents.document.read`, pero una descarga autorizada no
dejaba ningún rastro.

## Escenario

```gherkin
Escenario: la descarga queda registrada
  Cuando alguien descarga el contenido de un archivo
  Entonces queda una fila en la auditoría con la acción, el archivo y quién lo hizo
```

## Supuesto (regla 2 de `AGENTS.md`)

- Se registra la **descarga del contenido** (`GET .../content`), no el listado ni la lectura de
  metadatos (`GET /v1/documents`): es la acción que expone el archivo en sí.

## Cómo verificar

1. Descargar un archivo con `GET /v1/documents/:id/content`.
2. Confirmar en `audit.log` una fila con `action = 'documents.document.downloaded'` y ese
   `entity_id`.

## Criterios de aceptación

- Toda descarga exitosa deja una fila en `audit.log` con el `entity_id` del archivo.

## Fuera de alcance

- Documentar retroactivamente DOC-01 a DOC-06 y DOC-08 (deuda anotada en `pendientes.md`).
- Versionado de archivo (DOC-05, *Could*).
