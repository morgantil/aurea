# HU-011 — Caja: apertura, movimientos y cierre con arqueo

**Módulo**: FIN · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/caja`

## Propósito

Cerrar el día sabiendo si la plata que hay en el cajón coincide con la que el sistema cree que
debería haber. **Es la pantalla donde un error se convierte en dinero que no cuadra**, así que el
faltante no se puede tapar: se justifica.

## Actores

| Actor         | Qué puede hacer                                  |
| ------------- | ------------------------------------------------ |
| Recepcionista | abrir la caja del turno, ver movimientos, cerrar |
| Dueño         | revisar cierres y diferencias                    |

## Datos previos

- Caja abierta en la sucursal con dos pagos registrados.
- Ventas del día cobradas en distintos medios.

## Escenarios

### Turno abierto

```gherkin
Escenario: la caja muestra el resumen del turno
  Cuando abro la pantalla de caja
  Entonces veo si el turno está abierto y desde qué hora
  Y veo el total cobrado por cada medio de pago
  Y veo cuántos movimientos hubo

Escenario: sin caja abierta
  Dado que no hay turno abierto
  Entonces la pantalla me ofrece abrir uno
  Y no muestra totales en cero como si hubiera datos
```

### Cierre con arqueo

```gherkin
Escenario: contar y no encontrar diferencias
  Dado un turno con $ 2.000 cobrados en efectivo
  Cuando informo que conté $ 2.000
  Entonces el cierre se registra sin diferencia
  Y el turno queda cerrado

Escenario: faltante justificado
  Dado un turno con $ 2.000 esperados
  Cuando informo que conté $ 1.900
  Entonces la pantalla dice "Faltan $ 100"
  Y me exige un motivo antes de cerrar
  Y el cierre queda registrado con ese motivo

Escenario: sobrante
  Cuando informo que conté $ 2.100
  Entonces la pantalla dice "Sobran $ 100"
  Y también pide motivo

Escenario: no se cierra sin arqueo
  Cuando intento cerrar sin informar el conteo
  Entonces el botón de cierre está deshabilitado
```

## Casos límite que hay que probar

| Caso                                 | Qué debería pasar                                  |
| ------------------------------------ | -------------------------------------------------- |
| Cierre con diferencia y motivo vacío | no se permite cerrar                               |
| Conteo con decimales                 | se acepta y la diferencia se calcula exacta        |
| Cobro después de informar el conteo  | el cierre avisa que hay movimientos nuevos         |
| Cerrar dos veces                     | el segundo intento se rechaza con el estado actual |
| Doble clic en «Cerrar caja»          | se registra **un** cierre                          |
| Turno que cruza la medianoche        | el cierre no mezcla días sin avisar                |

## Cómo verificar

1. Ir a `#/caja` con el negocio de demostración.
2. Ver el resumen del turno y los totales por medio.
3. Informar un conteo menor al esperado.
4. Comprobar el mensaje de faltante y que pida motivo.
5. Evidencia: captura del faltante con el motivo escrito.

## Criterios de aceptación

- La diferencia se calcula con enteros en centavos y se muestra con signo explícito.
- Un cierre con diferencia **no se puede** guardar sin motivo.
- El cierre es irreversible desde la pantalla.

## Fuera de alcance

- Arqueo por medio de pago (hoy es un conteo total).
- Retiros y depósitos parciales durante el turno.
- Cierre automático por horario.
