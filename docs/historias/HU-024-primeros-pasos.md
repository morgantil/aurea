# HU-024 — Primeros pasos de un centro nuevo

**Módulo**: ORG/CAT · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/panel` (bloque de primeros pasos)

## Propósito

Que un centro recién dado de alta **pueda trabajar solo**: cargar sus tratamientos, sus profesionales
y su horario, y recién entonces dar el primer turno.

Hoy un centro nuevo entra y encuentra la agenda vacía: sin tratamientos no hay qué ofrecer, sin
profesionales no hay a quién asignar. El alta funciona, pero el cliente no puede empezar sin ayuda.

## Actores

| Actor                    | Qué puede hacer                      |
| ------------------------ | ------------------------------------ |
| Administrador del centro | completar los primeros pasos         |
| Recepcionista            | ver el progreso; cargar tratamientos |

## Datos previos

- Centro activo con una sucursal, sin tratamientos ni profesionales.
- Al menos un paciente cargado (o ninguno: no bloquea).

## Escenarios

```gherkin
Escenario: el panel muestra qué falta para empezar
  Dado un centro sin tratamientos ni profesionales
  Cuando el administrador entra al panel
  Entonces ve una lista de primeros pasos con lo que falta
  Y cada paso dice cuántos elementos hay cargados

Escenario: cargar un tratamiento
  Cuando completo nombre, duración y precio
  Entonces el tratamiento queda disponible para la venta y la agenda
  Y el paso se marca como cumplido

Escenario: cargar un profesional
  Cuando completo nombre y sucursal
  Entonces el profesional queda disponible para asignar turnos
  Y el paso se marca como cumplido

Escenario: definir el horario de atención
  Cuando indico desde y hasta qué hora atiende la sucursal
  Entonces la agenda deja de ofrecer horarios fuera de ese rango

Escenario: todo listo
  Dado un centro con tratamientos, profesionales y horario
  Entonces el bloque de primeros pasos desaparece
  Y el panel muestra los indicadores normales

Escenario: volver más tarde
  Dado un centro a medio configurar
  Cuando el administrador vuelve al día siguiente
  Entonces el bloque sigue mostrando solo lo que falta
```

## Casos límite

| Caso                               | Qué debería pasar                                             |
| ---------------------------------- | ------------------------------------------------------------- |
| Tratamiento con precio 0           | se acepta, pero se avisa que no se podrá vender               |
| Tratamiento sin duración           | se rechaza: la agenda necesita saber cuánto dura              |
| Profesional sin sucursal           | se rechaza                                                    |
| Horario con fin anterior al inicio | se rechaza con el rango correcto                              |
| Centro que ya tiene datos          | el bloque no aparece                                          |
| Centro con un solo tratamiento     | se puede dar turno; el bloque indica que faltan profesionales |

## Cómo verificar

1. Crear un centro desde `/admin` y entrar con la clave temporal.
2. Ver el bloque de primeros pasos en el panel.
3. Cargar un tratamiento, un profesional y el horario.
4. Comprobar que el bloque desaparece y que la agenda ya permite dar un turno.
5. Evidencia: captura del bloque y de la agenda con un turno creado.

## Criterios de aceptación

- Un centro sin tratamientos **no** puede recibir turnos, y la pantalla lo explica.
- El progreso se calcula con datos reales, no con una marca guardada.
- El bloque desaparece solo cuando lo mínimo está completo.
- Ningún paso obliga a salir de la aplicación.

## Fuera de alcance

- Importar catálogo desde una planilla.
- Sugerir precios de mercado.
- Configurar horarios por profesional (solo por sucursal).
- Cargar obras sociales.
