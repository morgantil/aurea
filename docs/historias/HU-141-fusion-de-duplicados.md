# HU-141 · Unificación de duplicados (CLI-04)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CLI       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`CLI-04` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:415-419`): "Fusiona dos registros
conservando historial, turnos, ventas y documentos en el principal; el secundario queda como
alias." → Aceptación: "no se pierde ninguna referencia; la fusión queda auditada y puede
deshacerse por registro."

No requiere relevamiento de SIAP: es la continuación directa de `CLI-03` (detección de
duplicados, ya construida) — SIAP no fusiona, pero el documento funcional lo pide explícito para
AUREA.

## Decisión de diseño

**Alcance explícito: lo que el requisito enumera, no "todo lo que alguna vez referenció al
cliente".** El texto dice "conservando historial, turnos, ventas y documentos" — cuatro
categorías concretas. `crm.patient` tiene referencias en otros 7 módulos más (`finance`,
`payments`, `plans`, `portal`, `comms`, `engagement`, `retention`), pero moverlas todas
implicaría auditar y repuntar decenas de tablas más, varias con semántica propia que no es obvio
cómo fusionar (p. ej. `engagement.loyalty_movement`, puntos de fidelidad: ¿se suman? ¿se
descartan?). Esta historia cubre exactamente las cuatro categorías nombradas, más la detección de
duplicados (`crm.patient_tag`, `crm.consent`) porque son del propio módulo `crm`; el resto queda
documentado como pendiente explícito, no resuelto a medias ni silenciado.

**Nunca se borra nada.** El secundario no se vacía ni se elimina: queda como alias
(`crm.patient.alias_of`) del principal. Lo que se puede mover sin chocar contra una restricción
`UNIQUE` se mueve (`UPDATE patient_id = principal`); lo que chocaría (una etiqueta o un
consentimiento que el principal ya tenía) se queda tal cual en el secundario, que sigue
existiendo y es consultable por su propio id. Así "no se pierde ninguna referencia" se cumple
literal: cada fila que existía antes de la fusión sigue existiendo después, en un lado o en el
otro.

**`crm.patient_merge.moved` guarda, por fusión, la lista exacta de `tabla + id` que se tocó** —
no una cuenta ni un filtro reconstruible después. Es lo que hace posible deshacer _esa_ fusión
puntual (`undoMergePatients`) sin adivinar qué filas eran del secundario antes: la alternativa
("devolver todo lo que hoy apunta al principal y antes apuntaba al secundario") fallaría si el
principal recibió datos nuevos genuinos después de la fusión.

**Reutiliza el patrón de acceso cruzado entre esquemas ya aceptado en el proyecto**: `crm` ya lee
directo de `scheduling.appointment`, `sales.sale`, `finance.payment`, `comms.message`,
`documents.document` y `portal.activity` en `patientTimeline` (`CLI-09`, `HU-135`). Esta
historia hace lo mismo pero con `UPDATE` en vez de `SELECT` — mismo criterio, mismo tipo de
acceso, no una excepción nueva.

**No se tocan `updated_at`/`version` en las tablas movidas.** No todas las comparten (p. ej.
`scheduling.appointment_series` no tiene ninguna de las dos) y esto es una corrección de datos de
una operación administrativa, no una edición de negocio de las que esas columnas existen para
rastrear.

**No se bloquea una acción nueva contra el alias.** El requisito pide conservar referencias,
auditar y poder deshacer — no pide impedir que alguien, por error, intente agendarle un turno
nuevo al secundario después de fusionado. Hacerlo bien exigiría tocar el chequeo de estado que ya
hace cada módulo al crear sus propias entidades (`scheduling`, `sales`, ...), en varios módulos
más. Se deja fuera de alcance, documentado en `pendientes.md`; lo que sí se hizo, autocontenido en
`crm`, es sacar al alias de la búsqueda normal (`searchPatients` filtra `alias_of IS NULL`) para
que no vuelva a aparecer como si fuera un cliente activo.

## Supuestos

- Alcance de la fusión: `scheduling.appointment`, `scheduling.appointment_series`,
  `scheduling.checkin`, `scheduling.waitlist_entry` (turnos), `sales.sale`, `sales.quote`
  (ventas), `records.record`, `records.access_log` (historial), `documents.document`
  (documentos), `crm.patient_tag`, `crm.consent` (del propio `crm`). Fuera de alcance:
  `finance`, `payments`, `plans`, `portal`, `comms`, `engagement`, `retention` — ver
  `pendientes.md`.
- Sin restricción de cartera (`restrictToOwner`) en la fusión: es una acción administrativa de
  limpieza de datos, no una operación del día a día acotada al responsable comercial del
  cliente.
- No se impide agendar, vender o cargar historial nuevo contra el alias después de la fusión
  (solo se lo saca de la búsqueda normal) — ver Decisión de diseño.

## Gherkin

```gherkin
Escenario: fusionar dos clientes mueve sus referencias al principal
  Dado un cliente principal y un cliente secundario con turnos, ventas, documentos e historial
  Cuando se fusiona el secundario contra el principal
  Entonces esas referencias pasan a apuntar al principal
  Y el secundario queda marcado como alias del principal
  Y la fusión queda auditada

Escenario: una coincidencia que ya existe en el principal no se pierde ni choca
  Dado un cliente principal y un secundario con la misma etiqueta
  Cuando se fusionan
  Entonces la etiqueta del secundario sigue existiendo, sin duplicarse en el principal

Escenario: deshacer una fusión puntual
  Dado una fusión ya aplicada
  Cuando se deshace esa fusión por su propio registro
  Entonces las filas que se habían movido vuelven al secundario
  Y el secundario deja de ser alias
```

## Qué se construyó

- **`packages/modules/crm/migrations/0056-fusion-de-duplicados.sql`**: columna
  `crm.patient.alias_of`; tabla `crm.patient_merge` (guarda `moved`, permite deshacer).
- **`packages/modules/crm/src/domain/patient.ts`**: `assertMergeable` (sin cadenas de alias, sin
  fusionar un cliente consigo mismo).
- **`packages/modules/crm/src/application/patient.ts`**: `mergePatients`, `undoMergePatients`;
  `searchPatients` excluye alias por defecto; `getPatient` expone `alias_of`.
- **Rutas nuevas** (permiso `crm.patient.write`): `POST /v1/crm/patients/:id/merge`,
  `POST /v1/crm/patients/merges/:mergeId/undo`.

## Cómo verificar

```bash
pnpm --filter @aurea/module-crm test -- run
node_modules/.bin/vitest run apps/api/src/crm.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] No se pierde ninguna referencia dentro del alcance definido (turnos, ventas, documentos,
      historial, etiquetas, consentimientos): lo que se mueve pasa al principal, lo que no se
      puede mover sin chocar se queda en el secundario, que sigue existiendo.
- [x] La fusión queda auditada (`crm.patient.merged`, con el detalle de qué se movió).
- [x] Puede deshacerse por registro (`crm.patient.merge_undone`), devolviendo exactamente las
      filas que esa fusión había movido.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Referencias en `finance`, `payments`, `plans`, `portal`, `comms`, `engagement` y `retention` —
  no enumeradas por el texto del requisito; documentadas como pendiente.
- Bloquear una acción nueva contra el alias (agendar, vender, cargar historial): solo se lo saca
  de la búsqueda normal.
- Fusión de más de dos clientes a la vez.
