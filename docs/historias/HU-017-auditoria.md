# HU-017 — Auditoría y retención

**Módulo**: AUD · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/auditoria`

## Propósito

Responder «¿qué pasó con esto?» y «¿cuánto tiempo guardamos cada dato?» sin depender de la memoria de
nadie. Es la pantalla que se mira cuando hay un reclamo, una inspección o una baja de paciente.

## Actores

| Actor                | Qué puede hacer                     |
| -------------------- | ----------------------------------- |
| Dueño del centro     | ver plazos, vencimientos y bitácora |
| Responsable de datos | justificar una retención o una baja |
| Auditor externo      | leer, sin modificar                 |

## Datos previos

- Cuatro políticas globales: documentos 120 meses, mensajes 24, fichas 120 (Ley 26.529 art. 14),
  ventas 120.
- Al menos un negocio con datos anteriores al plazo de mensajes.

## Escenarios

```gherkin
Escenario: plazos de conservación con su fundamento
  Cuando abro la pantalla
  Entonces veo cada entidad con sus meses, la acción a aplicar y su fundamento legal
  Y ningún fundamento está vacío

Escenario: el negocio ve las políticas de fábrica
  Dado un negocio sin políticas propias
  Entonces ve las cuatro globales
  Y no una lista vacía

Escenario: datos con el plazo cumplido
  Entonces veo qué datos vencieron, con su última actividad y la acción que corresponde
  Y distingo los que están listos para tratar de los que no

Escenario: nada vencido
  Dado un negocio con actividad reciente
  Entonces la pantalla dice que no hay datos con el plazo cumplido
  Y no muestra una tabla vacía

Escenario: bitácora de lo ejecutado
  Entonces veo cada acción con fecha, entidad y detalle
  Y las entradas no se pueden editar
```

## Casos límite

| Caso                         | Qué debería pasar                            |
| ---------------------------- | -------------------------------------------- |
| Acción sin detalle           | se muestra «sin detalle», no un hueco        |
| Paciente con bloqueo legal   | figura como no elegible, con el motivo       |
| Política con plazo 0         | no se muestra; se rechaza al crearse         |
| Reloj del navegador alterado | la evaluación usa el reloj del servidor      |
| Historial muy largo          | se ven los últimos y queda claro que hay más |

## Cómo verificar

1. Ir a `#/auditoria` con el negocio de demostración.
2. Comprobar los cuatro plazos y sus fundamentos.
3. Comparar la cantidad de vencidos con lo que devuelve la API.
4. Evidencia: captura de los plazos.

## Criterios de aceptación

- Ningún negocio ve la pantalla sin políticas: las globales son legibles.
- Cada plazo declara su fundamento legal.
- La bitácora es de solo inserción: no hay editar ni borrar.

## Fuera de alcance

- Ejecutar la purga desde la pantalla.
- Editar políticas desde la interfaz.
- Exportar toda la historia de un paciente (HU de portabilidad).
