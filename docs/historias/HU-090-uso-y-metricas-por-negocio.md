# HU-090 · Uso y métricas por negocio

| Campo         | Valor        |
| ------------- | ------------ |
| **Módulo**    | PLT (PLT-09) |
| **Prioridad** | Should       |
| **Estado**    | lista        |

## Propósito

La auditoría de cobertura del 2026-12-06 encontró que `PLT-09` no existía como reporte propio:
`billing.usage` (ya usado por la consola de superadmin desde `HU-076`) da una foto del momento
(usuarios activos, sucursales, pacientes, almacenamiento, mensajes del mes en curso), pero
`PLT-09` pide un reporte **por período** elegible, con dos métricas que `billing.usage` no tiene:
consultas de copiloto y errores.

Esta historia agrega lo que se puede construir con datos que ya existen, sin inventar un
mecanismo nuevo: "usuarios activos" se redefine, para un reporte por período, como quién inició
sesión en ese rango — dato que existe desde `HU-085` (el trabajador audita
`iam.user.logged_in`). "Envíos" y "consultas de copiloto" se cuentan directo de sus tablas. El
almacenamiento sigue siendo una foto del momento (no tiene sentido "almacenamiento del período",
es cuánto hay guardado ahora).

**"Errores" no se construye**: no existe ningún registro de errores por negocio en todo el
proyecto — ni una tabla, ni un log estructurado por tenant. Definir qué cuenta como "error"
(¿un 5xx?, ¿un `DomainError`?, ¿una excepción no capturada?) es una decisión de producto que no
está en los documentos fuente, y construir el mecanismo de registro es trabajo aparte, no una
conexión de algo que ya existe. Se anota como supuesto y se sigue, regla 2 de `AGENTS.md`.

## Gherkin

```gherkin
Escenario: el reporte de un período coincide con los contadores reales
  Dado un negocio con logins, envíos y consultas al copiloto en un período
  Cuando se pide el reporte de uso de ese período
  Entonces cada número coincide con contar directo esas tablas para el mismo rango

Escenario: sin período, se usa el mes en curso
  Cuando se pide el reporte sin indicar fechas
  Entonces cubre desde el primer día del mes actual hasta hoy
```

## Qué se construyó

- `audit.countDistinctActors(context, action, from, to)`: cuenta usuarios distintos que
  dispararon una acción en un rango — reutilizable, no solo para login.
- `comms.countMessagesSent(context, from, to)` y `copilot.countQueries(context, from, to)`:
  conteos directos y acotados por período.
- `platform.usageReport(tenantId, { from?, to? })`: combina lo anterior más `billing.usage` (para
  almacenamiento, que no es por período). `GET /v1/platform/tenants/:id/usage?from=&to=`, gateada
  por `requireOperator` (consola de superadmin), igual que el resto de `PLT`.

## Supuestos

- "Usuarios activos" para este reporte = usuarios distintos con al menos un login exitoso en el
  período (no el total de usuarios con `status = 'active'`, que es lo que mide `billing.usage`
  para los topes del plan — son dos preguntas distintas con el mismo nombre).
- "Errores" no se construye — ver Propósito. Queda anotado en `pendientes.md` como una decisión
  de producto pendiente, no una conexión de algo existente.

## Cómo verificar

```bash
pnpm --filter api test -- --run platform.test.ts
pnpm verify
```

## Criterios de aceptación

- [ ] El reporte de un período da los mismos números que contar manualmente logins, mensajes y
      consultas de copiloto en ese rango.
- [ ] Sin período, usa el mes en curso.
- [ ] Gateado por `requireOperator`, igual que el resto de la consola.
- [ ] `pnpm verify` completo en verde (salvo `check:boundaries`, ya conocido por versión de Node).

## Fuera de alcance

- "Errores" como métrica — ver Propósito y `pendientes.md`.
- `PLT-12` (sesión real de la consola) no se toca acá.
