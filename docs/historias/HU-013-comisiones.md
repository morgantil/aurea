# HU-013 — Comisiones y liquidación

**Módulo**: STAFF · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/comisiones`

## Propósito

Que el profesional sepa cuánto va a cobrar y que la liquidación quincenal se emita desde la pantalla,
sin planilla paralela ni discusión sobre números.

## Actores

| Actor       | Qué puede hacer           |
| ----------- | ------------------------- |
| Dueño       | definir reglas y liquidar |
| Profesional | ver su devengado          |

## Datos previos

- Profesional activo: Dra. Sofía Ruiz.
- Regla general del 30 % creada.

## Escenarios

```gherkin
Escenario: ver el devengado
  Cuando elijo un profesional
  Entonces veo cuánto tiene pendiente de liquidar
  Y cuántos turnos lo componen

Escenario: regla general
  Cuando agrego una regla del 40 % para todos los servicios
  Entonces aparece en la lista "40 % · todos los servicios"
  Y las reglas activas aumentan en uno

Escenario: regla por tratamiento
  Dado que elijo alcance "Un tratamiento" y "Limpieza facial"
  Cuando agrego una regla del 45 %
  Entonces la lista muestra "45 % · Limpieza facial"
  Y el aviso nombra el tratamiento, no un código

Escenario: liquidar la quincena
  Dado un profesional con comisiones pendientes
  Cuando elijo mes y quincena y toco "Liquidar"
  Entonces se emite la liquidación con su total y cantidad de turnos
  Y pasa al historial de liquidaciones

Escenario: no se liquida sin comisiones
  Cuando no hay comisiones pendientes en el período
  Entonces el botón de liquidar está deshabilitado
  Y el texto explica por qué
```

## Casos límite

| Caso                                 | Qué debería pasar                                  |
| ------------------------------------ | -------------------------------------------------- |
| Regla con porcentaje mayor a 100     | se rechaza                                         |
| Dos reglas del mismo alcance         | se aplica la más específica, y la pantalla lo dice |
| Liquidar dos veces la misma quincena | se rechaza por período ya liquidado                |
| Profesional sin reglas               | devengado en cero y aviso de que no comisiona      |

## Cómo verificar

1. Ir a `#/comisiones`, elegir la Dra. Ruiz.
2. Crear una regla general y una por tratamiento.
3. Comprobar las etiquetas en la lista.
4. Evidencia: captura con las dos reglas y el aviso de la última.

## Criterios de aceptación

- Cada regla muestra su alcance en lenguaje claro, nunca un código interno.
- El porcentaje se muestra como «45 %», no como puntos básicos.
- `pnpm e2e` cubre la regla por tratamiento.

## Fuera de alcance

- Reglas por categoría de servicio.
- Aprobación del profesional sobre la liquidación.
