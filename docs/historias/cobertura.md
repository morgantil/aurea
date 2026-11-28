# Mapa de cobertura documental

**Actualizado**: 2026-11-28

Responde una pregunta incómoda: **¿qué está construido y qué está escrito como historia?**

Una pantalla sin historia no se puede probar de forma reproducible: quien la prueba no sabe qué
debería pasar. Y una historia sin pantalla es una promesa sin producto.

## Cómo leer la tabla

- **Historia**: existe `HU-###` con criterios de aceptación en Gherkin.
- **Prueba automática**: cubierta por `pnpm e2e` (`tools/e2e/circuito.mjs`).
- **Captura**: hay evidencia visual en `docs/capturas/`.

## Estado por pantalla

| Pantalla                             | Historia          | Prueba automática | Captura | Qué falta         |
| ------------------------------------ | ----------------- | ----------------- | ------- | ----------------- |
| Ingreso (login del centro)           | ❌                | ✅                | —       | historia          |
| Panel con indicadores                | ❌                | parcial           | ✅      | historia          |
| Agenda (ver y cambiar estado)        | ❌                | parcial           | ✅      | historia          |
| Agenda — alta de turno               | ❌                | ✅                | ✅      | historia          |
| Pacientes — búsqueda y alta          | HU-001            | ❌                | ✅      | prueba            |
| Pacientes — edición de contacto      | ❌                | ✅                | ✅      | historia          |
| Pacientes — enlace del portal        | ❌                | ✅                | ✅      | historia          |
| Venta (presupuesto y cobro)          | HU-003            | ✅                | ✅      | —                 |
| Cobros y cuenta corriente            | ❌                | ❌                | ✅      | historia y prueba |
| Fichas clínicas (borrador, firma)    | ❌                | ❌                | ✅      | historia y prueba |
| Fichas — enmienda                    | ❌                | ✅                | ✅      | historia          |
| Fichas — archivos adjuntos           | ❌                | ❌                | ✅      | historia y prueba |
| Reportes                             | ❌                | parcial           | ✅      | historia          |
| Inventario — stock y movimientos     | ❌                | ❌                | ✅      | historia y prueba |
| Inventario — consumo por tratamiento | ❌                | ✅                | ✅      | historia          |
| Comisiones y liquidación             | ❌                | ✅                | ✅      | historia          |
| Mensajes (plantillas y envío)        | ❌                | ❌                | ✅      | historia y prueba |
| Plan y consumo (vista del cliente)   | ❌                | ❌                | ✅      | historia          |
| Auditoría y retención                | ❌                | ❌                | ✅      | historia          |
| Copiloto                             | ❌                | ❌                | ✅      | historia          |
| Ajustes de sucursal                  | ❌                | ❌                | ✅      | historia          |
| Caja (cierre y arqueo)               | HU-004            | ❌                | ✅      | prueba            |
| Portal del paciente (reserva)        | ❌                | ✅                | ✅      | historia          |
| **Consola de AUREA (superadmin)**    | HU-005 (borrador) | ❌                | ❌      | **todo**          |

## Lectura honesta

**De 24 flujos, solo 4 tienen historia escrita.** El resto se construyó sin criterio de aceptación
previo, que es exactamente lo que las reglas del proyecto prohíben. La consecuencia práctica: hoy
nadie puede probar esas pantallas sin leer el código.

Ese es el trabajo de documentación pendiente, y va antes de sumar funciones nuevas.

## Orden de la deuda

1. **Protocolo de prueba** (`docs/qa/protocolo.md`): cómo probar, con qué datos y cómo reportar.
2. **Historias del superadmin** (HU-005): es lo único que no existe ni en código.
3. **Historias de las pantallas construidas**: 20 flujos, una historia por flujo.
4. **Historias faltantes**: ingreso del centro, cobros, fichas, reportes, inventario, mensajes,
   plan, auditoría, copiloto, ajustes y portal.
