# HU-014 — Mensajes: plantillas, envío y supresiones

**Módulo**: COM · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/comunicacion`

## Propósito

Enviar el recordatorio de turno —lo que el cliente compra: que no se le caigan los turnos— y **no
enviar** lo que no corresponde, dejando constancia de por qué.

## Actores

| Actor         | Qué puede hacer                           |
| ------------- | ----------------------------------------- |
| Recepcionista | elegir plantilla, completar datos, enviar |
| Dueño         | crear plantillas, ver el historial        |

## Datos previos

- Plantillas: `recordatorio-turno` (transaccional) y `promo-invierno` (marketing).
- Paciente Ana Gómez **sin correo** cargado; Lucía Fernández con correo.
- Ana sin consentimiento de marketing.

## Escenarios

```gherkin
Escenario: enviar un recordatorio transaccional
  Dado un paciente con correo y una plantilla transaccional
  Cuando completo los datos de la plantilla y envío
  Entonces veo "Encolado. Despacho: 1 enviado(s), 0 fallido(s)"
  Y el historial del paciente muestra "Enviado"

Escenario: el marketing sin consentimiento se suprime
  Dado un paciente sin consentimiento de marketing
  Cuando envío una plantilla de marketing
  Entonces veo "No se envió: sin consentimiento para marketing por email"
  Y el historial muestra "Suprimido" con el motivo
  Y no se envió nada

Escenario: paciente sin correo
  Dado un paciente sin correo cargado
  Entonces la pantalla lo avisa antes de intentar
  Y el botón de envío está deshabilitado

Escenario: crear una plantilla
  Cuando escribo código, texto con marcadores y canal
  Entonces la plantilla queda disponible en la lista
  Y sus marcadores aparecen como campos a completar
```

## Casos límite

| Caso                                                 | Qué debería pasar                            |
| ---------------------------------------------------- | -------------------------------------------- |
| Marcador sin completar                               | el envío no se permite                       |
| Plantilla de marketing a paciente con consentimiento | se envía y queda el registro                 |
| Código de plantilla repetido                         | se rechaza explicando el conflicto           |
| Envío a paciente deshabilitado                       | se suprime con motivo                        |
| Dos envíos seguidos                                  | cada uno queda en el historial con su estado |

## Cómo verificar

1. Ir a `#/mensajes`.
2. Buscar a Lucía y enviar el recordatorio con los datos.
3. Buscar a Ana e intentar la promo: debe decir suprimido.
4. Evidencia: capturas del envío exitoso y de la supresión.

## Criterios de aceptación

- Un mensaje nunca se marca «enviado» si el adaptador no lo entregó.
- Toda supresión se explica en pantalla y queda registrada.
- Los marcadores de la plantilla se piden como campos, sin adivinar.

## Fuera de alcance

- Edición de plantillas existentes.
- Programación de envíos a futuro.
- Adaptadores reales de correo y WhatsApp.
