# HU-010 — Cobros y cuenta corriente

**Módulo**: FIN · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/cobros`

## Propósito

Saber **quién debe, cuánto y desde cuándo**, y registrar el pago cuando llega. Es la pantalla que
responde la pregunta que todo dueño hace los lunes.

## Actores

| Actor         | Qué puede hacer                  |
| ------------- | -------------------------------- |
| Recepcionista | ver la deuda, registrar un cobro |
| Dueño         | lo mismo, más exportar           |

## Datos previos

- Ventas impagas en el negocio de demostración (dos, por $ 1.280).
- Paciente con saldo a favor (Ana, por una venta anterior).

## Escenarios

### Antigüedad de la deuda

```gherkin
Escenario: la deuda se agrupa por antigüedad
  Cuando abro la pantalla de cobros
  Entonces veo tramos: al día, 1 a 30 días, 31 a 60 y más de 60
  Y cada tramo muestra su total y cuántos pacientes lo componen

Escenario: no hay deuda
  Dado un negocio sin ventas impagas
  Entonces veo "Nadie debe nada."
  Y no veo tramos vacíos
```

### Registrar un pago

```gherkin
Escenario: pago parcial
  Dado un paciente que debe $ 1.280
  Cuando registro un pago de $ 500
  Entonces su deuda baja a $ 780
  Y el pago queda en su cuenta corriente con fecha y medio

Escenario: pago total
  Cuando registro el saldo completo
  Entonces el paciente deja de aparecer en la lista de deudores
  Y su cuenta queda en cero

Escenario: no se registra un pago mayor a la deuda
  Cuando intento cobrar más de lo que debe
  Entonces el sistema lo rechaza
  Y sugiere registrarlo como anticipo (saldo a favor)
```

### Cuenta corriente

```gherkin
Escenario: ver el movimiento de un paciente
  Cuando abro la cuenta de un paciente
  Entonces veo sus ventas y sus pagos en orden
  Y el saldo final coincide con lo que muestra su ficha

Escenario: saldo a favor se explica como tal
  Dado un paciente que pagó de más
  Entonces la ficha dice "Saldo a favor" con el importe en positivo
  Y no muestra un saldo negativo sin explicación
```

## Casos límite que hay que probar

| Caso                                        | Qué debería pasar                                     |
| ------------------------------------------- | ----------------------------------------------------- |
| Pago con dos medios                         | se registra cada parte con su medio                   |
| Pago con fecha anterior a la venta          | se acepta o se advierte, nunca se corrompe el saldo   |
| Paciente con deuda y saldo a favor a la vez | se muestra el neto y el detalle                       |
| Anular una venta impaga                     | desaparece de la deuda                                |
| Ordenar por monto o antigüedad              | el orden cambia y el total no                         |
| Monto con centavos                          | el saldo cierra exacto, sin diferencias de un centavo |

## Cómo verificar

1. Ir a `#/cobros` con el negocio de demostración.
2. Comprobar los tramos y el total de $ 1.280.
3. Registrar un pago parcial y verificar la deuda nueva.
4. Abrir la cuenta de Ana y comprobar «Saldo a favor».
5. Evidencia: captura de los tramos y del pago registrado.

## Criterios de aceptación

- La suma de los tramos coincide con la deuda total.
- Ningún saldo se muestra negativo sin explicar que es a favor del paciente.
- Todo pago queda con fecha, medio y quién lo registró.

## Fuera de alcance

- Cobro automático con tarjeta.
- Recordatorio de pago por mensajería (depende del adaptador real).
- Notas de crédito y débito.
