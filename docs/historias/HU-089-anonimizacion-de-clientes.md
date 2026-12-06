# HU-089 · Anonimización de clientes

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | CLI (CLI-17) |
| **Prioridad** | Must         |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `CLI-17` solo tenía la mitad: la baja
lógica (`changePatientStatus`) ya existía, pero ante un pedido de supresión de datos personales
no había ninguna función que anonimizara. Esta historia construye esa mitad.

## Gherkin

```gherkin
Escenario: anonimizar borra los datos personales, no la fila
  Dado un cliente con nombre, documento, contacto y notas
  Cuando se anonimiza
  Entonces esos campos quedan vacíos o con un valor neutro
  Y el cliente sigue existiendo (mismo id)

Escenario: anonimizar no toca la historia económica
  Dado un cliente con ventas, pagos y turnos
  Cuando se anonimiza
  Entonces las ventas, pagos y turnos siguen intactos, con los mismos montos y fechas

Escenario: la bitácora no guarda los datos borrados
  Cuando se anonimiza
  Entonces la auditoría registra que pasó, pero no los valores anteriores
```

## Qué se construyó

- `crm.patient.anonymized_at` (migración `0054`): marca cuándo pasó, no se infiere de que el
  nombre haya quedado en un valor fijo.
- `anonymizePatient(context, patientId, restrictToOwner?)`: pone en `NULL` (o en el valor neutro
  `"Cliente anonimizado"` para `full_name`, que no tiene restricción de unicidad) los campos
  personales: `document`, `tax_id`, `birth_date`, `gender`, `email`, `phone`, `phone_alt`,
  `address`, `city`, `occupation`, `notes`. `document = NULL` evita chocar con el índice único
  `patient_document_unique` si se anonimiza más de un cliente. No toca `status` (la baja lógica
  es una decisión aparte, ya resuelta) ni ninguna otra tabla — nada que referencie `patient_id`
  se altera.
- **La auditoría no guarda los valores borrados**: `record()` se llama con
  `action: "crm.patient.anonymized"` y `detail: { anonymizedAt }`, sin ningún campo personal —
  guardar el "antes" en la bitácora sería reconstruir lo que se pidió borrar.
- `POST /v1/crm/patients/:id/anonymize`, gateada por `crm.patient.write`, mismo criterio de
  alcance de cartera que `assignOwner` (`HU-087`).

## Supuestos

- No se anonimizan `crm.consent` ni `crm.patient_tag` — no lo pide el criterio de aceptación
  ("la anonimización no altera saldos, movimientos ni reportes históricos" habla de lo
  económico, no de consentimientos) y no hay una razón evidente para borrarlos: saber que alguien
  pidió no ser contactado sigue siendo relevante después de anonimizar sus datos de contacto.
- No se verificó la historia clínica (`records`) ni los documentos (`documents`): el criterio de
  `CLI-17` es sobre los datos del cliente en `crm`, y `REG`/`DOC` tienen sus propias reglas de
  retención ya documentadas aparte.

## Cómo verificar

```bash
pnpm db:migrate
pnpm --filter api test -- --run crm.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Anonimizar deja los campos personales vacíos o neutros, sin borrar la fila.
- [ ] Una venta/pago/turno previo al cliente sigue con sus mismos montos y fechas después.
- [ ] La bitácora registra el hecho, sin ningún dato personal en el detalle.
- [ ] Respeta el alcance de cartera igual que el resto de `crm.patient`.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `CLI-09` (timeline) no se toca acá.
- Anonimización de `records`/`documents` — fuera de este alcance, ver Supuestos.
