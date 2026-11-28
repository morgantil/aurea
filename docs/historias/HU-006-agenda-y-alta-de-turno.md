# HU-006 — Agenda del día y alta de turno

**Módulo**: AGE · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/agenda`

## Propósito

Que la recepcionista vea el día completo y dé un turno nuevo sin llamar a nadie ni salir de la
pantalla. Es la acción más frecuente de un consultorio: si tarda o falla, el resto del sistema deja
de importar.

## Actores

| Actor         | Qué puede hacer                                            |
| ------------- | ---------------------------------------------------------- |
| Recepcionista | ver la agenda, agendar, cambiar el estado de un turno      |
| Profesional   | lo mismo, limitado a su propia agenda (ver HU de permisos) |

## Datos previos

- Negocio con al menos una sucursal activa.
- Un tratamiento activo con precio vigente (`catalog.service`).
- Un profesional activo en esa sucursal.
- Un paciente activo con consentimiento de reserva (`crm.patient`).

## Escenarios

### Ver la agenda de un día

```gherkin
Escenario: la agenda muestra los turnos del día elegido
  Dado que estoy en la pantalla de agenda
  Cuando elijo una fecha con turnos
  Entonces veo una fila por turno con hora, paciente, tratamiento, profesional y estado
  Y cada fila permite cambiar el estado del turno

Escenario: un día sin turnos lo dice con un texto
  Dado un día sin turnos
  Entonces veo "No hay turnos para ese día."
  Y no veo una tabla vacía
```

### Agendar un turno

```gherkin
Escenario: alta con los datos mínimos
  Dado que abro "Agendar un turno"
  Cuando busco al paciente por nombre y lo elijo
  Y elijo un tratamiento
  Y elijo un profesional
  Y indico una hora futura
  Entonces el turno se crea
  Y veo el aviso "Turno de <paciente> agendado para las <hora>."
  Y el turno aparece en la tabla del día

Escenario: la búsqueda de paciente no encuentra a nadie
  Cuando escribo un nombre que no existe
  Entonces no hay resultados para elegir
  Y el botón "Agendar" sigue deshabilitado
```

### Reglas que la pantalla debe mostrar, no esconder

```gherkin
Escenario: no se agenda en el pasado
  Dado que hoy es 27/11 y son las 18:00
  Cuando intento agendar a las 10:00 del mismo día
  Entonces la operación se rechaza con el mensaje "no se puede agendar en el pasado"
  Y el horario por defecto sugerido es posterior al momento actual

Escenario: un profesional no puede tener dos turnos superpuestos
  Dado un turno de la Dra. Ruiz de 10:00 a 11:00
  Cuando agendo otro turno con ella a las 10:30
  Entonces la operación se rechaza con "el horario ya está ocupado para ese recurso o profesional"
  Y el turno existente no se modifica

Escenario: la hora vacía muestra el aviso de error
  Cuando borro la hora y salgo del campo
  Entonces el borde del campo se marca en rojo
  Y aparece el texto "Ingresá una hora válida para el turno."
  Y al volver a completar una hora válida el aviso desaparece
```

### Cambiar el estado de un turno

```gherkin
Escenario: marcar un turno como atendido
  Dado un turno agendado
  Cuando cambio su estado a "Atendido"
  Entonces la tabla muestra el estado nuevo
  Y el cambio queda registrado en la auditoría del negocio

Escenario: los estados imposibles se rechazan
  Cuando intento pasar un turno cancelado a "En sala"
  Entonces el sistema lo rechaza con un mensaje que explica el estado actual
```

## Casos límite que hay que probar

| Caso                               | Qué debería pasar                                                            |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| Paciente deshabilitado             | no se ofrece en la búsqueda y el alta falla explicando por qué               |
| Tratamiento sin precio vigente     | no aparece en la lista                                                       |
| Duración en 0 o negativa           | se rechaza antes de enviar                                                   |
| Doble clic en «Agendar»            | se crea **un** turno, no dos                                                 |
| Sucursal sin profesionales         | la pantalla avisa que no hay con quién agendar                               |
| Hora en el límite (23:55 + 60 min) | se rechaza o se ajusta, nunca se guarda un turno que cruza el día sin avisar |

## Cómo verificar

1. Levantar API y web (`pnpm --filter @aurea/api dev` y `pnpm --filter @aurea/web dev`).
2. Entrar con `demo@aurea.local` / `arbet-clinica-2026-ok` y el negocio de demostración.
3. Ir a `#/agenda`.
4. Recorrer los escenarios en orden.
5. Para el solapamiento: agendar dos turnos con el mismo profesional a la misma hora.
6. Evidencia: captura del aviso de éxito y de cada mensaje de error.

## Criterios de aceptación

- Cada escenario de este documento se cumple en la pantalla.
- Los errores de la API se muestran tal cual, sin traducir a «error inesperado».
- La prueba automática `pnpm e2e` cubre: ruta en la URL, validación del horario y alta de turno.

## Fuera de alcance

- Reprogramar arrastrando en el calendario.
- Vista semanal o por profesional.
- Reprogramación desde el portal del paciente (HU del portal).
