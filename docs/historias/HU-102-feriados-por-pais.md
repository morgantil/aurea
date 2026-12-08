# HU-102 · Feriados por país (ORG-03)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | ORG   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`ORG-03` es _Must_: "horario de atención por sucursal, con feriados por país y calendario propio".
De las dos piezas, la primera y la del calendario propio ya estaban construidas — desde
`HU-027`, `scheduling.business_hours` resuelve el horario por sucursal (con plantilla propia por
profesional, `HU-032`) y `scheduling.holiday` es el calendario propio de cada sucursal. Lo que
faltaba era "por país": un feriado que bloquea a **todo el negocio**, no uno que haya que cargar
sucursal por sucursal.

## Decisión de diseño

La tabla ya existe: `app.holiday` se creó en la migración original de `org` (`0003-org.sql`, con
columna `country` y todo) pero nunca tuvo código de aplicación — la auditoría del 2026-12-06 la
señaló como "tabla creada, cero código". No hace falta otra tabla: se construye el CRUD sobre la
que ya está.

**"País" es por negocio, no por sucursal.** `app.branch` no tiene una columna de país — solo zona
horaria — y agregarle una para resolver esto sería inventar un dato que ningún requisito pidió.
Como además el resto del sistema ya asume un solo país por negocio (facturación en pesos,
`COB`/AFIP), un feriado de `app.holiday` aplica a **todas** las sucursales del tenant por igual.
Si en el futuro un negocio con sucursales en más de un país lo necesita, ahí sí hace falta
decidir cómo se filtra por sucursal — no es el caso real de hoy.

**Se suma al calendario propio, no lo reemplaza.** `scheduling.holiday` (por sucursal) y
`app.holiday` (por negocio) son dos fuentes independientes; `conflictContext` en `scheduling` las
consulta juntas (`UNION ALL`) y cualquiera de las dos bloquea. Es el mismo criterio de lectura
cruzada entre esquemas que ya usan `engagement`/`copilot` para leer datos de otro módulo sin
declarar una dependencia de paquete.

## Gherkin

```gherkin
Escenario: un feriado del negocio entero bloquea la disponibilidad de cualquier sucursal
  Dado un feriado cargado en `/v1/org/holidays`, sin sucursal
  Cuando se consulta la disponibilidad de un profesional ese día
  Entonces no hay ningún horario libre

Escenario: un feriado del negocio y uno propio de la sucursal se suman, no se pisan
  Dado un feriado del negocio en una fecha y un feriado propio de la sucursal en otra
  Cuando se consulta cualquiera de las dos fechas
  Entonces ambas bloquean igual

Escenario: agendar sobre un feriado del negocio pide el mismo permiso de sobrecupo que cualquier
  otro conflicto
  Cuando se intenta agendar un turno ese día sin el permiso de sobrecupo
  Entonces se rechaza con el mismo criterio que un feriado propio o un bloqueo
```

## Qué se construye

- **`packages/modules/org/src/domain/org.ts`**: `assertHolidayInput` (fecha y nombre
  obligatorios).
- **`packages/modules/org/src/application/org.ts`**: `addHoliday`, `listHolidays` (filtrable por
  año), `removeHoliday` — sobre la tabla `app.holiday` ya existente.
- **`packages/modules/org/src/interface/routes.ts`**: `POST`/`DELETE /v1/org/holidays`
  (`org.holiday.write`, permiso nuevo), `GET /v1/org/holidays` sin permiso (mismo criterio que el
  resto de las lecturas de este módulo).
- **`packages/modules/scheduling/src/application/appointment.ts`**: `conflictContext` suma
  `app.holiday` a la consulta de feriados que ya hacía sobre `scheduling.holiday` — cubre
  automáticamente a quien ya la usa (`createAppointment`, `rescheduleAppointment`,
  `availability`, series), sin tocar cada uno por separado.

## Supuestos

- Un feriado del negocio aplica a todas las sucursales del tenant; no hay país por sucursal
  todavía (ver Decisión de diseño).
- No se valida que no se repita la misma fecha dos veces: si pasa, el bloqueo sigue siendo el
  mismo (una fila o dos de todos modos devuelven "hay feriado").

## Cómo verificar

```bash
node_modules/.bin/vitest run packages/modules/org/src/domain/org.test.ts
pnpm --filter api test -- --run org.test.ts
pnpm --filter api test -- --run scheduling.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un feriado del negocio (sin sucursal) deja la disponibilidad de cualquier sucursal en cero
      ese día.
- [x] Un feriado del negocio y uno propio de una sucursal se suman: ninguno reemplaza al otro.
- [x] Crear o borrar un feriado exige `org.holiday.write`; listarlos no exige permiso.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- País por sucursal (negocios con sucursales en más de un país): no es el caso real hoy, ver
  Decisión de diseño.
- `ORG-08` (agrupación de sucursales) y `ORG-10` (vista consolidada): cada uno necesita su propia
  historia; `ORG-08` además _Could_, no _Must_.
