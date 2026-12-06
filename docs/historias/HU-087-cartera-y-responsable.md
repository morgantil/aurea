# HU-087 · Cartera y responsable comercial

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | CLI (CLI-08) |
| **Prioridad** | Must         |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `CLI-08` no estaba construido: no había
columna de responsable comercial ni filtro por ella. El hallazgo interesante fue que el alcance
`"cartera"` ya existía en el catálogo de permisos de `iam` desde el principio —
`crm.patient.write`/`crm.patient.read` ya lo declaraban, y `authorize()` ya lo resolvía— pero
nunca se hacía cumplir en ningún lado: el comentario del propio dominio ya decía "alcances
personales: se resuelven en el repositorio con el alcance devuelto", y ningún repositorio lo
hacía. Mismo patrón que `audit.recordAccess` antes de conectarse: la pieza estaba, pero no se
usaba.

**Hallazgo relacionado, fuera de esta historia**: el mismo alcance `"cartera"` también está
declarado en permisos de `sales`, `documents`, `engagement` y `copilot`. Esta historia resuelve
solo `crm.patient` (lo que pide `CLI-08` literalmente) — los otros módulos quedan con el mismo
hueco, anotado en `pendientes.md`, para no mezclar varios módulos en una historia (regla 1 de
`AGENTS.md`).

## Gherkin

```gherkin
Escenario: con alcance de cartera, solo ve lo propio
  Dado un usuario cuyo rol otorga "cartera" sobre crm.patient.read
  Y un cliente asignado a otro responsable
  Cuando busca o pide ese cliente
  Entonces no aparece en la búsqueda y pedirlo de forma directa da "no existe"

Escenario: con alcance de tenant o sucursal, ve todo
  Dado un usuario cuyo rol otorga alcance de tenant (o de la sucursal del cliente)
  Cuando busca o pide cualquier cliente
  Entonces lo encuentra, tenga o no responsable asignado

Escenario: reasignación individual y masiva
  Cuando se asigna un responsable a un cliente, o a varios a la vez
  Entonces el campo queda actualizado y queda auditado quién lo cambió
```

## Qué se construyó

- `crm.patient.owner_user_id` (nullable, migración `0053`): sin responsable asignado es visible
  para cualquiera con alcance de tenant/sucursal — no se inventa un dueño donde no lo hay.
- `IamContext`/`AuthedRequest` ganó `iamEffectiveScope` (antes solo viajaba en el header de
  respuesta `x-effective-scope`, pensado para quien depura, no para que el propio handler se lea
  a sí mismo): ahora cualquier ruta puede leer `request.iamEffectiveScope` después de
  `requirePermission` y decidir si acota su consulta.
- `searchPatients`/`getPatient` aceptan `restrictToOwner?: string`. Las rutas
  `GET /v1/crm/patients` y `GET /v1/crm/patients/:id` lo activan cuando
  `request.iamEffectiveScope === "cartera"`, con `request.iamUserId` como filtro. Un cliente sin
  responsable asignado queda igual de invisible para un alcance de cartera (no hay excepción para
  "sin dueño").
- `assignOwner`/`assignOwnerBulk` (nuevas): `POST /v1/crm/patients/:id/owner` y
  `POST /v1/crm/patients/owner/bulk`, gateadas por `crm.patient.write`. Con alcance de cartera,
  solo puede reasignar lo que ya es suyo (mismo filtro que la lectura); con tenant/sucursal, puede
  reasignar cualquier cliente a cualquier usuario. Ambas auditadas con `record()` (antes/después
  del responsable, mismo mecanismo de `HU-084`).

## Supuestos

- No se valida que el nuevo responsable tenga algún rol o permiso sobre `crm` — asignar no es lo
  mismo que otorgar acceso; si el usuario asignado no tiene permiso de `crm.patient.read`, de
  todas formas no podrá ver nada. No inventar esa regla adicional, no la pide el requisito.
- `sales`, `documents`, `engagement`, `copilot` con el mismo `scope: "cartera"` sin filtro real:
  ver "Hallazgo relacionado" arriba, anotado en `pendientes.md`, no resuelto acá.

## Cómo verificar

```bash
pnpm db:migrate
pnpm --filter @aurea/module-crm test
pnpm --filter api test -- --run crm.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] Con alcance de cartera, un cliente de otro responsable no aparece en la búsqueda ni se
      puede pedir directo (404, no 403 — no delata que existe).
- [ ] Con alcance de tenant o sucursal, ve y opera cualquier cliente, con o sin responsable.
- [ ] Reasignación individual y masiva, auditada con el responsable anterior y el nuevo.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `sales`, `documents`, `engagement`, `copilot` (mismo alcance `"cartera"` sin filtro real) — ver
  `pendientes.md`.
- `CLI-09` (timeline unificado) y `CLI-12` (exportación) no se tocan acá.
