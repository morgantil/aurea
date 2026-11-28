# Mapa de cobertura documental

**Actualizado**: 2026-11-28 · **Chequeo**: `pnpm check:historias`

Responde una pregunta incómoda: **¿qué está construido y qué está escrito como historia?**

Una pantalla sin historia no se puede probar de forma reproducible: quien la prueba no sabe qué
debería pasar. Este mapa no es decorativo: `pnpm verify` falla si alguna fila queda sin historia.

## Cómo leer la tabla

- **Historia**: existe `HU-###` con criterios de aceptación en Gherkin.
- **Prueba automática**: cubierta por `pnpm e2e`.
- **Captura**: hay evidencia visual en `docs/capturas/`.

## Estado por pantalla

| Pantalla                             | Historia       | Prueba automática | Captura |
| ------------------------------------ | -------------- | ----------------- | ------- |
| Ingreso del centro                   | HU-020         | ✅                | —       |
| Panel con indicadores                | HU-020         | parcial           | ✅      |
| Agenda — ver y cambiar estado        | HU-006         | parcial           | ✅      |
| Agenda — alta de turno               | HU-006         | ✅                | ✅      |
| Pacientes — búsqueda y alta          | HU-007         | ❌                | ✅      |
| Pacientes — edición de contacto      | HU-007         | ✅                | ✅      |
| Pacientes — enlace del portal        | HU-007         | ✅                | ✅      |
| Venta de mostrador y cobro           | HU-003, HU-009 | ✅                | ✅      |
| Cobros y cuenta corriente            | HU-010         | ❌                | ✅      |
| Fichas — borrador y firma            | HU-008         | ❌                | ✅      |
| Fichas — enmienda                    | HU-008         | ✅                | ✅      |
| Fichas — archivos adjuntos           | HU-008         | ❌                | ✅      |
| Reportes del mes                     | HU-015         | parcial           | ✅      |
| Inventario — stock y movimientos     | HU-012         | ❌                | ✅      |
| Inventario — consumo por tratamiento | HU-012         | ✅                | ✅      |
| Comisiones y liquidación             | HU-013         | ✅                | ✅      |
| Mensajes — plantillas y envío        | HU-014         | ❌                | ✅      |
| Plan y consumo del cliente           | HU-016         | ❌                | ✅      |
| Auditoría y retención                | HU-017         | ❌                | ✅      |
| Copiloto                             | HU-018         | ❌                | ✅      |
| Ajustes de sucursal                  | HU-019         | ❌                | ✅      |
| Caja — cierre y arqueo               | HU-004, HU-011 | ❌                | ✅      |
| Portal del paciente — reserva        | HU-021         | ✅                | ✅      |
| Consola del superadmin               | HU-005         | ❌                | ✅      |

**24 flujos, 24 historias.** El documento y el producto coinciden.

## Lectura honesta

- **Historias**: completas. Cada flujo tiene propósito, escenarios, casos límite y cómo verificar.
- **Pruebas automáticas**: **9 de 24** flujos tienen cobertura en `pnpm e2e`. El resto se prueba a
  mano. Ese es el hueco real hoy, y no es de documentación.
- **Capturas**: falta la del ingreso (no aporta) y no hay capturas del estado de error de cada
  pantalla, solo del estado normal.

## Historias más cortas que el resto

HU-015 a HU-021 se escribieron al final y tienen menos escenarios que las primeras. Sirven para
probar, pero no al mismo nivel de detalle. Está anotado en `pendientes.md`.

## Cómo se mantiene

1. Se agrega la pantalla nueva a esta tabla **antes** de escribir el código (regla 12 de `AGENTS.md`).
2. Se escribe su historia.
3. `pnpm verify` falla si la fila quedó sin historia o si cita un archivo inexistente.
