# HU-004 · Cierre de caja con arqueo

## Identificación

| Campo      | Valor                                   |
| ---------- | --------------------------------------- |
| ID         | `HU-004`                                |
| Título     | Cierre de caja con arqueo y diferencias |
| Estado     | `borrador`                              |
| Prioridad  | Must                                    |
| Dueño      | —                                       |
| Rama       | `hu/004-cierre-caja`                    |
| Estimación | 3 días                                  |

## La historia

**Como** responsable de caja
**quiero** cerrar el turno de caja contando el efectivo y comparando contra el sistema
**para** saber si falta o sobra plata, y que quede registrado quién cerró y con qué diferencia.

## Por qué ahora

Es el momento de la verdad del sistema: si el cierre no coincide con la realidad, el dueño deja de
confiar en todo lo demás. Y es la pantalla que se usa todos los días, a la misma hora, con gente
esperando.

## Requisitos que satisface

- `FIN-08` a `FIN-12` — Caja, apertura, cierre, arqueo _(pendientes de numeración)_
- `RT-04` — Inmutabilidad de lo económico
- `RT-08` — Auditoría

## Permisos involucrados

| Acción          | Permiso                  | Alcance  |
| --------------- | ------------------------ | -------- |
| Abrir caja      | `finance.cash.open`      | sucursal |
| Registrar cobro | `finance.payment.create` | sucursal |
| Cerrar caja     | `finance.cash.close`     | sucursal |
| Reabrir caja    | `finance.cash.reopen`    | negocio  |

## Criterios de aceptación

**CA-01 · Resumen por medio de pago**

- **Dado** un turno de caja con cobros registrados
- **Cuando** se abre la pantalla de cierre
- **Entonces** se muestra el total por cada medio de pago y el total general

**CA-02 · Arqueo y diferencia**

- **Dado** la pantalla de cierre
- **Cuando** se ingresa el efectivo contado
- **Entonces** el sistema calcula la diferencia contra lo esperado, la muestra con signo y **no
  permite cerrar sin confirmarla explícitamente**

**CA-03 · Cierre inmutable**

- **Dado** un cierre confirmado
- **Cuando** se intenta modificarlo
- **Entonces** la operación se rechaza; cualquier corrección se hace con un movimiento de ajuste
  posterior, auditado

**CA-04 · Caja cerrada no acepta cobros**

- **Dado** un turno de caja cerrado
- **Cuando** se intenta registrar un cobro con fecha de ese turno
- **Entonces** se rechaza e indica que la caja está cerrada, ofreciendo reabrir si hay permiso

**CA-05 · Reapertura controlada**

- **Dado** un usuario con permiso de reapertura
- **Cuando** reabre una caja cerrada indicando motivo
- **Entonces** la caja vuelve a estado abierto, el cierre anterior se conserva y ambos hechos quedan
  auditados

**CA-06 · Trazabilidad**

- **Dado** un cierre realizado
- **Cuando** se consulta la auditoría
- **Entonces** figuran el usuario, la fecha y hora, el total esperado, el contado y la diferencia

## Casos borde

- [ ] Caja abierta ayer y cerrada hoy — se informa el desfasaje
- [ ] Dos cajas abiertas en la misma sucursal — se rechaza la segunda
- [ ] Diferencia negativa (falta plata) — se permite cerrar con confirmación y motivo
- [ ] Cobro anulado después del cierre — genera ajuste, no modifica el cierre
- [ ] Cierre con cobros en moneda extranjera — se informa por separado con la cotización usada
- [ ] Usuario que cierra no es el que abrió — se registra a ambos

## Datos de prueba

Turno de caja con seis cobros en tres medios de pago, uno de ellos anulado, y un efectivo contado
que deja una diferencia conocida de $1.500 para verificar el cálculo.

## Fuera de alcance

- Arqueo por sucursal consolidado
- Cierre de período contable
- Conciliación con pasarela de pagos (fase 3)
- Reportes de caja (historia aparte)

## QA manual

1. Abrir caja en una sucursal → estado abierto con usuario y hora.
2. Registrar tres cobros con medios distintos → el resumen los agrupa bien.
3. Abrir el cierre → muestra totales por medio y general.
4. Ingresar un efectivo distinto al esperado → muestra la diferencia.
5. Intentar cerrar sin confirmar la diferencia → no permite.
6. Confirmar con motivo → caja cerrada e inmutable.
7. Intentar un cobro nuevo en esa caja → rechazo con opción de reabrir.
8. Reabrir con permiso y motivo → caja abierta, cierre anterior conservado en auditoría.

## Notas y decisiones

- El cierre **no se edita nunca**. La diferencia se registra y se corrige con ajuste. Es la misma
  regla que el libro mayor: si se puede editar, no es confiable.
- La diferencia requiere motivo escrito cuando es negativa: es la señal de un faltante y alguien
  tiene que explicarlo.

## Definición de terminado

- [ ] CA-01 a CA-06 automatizados
- [ ] Prueba de que el cierre no se puede modificar
- [ ] Eventos `CashSessionClosed` y `CashSessionReopened` documentados
- [ ] `estado.md` y `pendientes.md` actualizados
- [ ] QA manual registrado
