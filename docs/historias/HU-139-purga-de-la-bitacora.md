# HU-139 · Retención y purga de la bitácora (AUD-07)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | AUD       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`AUD-07` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:384-386`): "Plazos de retención por tipo
de registro, con purga programada y constancia de la purga." → Aceptación: "la purga no elimina
registros dentro del plazo legal ni deja huecos silenciosos."

No requiere relevamiento de SIAP: es un requisito de gobierno de datos de AUREA mismo, no una
pantalla o flujo que SIAP tenga o no tenga.

## Decisión de diseño

**Se reutiliza el módulo `retention` (`HU-038`/`HU-047`), no uno nuevo.** `retention.policy` ya
admite `entity = 'audit'` desde su propio diseño original (ver `RetentionEntity` en
`packages/modules/retention/src/domain/retention.ts`), pero nunca se había implementado —
quedaba explícitamente fuera de alcance ("sales, records y audit: fuera de alcance de HU-047").
Esta historia lo cierra, sin tocar la tabla de políticas ni el endpoint de administración
(`PUT /v1/retention/policies`), que ya acepta `audit` tal cual.

**No se integra a `sweepRetention`/`expiryReport`.** Esas funciones recorren _registro por
registro_ (un cliente, un documento, un mensaje), evaluando bloqueos legales y turnos futuros por
ítem — tiene sentido para datos de una persona puntual, no para la bitácora, que puede tener
millones de filas y donde la decisión es un simple corte por fecha sobre toda la tabla. Por eso
se agrega `sweepAuditRetention`, una función aparte en el mismo módulo, que:

1. lee la política activa para `entity = 'audit'` (la del negocio si existe, si no la global —
   mismo criterio de precedencia que `expiryReport`);
2. si no hay ninguna, no hace nada — **no hay plazo de fábrica para la propia bitácora**: a
   diferencia de `records`/`documents`/`sales`/`messages`, que sí traen un plazo por defecto
   (`0020-retention.sql`), acá no hay un fundamento legal conocido de antemano que justifique
   inventar un número. Lo fija cada negocio explícitamente, con su propio `legalBasis`;
3. calcula el corte (`retentionCutoff`, el reverso de `expiryDate`: resta meses en vez de
   sumarlos) y delega el borrado a `purgeAuditLogBefore`, que vive en `@aurea/module-audit` — ese
   módulo es dueño de `audit.log`, así que nadie más lo toca directo (regla de "una sola puerta
   por módulo").

**Cómo se purga sin dejar un hueco silencioso.** `audit.log` es de solo inserción
(`audit_log_immutable`, `HU-0XX`): ni el dueño de la tabla puede alterarla o borrarla. Para
permitir una purga legítima sin abrir la puerta a un borrado arbitrario:

- el disparador pasa a admitir `DELETE` únicamente cuando la sesión trae
  `app.audit_purge = 'on'` — una marca que solo pone `purgeAuditLogBefore`, dentro de su propia
  transacción, nunca una consulta cualquiera (`UPDATE` sigue bloqueado siempre, sin excepción);
- **antes** de borrar nada, `purgeAuditLogBefore` llama a `record()` (la misma función
  encadenada de `AUD-06`) dejando una fila nueva con acción `audit.retention.purge` y el detalle
  de qué se va a purgar (corte, cantidad). Esa fila es la constancia: por eso el hueco que deja la
  purga no es silencioso, hay una prueba encadenada, dentro de la propia bitácora, de que existió
  y por qué;
- la purga alcanza siempre un **prefijo contiguo desde el principio** de la cadena (lo más
  viejo), nunca filas sueltas del medio — es justamente lo que "retención por antigüedad" quiere
  decir. Por eso no hace falta tocar `verifyChain` (`AUD-06`): la fila sobreviviente más vieja
  queda, sin ningún cambio, como el nuevo comienzo de la cadena, y `verifyChain` ya trata el
  primer registro de una cadena sin exigirle una huella previa (igual que a las filas anteriores
  a la migración de `AUD-06`, que quedaron con `hash = NULL`).

**No hay regla que impida la purga dentro del plazo legal** porque `retentionCutoff` solo mira lo
anterior al corte: nunca se le pasa a `purgeAuditLogBefore` una fecha que incluya algo dentro del
plazo. No hace falta un bloqueo legal (`legal_hold`) como el de `patients`, porque las filas de
`audit.log` no son de una persona — son hechos técnicos del sistema, y el único "bloqueo" posible
es, precisamente, no haber vencido el plazo todavía.

**Sin endpoint manual nuevo.** Igual que `sweepRetention`, `sweepAuditRetention` solo se dispara
desde el `worker` (`schedule({ name: "audit.retention_sweep", ... })`, una vez por negocio activo)
— no hay botón en la web para correrla a mano. El plazo se administra con el mismo
`PUT /v1/retention/policies` que ya existía; la pantalla de Auditoría (`Auditoria.tsx`) ya lista
cualquier política activa por `entity`, así que `audit` aparece ahí sin cambios de interfaz.

## Supuestos

- No existe un plazo legal de fábrica para la bitácora de auditoría (a diferencia de la historia
  clínica o la documentación contable, que sí tienen uno citado en `0020-retention.sql`): queda
  sin configurar hasta que el negocio lo defina explícitamente con su propio fundamento legal.
- La purga opera por fecha de creación de la fila, no por tipo de acción: `AUD-07` no distingue
  "tipos de registro" dentro de la propia bitácora, a diferencia de otras entidades del módulo de
  retención.

## Gherkin

```gherkin
Escenario: sin política, la purga programada no hace nada
  Dado un negocio sin política de retención para "audit"
  Cuando corre la purga programada de la bitácora
  Entonces no se borra ninguna fila

Escenario: con política activa, se purga lo vencido y queda constancia
  Dado un negocio con una política de retención para "audit"
  Y filas de bitácora anteriores al plazo vencido
  Cuando corre la purga programada de la bitácora
  Entonces esas filas se eliminan
  Y queda una fila nueva en la propia bitácora con la constancia de la purga
  Y la verificación de integridad de la cadena no reporta ninguna ruptura

Escenario: fuera de la purga programada, la bitácora sigue siendo de solo inserción
  Dado cualquier intento de borrar filas de "audit.log" por fuera de la purga de retención
  Entonces el intento se rechaza
```

## Qué se construyó

- **`packages/modules/audit/migrations/0008-purga-por-retencion.sql`**: el disparador de
  `audit.log` admite `DELETE` solo con la marca de sesión `app.audit_purge = 'on'`; `GRANT DELETE`
  al rol de aplicación.
- **`packages/modules/audit/src/application/audit.ts`**: `purgeAuditLogBefore(context, cutoff)`
  — deja la constancia encadenada y recién después borra.
- **`packages/modules/retention/src/domain/retention.ts`**: `retentionCutoff(today,
  retentionMonths)`, el reverso puro de `expiryDate`.
- **`packages/modules/retention/src/application/retention.ts`**: `sweepAuditRetention(context,
  today?)` — lee la política de `audit`, calcula el corte y delega la purga.
- **`apps/worker/src/index.ts`**: tarea programada `audit.retention_sweep`, una por negocio
  activo, mismo patrón que `retention.sweep`.

## Cómo verificar

```bash
pnpm --filter @aurea/module-retention test -- run
node_modules/.bin/vitest run apps/api/src/audit.test.ts apps/api/src/retention.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] La purga no elimina registros dentro del plazo (sin política, no purga nada; con política,
      solo lo anterior al corte calculado).
- [x] La purga no deja un hueco silencioso: queda una constancia encadenada, dentro de la propia
      bitácora, de qué se purgó y cuándo.
- [x] Fuera de la purga programada, `audit.log` sigue rechazando cualquier `DELETE`/`UPDATE`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Un botón manual en la web para disparar la purga a demanda (igual que `sweepRetention`, solo
  corre programada).
- Un plazo de retención de fábrica para la bitácora: cada negocio lo define con su propio
  fundamento legal.
