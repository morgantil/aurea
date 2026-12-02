# HU-038 — Ejecución programada de las políticas de retención

**Módulo**: RET · **Prioridad**: Should · **Estado**: lista
**Cubre**: la parte de `cobertura-requisitos.md` que describe este módulo como "plazos,
vencimientos, bitácora" — nota de nombres: el análisis funcional usa la sigla `RET` para
"Retención y CRM" (segmentos, campañas, fidelización), un backlog grande y distinto que **no**
toca esta historia. El código de `packages/modules/retention/` es el de retención de datos legal
(anonimizar/purgar/archivar por vencimiento), y es ese el que tenía "ejecución programada"
pendiente. Queda anotado para quien ordene el análisis funcional más adelante.

## Propósito

`anonymizePatientData` ya existe, pero alguien tiene que acordarse de apretar el botón. Un
negocio que nunca entra a la pantalla de retención simplemente nunca cumple sus propias
políticas, aunque estén cargadas.

## Contrato

No hay ruta HTTP nueva: es un trabajo del worker, no una acción de un usuario.

```
sweepRetention(context) → { eligible, anonymized: string[], failed: [{ patientId, reason }] }
```

Corre cada hora (mismo intervalo que `platform.finalize_closures`, configurable por
`SCHEDULED_INTERVAL_MS`), para cada negocio activo.

## Escenarios

```gherkin
Escenario: lo vencido se anonimiza solo
  Dada una política de retención de 1 mes para pacientes
  Y un paciente sin actividad desde hace 3 meses
  Cuando corre la ejecución programada
  Entonces ese paciente queda anonimizado

Escenario: lo reciente no se toca
  Dado un paciente con actividad de hoy
  Cuando corre la ejecución programada
  Entonces no se lo anonimiza

Escenario: no se repite sobre lo ya tratado
  Dado un paciente ya anonimizado por esta política
  Cuando la ejecución programada corre de nuevo
  Entonces no vuelve a aparecer como elegible
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Reutiliza `expiryReport`/`anonymizePatientData` tal como están**: la ejecución programada es
  una orquestación nueva, no una reescritura de las reglas de elegibilidad.
- **Solo la entidad `patients`**: es la única que `expiryReport` ya resuelve (consulta real
  contra `crm.patient`); `records`/`documents`/`sales`/`messages`/`audit` están declaradas en el
  tipo `RetentionEntity` pero `expiryReport` nunca llegó a implementarlas — eso es deuda previa a
  esta historia, no algo que se resuelva acá.
- **El orquestador (listar tenants + recorrerlos) vive en el worker**, no en el módulo: evita que
  `retention` dependa de `platform` solo para listar negocios, cuando esa lista ya la expone
  `platform` para quien la necesite (`listActiveTenantIds`).

## Bug encontrado al escribir la primera prueba que de verdad llegaba a la base

`upsertPolicy` nunca había funcionado: `ON CONFLICT ... DO UPDATE SET ... version = version + 1`
es ambiguo para Postgres porque `EXCLUDED` también tiene una columna `version` — y Postgres valida
la cláusula al planear, así que fallaba incluso en el alta sin conflicto previo. Ninguna prueba
anterior llegaba a esta línea (todas probaban el rechazo por validación). Corregido con un alias
de tabla (`version = p.version + 1`).

**Segundo hallazgo, de diseño**: sin excluir lo ya tratado, cada corrida volvía a encontrar
elegible a quien ya se había anonimizado (el `status` queda en `inactive`, pero `inactive` es un
estado general del paciente, no exclusivo de la anonimización — no sirve para distinguir "ya
tratado" de "inactivo por otro motivo"). Se agregó una exclusión por `retention.action_log` (si ya
existe una fila con esa misma acción para ese paciente, no vuelve a proponerse), que es la fuente
de verdad correcta en vez de inferirlo de una columna que significa otra cosa.

## Cómo verificar

1. Cargar una política de 1 mes para `patients` con `legalBasis`.
2. Forzar `created_at` de un paciente a hace 3 meses (sin turnos ni bloqueos).
3. Llamar `sweepRetention` (no hay ruta: se prueba importando el módulo directo, o esperando al
   worker).
4. El paciente queda anonimizado; correrlo de nuevo no lo vuelve a tocar.

## Criterios de aceptación

- La ejecución programada anonimiza lo vencido y no toca lo reciente.
- Correr la ejecución programada dos veces no reprocesa lo ya tratado.
- `upsertPolicy` funciona (antes no llegaba a probarse con éxito).

## Fuera de alcance

- Extender `expiryReport` a `records`/`documents`/`sales`/`messages`/`audit` (deuda previa, no de
  esta historia).
- El backlog de "Retención y CRM" del análisis funcional (segmentos, campañas, fidelización):
  nombre compartido, código y alcance completamente distintos.
