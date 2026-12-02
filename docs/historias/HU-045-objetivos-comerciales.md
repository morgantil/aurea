# HU-045 — Objetivos comerciales

**Módulo**: STAFF · **Prioridad**: Should · **Estado**: lista
**Cubre**: RRH-06 del análisis funcional.

## Propósito

Fijar una meta de ventas por período para un profesional, y ver el avance **calculado**, no
cargado a mano — exactamente lo que pide la aceptación de RRH-06.

## De dónde sale el avance

`staff.commission_entry` ya guarda, por cada turno atendido, `base_minor` (el monto de la venta
atribuida a ese profesional, antes de aplicar ninguna regla de comisión) con `earned_on` (la
fecha). El avance de un objetivo es la suma de `base_minor` de las entradas no reversadas de ese
profesional dentro del período del objetivo — el mismo dato que ya usa el devengo de comisiones,
no uno nuevo.

## Contrato

```http
POST /v1/staff/targets
{ "professionalId", "periodStart", "periodEnd", "targetMinor" }
→ 201 { id }

GET /v1/staff/targets?professionalId=...
→ 200 { targets: [{ id, periodStart, periodEnd, targetMinor, achievedMinor, percentage }, ...] }
```

## Escenarios

```gherkin
Escenario: el avance se calcula, no se carga
  Dado un objetivo de un profesional para un período
  Y turnos atendidos suyos dentro de ese período, con comisión devengada
  Cuando se consulta el objetivo
  Entonces el avance es la suma de esas ventas atribuidas, sin que nadie lo haya tipeado

Escenario: una comisión reversada no cuenta
  Dada una de esas entradas reversada después
  Cuando se consulta el objetivo de nuevo
  Entonces el avance baja: la reversa no suma

Escenario: ventas fuera del período no cuentan
  Dado un turno atendido antes o después del período del objetivo
  Cuando se consulta el avance
  Entonces esa venta no se incluye
```

## Supuestos (regla 2 de `AGENTS.md`)

- **"Roles comerciales" es cualquier profesional con comisiones devengadas**: no se inventó un
  nuevo concepto de "rol" — quien ya genera `commission_entry` (porque atiende turnos con una
  regla de comisión activa) es, por definición, alguien a quien le cabe un objetivo de ventas.
- **El objetivo no bloquea ni avisa nada**: es una meta y su avance, para que el negocio lo mire
  — no hay alertas de objetivo incumplido ni ninguna acción automática al llegar al 100 %.
- **Períodos superpuestos se permiten**: no se valida que los objetivos de un profesional no se
  pisen en el tiempo — es una decisión de quien los carga, no una regla del sistema.

## Cómo verificar

1. Crear un objetivo de un profesional para el mes en curso.
2. Hacer que atienda un turno con comisión devengada, dentro de ese período.
3. Consultar el objetivo: el avance refleja el monto de ese turno.
4. Reversar esa comisión y consultar de nuevo: el avance baja.

## Criterios de aceptación

- El avance de un objetivo se calcula desde `commission_entry`, nunca se recibe como dato de
  entrada.
- Una entrada reversada no cuenta para el avance.
- Una entrada fuera del período del objetivo no cuenta.

## Fuera de alcance

- Alertas o acciones al alcanzar (o no) el objetivo.
- Objetivos por equipo o por sucursal, en vez de por profesional.
