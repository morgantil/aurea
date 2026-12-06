# HU-088 · Exportación filtrada de clientes

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | CLI (CLI-12) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `CLI-12` no existía: ni endpoint, ni
formato de salida, ni registro de acceso. El proyecto ya tiene el mismo patrón resuelto para
reportes (`REP-03`, `toCsv` + `?format=csv` + `recordAccess`, en `apps/api`/`reports/src/interface/
routes.ts`) — esta historia lo reutiliza en vez de inventar un segundo formato de exportación.

## Gherkin

```gherkin
Escenario: exportar con un filtro da el mismo listado que la pantalla
  Dado un filtro de búsqueda de clientes
  Cuando se pide la exportación con ese mismo filtro
  Entonces el archivo CSV tiene las mismas filas que la búsqueda en pantalla

Escenario: la exportación respeta el alcance de cartera
  Dado un usuario con alcance de cartera
  Cuando exporta
  Entonces solo exporta sus propios clientes, igual que la búsqueda

Escenario: la exportación queda registrada
  Cuando se exporta
  Entonces queda un acceso auditado con el filtro usado
```

## Qué se construyó

- `reports.toCsv` ahora se exporta desde `@aurea/module-reports` (antes solo se usaba dentro del
  propio módulo) — `crm` lo reutiliza, sin inventar un segundo formateador de CSV.
- `GET /v1/crm/patients?format=csv` (mismos parámetros `q`/`status`/`limit` que la búsqueda
  normal, incluido el filtro de cartera que ya aplica la ruta desde `HU-087`): devuelve el
  archivo con `content-disposition: attachment` y deja un `recordAccess` con el filtro usado.
  Sin `?format=csv`, la ruta responde exactamente igual que antes.

## Supuestos

- El límite (`limit`, tope 100, igual que la búsqueda normal) también aplica a la exportación —
  "coincide con el listado en pantalla para el mismo filtro" se interpretó literal: misma
  consulta, mismos parámetros, mismo tope. Si en el futuro se pide exportar más allá del tope de
  pantalla, es un alcance distinto, no inventado acá.

## Cómo verificar

```bash
pnpm --filter api test -- --run crm.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] `GET /v1/crm/patients?format=csv&q=...` devuelve un CSV con las mismas filas que
      `GET /v1/crm/patients?q=...` sin el formato.
- [ ] Queda un `recordAccess` con `action: "crm.patient.export"` y el filtro usado.
- [ ] Con alcance de cartera, la exportación respeta la misma restricción que la búsqueda.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- `CLI-09` (timeline) y `CLI-17` (anonimización) no se tocan acá.
