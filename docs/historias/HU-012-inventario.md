# HU-012 — Inventario: stock, movimientos y consumo por tratamiento

**Módulo**: INV · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/inventario`

## Propósito

Saber qué insumos hay, cuánto valen y **qué consume cada tratamiento**, para que el stock no se
descubra roto el día que falta el producto con la paciente en la camilla.

## Actores

| Actor         | Qué puede hacer                                        |
| ------------- | ------------------------------------------------------ |
| Recepcionista | ver stock, registrar ingresos y egresos                |
| Dueño         | lo mismo, más ajustar por conteo y configurar consumos |

## Datos previos

- Tres insumos cargados: crema hidratante (500 ml), gasas (12 cajas), ácido glicólico (30 ml, bajo mínimo).
- Un tratamiento activo: «Limpieza facial».

## Escenarios

### Stock

```gherkin
Escenario: ver el stock de la sucursal
  Cuando abro el inventario
  Entonces veo por insumo: cantidad, mínimo y valor a costo
  Y el insumo por debajo del mínimo lleva la marca "bajo mínimo"

Escenario: un insumo bajo mínimo se distingue
  Dado ácido glicólico con 30 ml y mínimo 50
  Entonces la fila muestra "bajo mínimo"
  Y el aviso no depende solo del color
```

### Movimientos

```gherkin
Escenario: ingreso de mercadería
  Dado que indico cantidad 10 y toco "Ingresar"
  Entonces la cantidad del insumo sube en 10
  Y el movimiento queda con motivo "ingreso manual"

Escenario: egreso por rotura
  Cuando registro un egreso de 5 ml
  Entonces la cantidad baja en 5
  Y queda registrado con su motivo

Escenario: no se puede egresar más de lo que hay
  Cuando intento egresar 1000 ml de un insumo con 30
  Entonces el sistema lo rechaza con el disponible actual
```

### Ajuste por conteo

```gherkin
Escenario: el conteo registra la diferencia, no pisa la cantidad
  Dado un insumo con 500 ml según el sistema
  Cuando informo un conteo de 480 y el motivo "se rompió un frasco"
  Entonces el sistema registra un movimiento de ajuste de −20
  Y el historial muestra el conteo y el motivo

Escenario: sin motivo no se ajusta
  Cuando informo un conteo y no escribo motivo
  Entonces el botón "Ajustar al conteo" está deshabilitado
```

### Consumo por tratamiento

```gherkin
Escenario: configurar qué consume un tratamiento
  Cuando elijo el tratamiento "Limpieza facial", el insumo "Crema hidratante" y cantidad 5
  Y toco "Configurar consumo"
  Entonces la lista muestra "Crema hidratante · 5 ml por sesión"

Escenario: el consumo se lista con su unidad
  Dado un consumo configurado
  Entonces veo la cantidad con la unidad del insumo
  Y no un número sin contexto
```

## Casos límite que hay que probar

| Caso                                | Qué debería pasar                      |
| ----------------------------------- | -------------------------------------- |
| Cantidad negativa o cero            | se rechaza antes de enviar             |
| Insumo con stock 0                  | aparece en la lista y se puede reponer |
| Dos ajustes seguidos                | el historial conserva los dos          |
| Tratamiento sin consumo configurado | dice que no descuenta insumos todavía  |
| Insumo medido en cajas y en ml      | cada uno usa su unidad                 |
| Consumo de un insumo dado de baja   | se avisa y no rompe la lista           |

## Cómo verificar

1. Ir a `#/inventario`.
2. Comprobar la marca «bajo mínimo» en el ácido glicólico.
3. Registrar un ingreso y ver la cantidad nueva.
4. Ajustar por conteo con motivo y revisar el historial.
5. Configurar el consumo de «Limpieza facial» y verlo listado.
6. Evidencia: captura del stock con la marca y del consumo configurado.

## Criterios de aceptación

- La cantidad **nunca** se edita a mano: siempre se mueve y queda el movimiento.
- El ajuste registra la diferencia, no reemplaza el valor.
- `pnpm e2e` cubre la configuración de consumo.

## Fuera de alcance

- Transferencias entre sucursales.
- Costo del consumo asentado en la venta.
- Descuento automático al marcar un turno como atendido (depende del worker).
