# HU-021 — Portal del paciente

**Módulo**: PRT · **Prioridad**: Must · **Pantalla pública**: `/?portal=<token>`

## Propósito

Que el paciente vea sus turnos y reserve uno sin llamar ni descargar nada: el enlace que le manda la
clínica **es** su acceso, sin contraseña.

## Escenarios

```gherkin
Escenario: abrir el portal con el enlace
  Cuando abro el enlace que me mandó el consultorio
  Entonces veo mi nombre
  Y mis próximos turnos
  Y mi saldo

Escenario: saldo a favor
  Dado que pagué de más
  Entonces la etiqueta dice "Saldo a favor"
  Y el importe se muestra en positivo

Escenario: reservar un turno
  Cuando elijo tratamiento, profesional, fecha y hora
  Y confirmo
  Entonces veo "Turno reservado. Te esperamos."
  Y el turno aparece en mis próximos turnos

Escenario: cancelar un turno
  Cuando toco "Cancelar" en un turno con más de 24 horas
  Entonces el turno queda cancelado
  Y veo la confirmación

Escenario: cancelar fuera de plazo
  Dado un turno que empieza en menos de 24 horas
  Entonces el portal no permite cancelarlo
  Y sugiere llamar al consultorio

Escenario: enlace vencido o inválido
  Cuando abro un enlace vencido
  Entonces veo un mensaje claro y no una pantalla vacía
```

## Casos límite

| Caso                        | Qué debería pasar                  |
| --------------------------- | ---------------------------------- |
| Enlace de otro paciente     | no muestra datos ajenos            |
| Reserva en el pasado        | se rechaza con mensaje claro       |
| Límite de turnos activos    | dice que alcanzó el máximo         |
| Paciente deshabilitado      | el enlace no funciona y se explica |
| Recarga después de reservar | el turno sigue listado             |

## Cómo verificar

1. Desde `#/pacientes`, generar el enlace de un paciente.
2. Abrirlo en una pestaña privada.
3. Reservar para mañana y comprobar el aviso.
4. Evidencia: capturas del portal y de la reserva confirmada.

## Criterios de aceptación

- Sin contraseña: el enlace es la credencial y vence.
- El paciente nunca ve datos de otro paciente.
- `pnpm e2e` abre el enlace en otra pestaña y verifica la reserva o el límite.
