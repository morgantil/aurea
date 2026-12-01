# HU-026 — Comisión al derivador, honorarios por categoría y reversa

**Módulo**: STAFF · **Prioridad**: Must (CMS-02, CMS-04) + Should (CMS-06, CMS-07) · **Estado**: lista
**Completa**: `docs/source/AUREA-Analisis-Funcional-v1.0.md` → CMS-02, CMS-04, CMS-06, CMS-07
**Corrige**: `docs/cobertura-requisitos.md` etiquetaba por error una fila "CMS — contenido" que no
existe en el análisis funcional. El módulo real `CMS` es **Comisiones y honorarios**, ya parcialmente
construido en `HU-013`. Esta historia cierra lo que le faltaba a ese módulo, no crea uno nuevo.

## Propósito

Que la comisión pueda reconocer a quien refirió la venta (no solo a quien la atendió), que un
profesional con tarifa fija por sesión cobre su honorario sin necesitar una regla de comisión, que
una comisión mal devengada se pueda revertir sin desaparecer, y que haya una consulta para auditar
todo eso por persona, período y concepto.

## Actores

| Actor | Qué puede hacer                                                      |
| ----- | ---------------------------------------------------------------------|
| Dueño | asignar derivador a un turno, fijar categoría y tarifa, revertir     |
| Profesional | ver su devengado incluida la comisión por derivar y su honorario |

## El hueco (CMS-02, CMS-04, CMS-06, CMS-07 contra el código real)

- `staff.commission_entry` solo conocía un concepto: la comisión del profesional que atendió. No
  existía forma de registrar a un derivador distinto.
- La columna `status` de `commission_entry` admitía `'reversed'` en su `CHECK` desde el inicio
  (`0019-staff.sql`) pero **ningún código la usaba nunca**: no había ruta ni caso de uso para
  revertir.
- No existía ningún concepto de "categoría profesional" ni tarifa fija por sesión: todo pago
  dependía de una regla de comisión porcentual o fija sobre la base de la venta.
- No había una consulta agregada de comisiones: solo el listado de pendientes de un profesional a
  la vez (`pendingCommissions`).

## Contrato propuesto

```http
PUT /v1/staff/appointments/:id/referral
{ "referredById": "<professionalId>" }
→ 200 { "appointmentId": "…", "referredById": "…" }

POST /v1/staff/professionals/:id/category
{ "category": "senior" }
→ 200 { "professionalId": "…", "category": "senior" }

POST /v1/staff/fee-rates
{ "category": "senior", "valueMinor": 500000, "validFrom": "2026-12-01" }
→ 201 { "feeRateId": "…" }

GET /v1/staff/fee-rates?category=senior

POST /v1/staff/commissions/:entryId/reverse
{ "reason": "la venta se anuló" }
→ 200 { "entryId": "…", "status": "reversed" }

GET /v1/staff/commissions/report?from=2026-11-01&to=2026-11-30&professionalId=…&concept=referral
→ 200 { "rows": [...], "totalMinor": "…", "count": 3 }
```

## Escenarios

```gherkin
Escenario: comisión al derivador
  Dado que marco a la Dra. Pérez como derivadora del turno de Ana Gómez
  Y la Dra. Pérez tiene una regla de derivación del 10 %
  Cuando el turno se marca atendido y se devenga
  Entonces se genera una comisión para quien atendió (concepto "comisión")
  Y otra distinta para la Dra. Pérez (concepto "derivador")
  Y ambas quedan trazadas a su propio beneficiario

Escenario: honorario por categoría
  Dado que el profesional tiene categoría "senior"
  Y existe una tarifa vigente de $5000 por sesión para "senior"
  Cuando se devenga un turno atendido de ese profesional
  Entonces se genera además un concepto "honorario" de $5000
  Independiente de si tiene o no regla de comisión

Escenario: revertir una comisión
  Dado una comisión devengada y aún no liquidada
  Cuando se revierte con un motivo
  Entonces su estado pasa a "revertida" sin desaparecer
  Y queda su motivo y fecha de reversa visibles
  Y no vuelve a contarse como pendiente para liquidar

Escenario: no se revierte dos veces
  Dado una comisión ya revertida
  Cuando se intenta revertir otra vez
  Entonces se rechaza

Escenario: no se revierte una ya liquidada
  Dado una comisión que ya forma parte de una liquidación emitida
  Cuando se intenta revertir
  Entonces se rechaza y el aviso dice que hace falta un ajuste posterior

Escenario: reporte de comisiones
  Cuando pido el reporte de un período con sus filtros
  Entonces el total coincide con la suma de los devengados no revertidos
  Y cada fila distingue su concepto (comisión, derivador, honorario)
```

## Supuestos (regla 2 de `AGENTS.md`, por no poder preguntar antes de seguir)

- **El derivador se asigna por turno, no por venta**: no existe hoy un vínculo entre
  `scheduling.appointment` y una venta de `sales`, así que el disparador de todo el módulo sigue
  siendo el turno atendido, igual que en `HU-013`. Se guarda en una tabla nueva propia de `staff`
  (`staff.appointment_referral`), **no** se agrega una columna a `scheduling.appointment`: el
  derivador es un dato del negocio de comisiones, no de la agenda, y así el módulo sigue teniendo
  una sola puerta sin tocar el esquema de otro módulo.
- **La categoría profesional también vive en `staff`** (`staff.professional_category`), por el
  mismo motivo: es un dato de cómo se le paga a alguien, no un atributo de `scheduling.professional`.
- **La reversa es una acción explícita**, no automática al cancelar un turno o anular una venta: no
  existe hoy un evento que conecte `sales.sale.cancelled` con el turno que la originó, inventar esa
  conexión sin confirmarlo sería adivinar un requisito (regla 2). Se expone la acción para que quien
  anula la venta en `sales` también revierta la comisión en `staff`, a mano, con motivo.
- **Una comisión ya liquidada no se revierte por esta vía**: la liquidación es inmutable
  (`HU-013`); corregirla es un ajuste posterior, no esta historia.
- **El honorario por categoría es independiente de la comisión**: un profesional puede tener
  ambas, ninguna, o solo una. No se excluyen entre sí porque el análisis funcional no dice que lo
  hagan.
- **El reporte (CMS-07) no pagina**: se asume volumen razonable por período (quincenal/mensual) para
  un negocio chico/mediano, igual criterio que el resto de los reportes de `REP`.

## Casos límite

| Caso                                              | Qué debería pasar                                   |
| -------------------------------------------------- | ---------------------------------------------------- |
| Derivador es el mismo que atendió                  | no se genera comisión de derivador, sería duplicar  |
| Derivador sin regla de derivación vigente          | no se genera comisión, igual que hoy sin regla       |
| Categoría sin tarifa vigente                       | no se genera honorario, no es un error               |
| Revertir una comisión que no existe                | `404`                                                |
| Reporte sin resultados en el período               | `rows: []`, `totalMinor: "0"`, `count: 0`            |

## Cómo verificar

1. Crear un turno, asignarle derivador, marcarlo atendido.
2. `GET /v1/staff/professionals/:id/commissions` de ambos profesionales: cada uno ve su concepto.
3. Fijar categoría y tarifa, repetir con otro turno: aparece el honorario.
4. Revertir una comisión y comprobar que `GET` del reporte ya no la suma en el total.

## Criterios de aceptación

- Un turno con derivador genera dos entradas de comisión trazadas a beneficiarios distintos.
- Un profesional con categoría y tarifa vigente devenga su honorario aunque no tenga regla de
  comisión.
- Revertir cambia el estado sin borrar la fila y expone motivo y fecha.
- El total del reporte es exactamente la suma de `accrued` + `settled`, nunca incluye `reversed`.
- Pruebas contra Postgres real para los cinco escenarios de arriba.

## Fuera de alcance

- Reversa automática al cancelar un turno o anular una venta.
- Aprobación o notificación al derivador.
- Paginación del reporte.

### Actualización 2026-11-30: pantalla en `#/comisiones`

Se agregó la interfaz: asignar derivador por ID de turno, fijar categoría y tarifa de honorario,
lista de comisiones pendientes con reversa (exige motivo) y reporte del mes por profesional
elegido. Probado contra el tenant demo real en navegador, sin errores de consola.

En el camino se encontró y corrigió un bug de permisos no relacionado con la UI en sí: ver
`pendientes.md` (2026-11-30, "bug real encontrado en el camino").
