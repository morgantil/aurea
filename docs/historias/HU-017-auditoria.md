# HU-017 — Auditoría y retención

**Módulo**: AUD · **Prioridad**: Must · **Pantalla**: `#/auditoria`

## Propósito

Responder «¿qué pasó con esto?» y «¿cuánto tiempo guardamos cada dato?» sin depender de la memoria de
nadie. Es la pantalla que se mira cuando hay un reclamo o una inspección.

## Escenarios

```gherkin
Escenario: plazos de conservación
  Entonces veo cada entidad con su plazo en meses, la acción a aplicar y su fundamento legal
  Y el fundamento no está vacío

Escenario: datos vencidos
  Entonces veo qué datos cumplieron su plazo, con su última actividad
  Y si no hay ninguno, lo dice con un texto

Escenario: bitácora de retención
  Entonces veo las acciones ejecutadas con fecha, entidad y detalle
  Y las entradas son de solo inserción
```

## Casos límite

| Caso                          | Qué debería pasar                       |
| ----------------------------- | --------------------------------------- |
| Política global (de fábrica)  | se ve aunque pertenezca al negocio cero |
| Negocio sin políticas propias | ve las globales, no una lista vacía     |
| Acción sin detalle            | se muestra «sin detalle», no un hueco   |

## Cómo verificar

1. Ir a `#/auditoria`.
2. Comprobar los cuatro plazos con su ley.
3. Evidencia: captura de los plazos.

## Criterios de aceptación

- Ningún negocio ve la pantalla sin políticas: las globales son legibles.
- Cada plazo declara su fundamento legal.
