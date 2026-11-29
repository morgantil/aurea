# SIAP: qué hace el sistema original y en qué punto estamos

**Actualizado**: 2026-11-29 · **Estado del documento**: incompleto por falta de fuente

## Lo primero: falta la fuente

`AGENTS.md` dice que la verdad funcional está en `docs/source/` (análisis funcional, manual de
arquitectura, modelo UX). **Esa carpeta no existe en el repositorio.** Se perdió, nunca se subió o
vivió fuera del repo.

Sin ella, este documento **no puede afirmar qué hace SIAP**: solo puede describir qué hace AUREA y
marcar qué se sabe que el original tiene y acá falta. Cualquier lista completa sería inventada, y una
lista inventada es peor que ninguna.

**Para completarlo hace falta una de estas dos cosas:**

1. Acceso a SIAP (usuario y clave del negocio de prueba) para relevar pantalla por pantalla, o
2. Los documentos/screenshots del relevamiento original, subidos a `docs/source/`.

## Qué hace AUREA hoy (verificable en el código)

Cada línea se puede comprobar: la historia define el comportamiento y el endpoint existe.

| Capacidad                                                               | Historia               | Estado                  | Dónde                                    |
| ----------------------------------------------------------------------- | ---------------------- | ----------------------- | ---------------------------------------- |
| Alta de paciente con aviso de duplicados                                | HU-001, HU-007         | ✅                      | `POST /v1/crm/patients`                  |
| Búsqueda por nombre, documento o teléfono                               | HU-007                 | ✅                      | `GET /v1/crm/patients`                   |
| Edición de datos de contacto                                            | HU-007                 | ✅                      | `PATCH /v1/crm/patients/:id`             |
| Agenda del día y cambio de estado                                       | HU-006                 | ✅                      | `GET /v1/scheduling/appointments`        |
| Alta de turno con solapamiento y pasado validados                       | HU-006                 | ✅                      | `POST /v1/scheduling/appointments`       |
| Alta y baja de profesionales                                            | HU-025                 | ✅                      | `POST /v1/scheduling/professionals`      |
| Venta con líneas, descuento y recibo                                    | HU-009                 | ✅                      | `POST /v1/sales`                         |
| Cobros, antigüedad de deuda y cuenta corriente                          | HU-010                 | ✅                      | `/v1/finance/*`                          |
| Caja: turno abierto, arqueo y cierre con faltante justificado           | HU-011                 | ✅                      | `/v1/finance/cash/*`                     |
| Ficha clínica: borrador, firma y enmienda con versión                   | HU-008                 | ✅                      | `/v1/records/*`                          |
| Archivos adjuntos con tipo y tamaño validados                           | HU-008                 | ✅                      | `/v1/documents`                          |
| Inventario: stock, movimientos, ajuste por conteo                       | HU-012                 | ✅                      | `/v1/inventory/*`                        |
| Receta de insumos por tratamiento (alta y baja)                         | HU-012                 | ✅                      | `/v1/inventory/services/:id/consumption` |
| Comisiones por regla general o por tratamiento, y liquidación quincenal | HU-013                 | ✅                      | `/v1/staff/*`                            |
| Mensajería: plantillas, envío y supresiones por consentimiento          | HU-014                 | ✅ (adaptador simulado) | `/v1/comms/*`                            |
| Reportes del mes con serie y medios de pago                             | HU-015                 | ✅                      | `/v1/reports/*`                          |
| Plan, consumo con topes y facturas del centro                           | HU-016                 | ✅                      | `/v1/billing/*`                          |
| Auditoría y plazos de retención con fundamento legal                    | HU-017                 | ✅                      | `/v1/audit/*`, `/v1/retention/*`         |
| Copiloto con consultas cerradas                                         | HU-018                 | ✅ (determinístico)     | `/v1/copilot/*`                          |
| Ajustes de sucursal con origen de cada valor                            | HU-019                 | ✅                      | `/v1/org/settings`                       |
| Portal del paciente: ver turnos, reservar y cancelar                    | HU-021                 | ✅                      | `/v1/portal/*`                           |
| Primeros pasos de un centro nuevo                                       | HU-024                 | ✅                      | panel                                    |
| Consola del superadmin: alta de centros, planes, facturación, soporte   | HU-005, HU-022, HU-023 | ✅                      | `/v1/platform/*`                         |

## Lo que se sabe que SIAP tiene y acá falta

Estas capacidades **no** están construidas. Están ordenadas por impacto comercial, según lo que el
dueño del producto expresó.

| Falta                                        | Impacto                                                   | Bloqueada por                    |
| -------------------------------------------- | --------------------------------------------------------- | -------------------------------- |
| **Obra social y prepagas**                   | alto: es la forma de pago más común en estética argentina | definición funcional, no técnica |
| **Facturación fiscal (ARCA)**                | alto: sin factura no se opera formalmente                 | credenciales y adaptador         |
| **Cobro con tarjeta y pago desde el portal** | alto                                                      | pasarela de pagos                |
| **Recordatorios automáticos reales**         | alto: es el valor que el cliente compra                   | SMTP / WhatsApp                  |
| **Transferencias de stock entre sucursales** | medio                                                     | decisión de producto             |
| **Consolidado multi-sucursal**               | medio                                                     | decisión de producto             |

## Cómo verificar este documento

1. Levantar el sistema y recorrer las pantallas: cada fila «✅» tiene su historia en
   `docs/historias/` y su pantalla en la aplicación.
2. Contar endpoints: `grep -r "app\.\(get\|post\|patch\|delete\)(" packages/modules/*/src/interface/routes.ts | wc -l`.
3. Correr `pnpm e2e` (20 verificaciones) y `pnpm verify`.
4. Para cada fila «falta», buscar el módulo: si no aparece en `packages/modules/`, no existe.

## Qué haría falta para que otra IA pueda completar la paridad

- `docs/source/relevamiento.md` con las pantallas de SIAP y sus campos.
- Capturas de cada pantalla del original en `docs/source/capturas/`.
- La lista de reportes que imprime SIAP (es lo que más se extraña al migrar).
- El detalle de cómo maneja obra social: planes, coseguros, autorizaciones.
