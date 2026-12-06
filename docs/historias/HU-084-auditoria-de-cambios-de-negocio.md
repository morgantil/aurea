# HU-084 · Auditoría de cambios de negocio

| Campo         | Valor                        |
| ------------- | ---------------------------- |
| **Módulo**    | AUD (AUD-01, AUD-03) / RT-08 |
| **Prioridad** | Must                         |
| **Estado**    | lista                        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `audit.record()` —la función que guarda un
cambio con su valor anterior y posterior— solo se llamaba desde las sesiones de soporte. Ningún
módulo de negocio la usaba: un cambio de precio, un permiso otorgado o un consentimiento revocado
no dejaban rastro reconstruible, aunque el mecanismo ya existía y estaba probado. `RT-08` exige
"se puede reconstruir la historia de un precio, un permiso y un consentimiento" — literal, los
tres ejemplos que da el requisito. `AUD-03` exige lo mismo para precios en particular ("un cambio
de precio muestra el valor anterior, el nuevo, quién y cuándo").

Esta historia conecta `record()` (ya construido, ya probado, en `@aurea/module-audit`) a dos de
los tres puntos que el requisito nombra: `catalog.setPrice` y `crm.setConsent`. No se construye
ningún mecanismo nuevo — es cablear, mismo patrón que ya se usó para `recordAccess` en
`crm`/`documents`/`finance`/`reports`.

**El tercer caso (`iam.assignRole`, "un permiso") no se resuelve acá**: `@aurea/module-audit` ya
depende de `@aurea/module-iam` (para `requirePermission` en sus propias rutas), así que `iam`
llamando a `audit` directamente sería una dependencia circular. Se resuelve en `HU-085` con el
mismo mecanismo que ya usa el proyecto para este problema exacto (`iam.user.invited` consumido
por el trabajador porque `iam` no puede depender de `comms`, tampoco): el evento
`iam.role.assigned`, que `iam` ya publica, se consume en `apps/worker`, que sí puede depender de
los dos.

## Gherkin

```gherkin
Escenario: un cambio de precio queda auditado con el valor anterior y el nuevo
  Dado un servicio con un precio vigente
  Cuando se define un precio nuevo para ese servicio
  Entonces la bitácora tiene una entrada con el precio anterior, el nuevo, quién y cuándo

Escenario: cambiar un consentimiento queda auditado con el valor anterior
  Dado un consentimiento ya otorgado
  Cuando se revoca
  Entonces la bitácora tiene una entrada con el valor anterior (otorgado) y el nuevo (revocado)

Escenario: el primer consentimiento de un tipo también queda auditado
  Dado que un paciente no tiene consentimiento de un tipo todavía
  Cuando se otorga por primera vez
  Entonces la bitácora tiene una entrada con el valor anterior nulo y el nuevo otorgado
```

## Qué se construyó

- `catalog.setPrice`: antes de cerrar la versión vigente, se lee su importe. Después de insertar
  la nueva, llama `record(tx, context, { action: "catalog.price.changed", entityType:
  "catalog.service", entityId: serviceId, detail: { before: {...} | null, after: {...} } })`,
  dentro de la misma transacción — si el precio no se escribe, la auditoría tampoco, y viceversa.
- `crm.setConsent`: antes del `UPSERT`, se lee el valor actual (`granted`) si existe. Después,
  llama `record()` con `action: "crm.consent.changed"`, `entityType: "crm.patient"`, `entityId:
  patientId`, y `{ before: boolean | null, after: boolean }` en el detalle.
- Los tres casos reutilizan `historyForEntity()` (ya existente, sin cambios) para consultar la
  historia reconstruida — no hizo falta ninguna consulta nueva.

## Cómo verificar

```bash
pnpm --filter @aurea/module-catalog test
pnpm --filter @aurea/module-crm test
pnpm verify
```

## Criterios de aceptación

- [ ] `setPrice` deja una entrada en `audit.log` con precio anterior y nuevo.
- [ ] `setConsent` deja una entrada con el valor anterior (incluyendo `null` la primera vez) y el
      nuevo.
- [ ] Las dos entradas son consultables por `historyForEntity` con el `entityType`/`entityId`
      correspondiente.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `iam.assignRole` ("un permiso", el tercer ejemplo de `AUD-01`/`RT-08`) — ver `HU-085`, por la
  dependencia circular explicada arriba.
- `IAM-14` (consumir eventos de login/logout) — también `HU-085`, mismo mecanismo.
- `AUD-06`/`AUD-07`/`AUD-08` (integridad encadenada, purga, exportación) no se tocan acá.
