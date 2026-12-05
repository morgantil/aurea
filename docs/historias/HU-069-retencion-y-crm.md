# HU-069 — Retención, CRM y fidelización (RET) — épica

**Módulo**: engagement (nuevo) · **Prioridad**: Should/Must según la parte · **Partes**: 9

## Contexto

`RET` es la sigla más confundida de todo el proyecto: durante meses, "retención" en este
código significó purga de documentos y mensajes vencidos (`packages/modules/retention`,
`HU-038`/`HU-047`). Esa funcionalidad es real y queda — pero **no es `RET`**. El `RET` del
análisis funcional es "Retención, CRM y fidelización": segmentos de clientes, seguimientos,
campañas, puntos, membresías, encuestas y un tablero. Nueve requisitos, antes de esta historia:
**cero construidos**. Esta épica los construye, en un módulo nuevo (`engagement`) que no toca ni
renombra el `retention` existente — son dos cosas distintas que comparten una sigla por una
casualidad del documento fuente, ya anotada desde `HU-038`/`HU-047`.

**Decisión de arquitectura**: la pertenencia a un segmento **nunca se guarda**. Se calcula en el
momento, con una consulta sobre `crm`/`finance`/`scheduling`/`comms`. Es la única forma de
cumplir el criterio de `RET-01` al pie de la letra ("refleja altas y bajas sin intervención
manual") sin inventar un proceso de recálculo que nadie pidió.

## RET-01 — Segmentos dinámicos (Must)

```gherkin
Escenario: un segmento se define por reglas, no por una lista fija
  Dado un conjunto de criterios sobre datos del cliente (saldo, etiqueta, turnos, contacto)
  Cuando se crea un segmento con esos criterios
  Entonces su conteo refleja exactamente a los clientes que los cumplen en este momento

Escenario: un alta o una baja se refleja sin ningún paso manual
  Dado un segmento ya creado
  Cuando un cliente empieza o deja de cumplir sus criterios
  Entonces la próxima consulta del segmento ya lo refleja, sin recalcular nada a mano
```

## RET-02 — Segmentos predefinidos (Should)

```gherkin
Escenario: seis segmentos listos para usar
  Cuando se siembran los predefinidos de un negocio
  Entonces existen: sin contacto efectivo, con saldo, sin tratamiento en curso, VIP, cumpleaños
    del período, primeras consultas

Escenario: copiar no altera el original
  Dado un segmento predefinido
  Cuando se copia y se modifica la copia
  Entonces el original sigue con sus criterios de siempre, intacto
```

## RET-01/02 — Qué se construyó en esta historia

- `engagement.segment`: nombre, descripción, criterios (lista de condiciones en AND), si es
  predefinido, de qué segmento es copia.
- Ocho campos de criterio, closed-set (nunca una consulta libre): `balance`, `tag`, `status`,
  `birthday_this_month`, `last_attended_days_ago`, `first_attended_days_ago`,
  `has_upcoming_appointment`, `no_outbound_message_days`. Cada uno se traduce a una condición SQL
  fija con el valor como parámetro — el campo y el operador ya se validaron contra un catálogo
  cerrado antes de llegar a la consulta, nunca como texto libre.
- Los seis predefinidos de `RET-02`, sembrables de forma idempotente
  (`POST /v1/engagement/segments/seed-predefined`).
- `PATCH` rechaza editar un predefinido (412); `POST .../copy` lo copia a uno propio, editable.
- `GET /v1/engagement/segments/:id/members`, paginado: los clientes reales de ese segmento ahora.

### Supuestos de los seis predefinidos (regla 2 de `AGENTS.md`)

El análisis funcional los nombra pero no dice cómo calcular cada uno exactamente — se decidió
así, documentado, no inventado en silencio:

- **Sin contacto efectivo**: sin ningún mensaje con `status = 'sent'` en los últimos 90 días (o
  nunca). "Efectivo" se interpretó como "se mandó", no como "se leyó" — no hay tracking de
  lectura en `comms`.
- **Con saldo**: saldo deudor de la cuenta corriente del cliente (`finance`), > 0.
- **Sin tratamiento en curso**: sin ningún turno agendado a futuro (`scheduled`/`confirmed`). Se
  descartó atar esto a un paquete de sesiones en curso (`catalog.package`): hubiera exigido
  construir un seguimiento de consumo de sesiones que no existe hoy, para una historia que no lo
  pedía.
- **VIP**: tiene una etiqueta (`crm.tag`) llamada "VIP" (sin mayúsculas/minúsculas). Reusa el
  sistema de etiquetas que ya existe en vez de inventar un campo nuevo — si el negocio nunca creó
  esa etiqueta, el segmento está vacío, correctamente.
- **Cumpleaños del período**: cumple años este mes (mes calendario actual, siempre dinámico — no
  un mes congelado al crear el segmento).
- **Primeras consultas**: su primera atención real (`status = 'attended'`, la misma definición
  que ya usa `reports.firstVisits`) fue hace 30 días o menos.

## Fuera de alcance de esta historia (quedan para las próximas de la épica)

- `RET-03`/`RET-04` — Seguimientos y sus alertas.
- `RET-05` — Campañas (segmento + plantilla + programación).
- `RET-06` — Puntos de fidelización.
- `RET-07` — Membresías.
- `RET-08` — Encuestas de satisfacción.
- `RET-09` — Tablero de retención.
- **Pantalla propia**: API primero, igual que `HU-061` hizo con la bandeja de conversaciones —
  sin pantalla todavía no bloquea verificar que las reglas y los cálculos son correctos.

## Cómo verificar

1. `POST /v1/engagement/segments/seed-predefined` siembra los seis; repetirlo no duplica nada.
2. Crear un cliente con una etiqueta "VIP" → aparece en el segmento VIP; sacarle la etiqueta → ya
   no aparece, sin tocar el segmento.
3. `PATCH` sobre un predefinido → 412. Copiarlo y editarlo → funciona, el original no cambia.

## Criterios de aceptación

- El conteo de un segmento siempre refleja el estado actual de los datos, nunca uno guardado.
- Un segmento predefinido nunca se modifica directo.
- Ningún criterio permite ejecutar algo que no sea una de las ocho condiciones conocidas.

## Bug encontrado y corregido en el camino (no de este módulo)

`apps/api/src/reports.test.ts` agendaba turnos a una hora fija de "hoy" (`T16:00:00.000Z`,
`T17:00:00.000Z`, etc.) sin considerar que, de tarde, el reloj real ya pasó esa hora — y un turno
en el pasado se rechaza. Cuatro pruebas quedaban frágiles según a qué hora corriera la suite; se
corrigió para usar esa hora fija solo si todavía no pasó.
