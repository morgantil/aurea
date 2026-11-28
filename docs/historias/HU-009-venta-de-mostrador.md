# HU-009 — Venta de mostrador: presupuesto, líneas y cobro

**Módulo**: VTA · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/venta`

## Propósito

Cobrar lo que el paciente se hizo, en el mostrador, en un solo recorrido: elegir paciente, agregar
tratamientos, ver el total y cobrar con recibo. Si este flujo falla, el negocio no factura.

## Actores

| Actor         | Qué puede hacer                           |
| ------------- | ----------------------------------------- |
| Recepcionista | armar la venta, aplicar descuento, cobrar |
| Dueño         | lo mismo, más anular                      |

## Datos previos

- Paciente activo.
- Al menos un tratamiento activo con precio vigente en la sucursal.
- Caja abierta en la sucursal (ver HU de caja).

## Escenarios

### Armar la venta

```gherkin
Escenario: agregar un tratamiento a la venta
  Cuando busco al paciente y lo elijo
  Y toco un tratamiento
  Entonces aparece como línea con su precio
  Y el total a cobrar se actualiza

Escenario: sin paciente no se puede cobrar
  Cuando no elegí paciente
  Entonces el botón de cobrar está deshabilitado

Escenario: dos veces el mismo tratamiento
  Cuando agrego el mismo tratamiento dos veces
  Entonces la línea suma cantidad 2
  Y el total refleja las dos
```

### Descuento

```gherkin
Escenario: descuento en porcentaje
  Cuando aplico 10 % de descuento sobre un total de $ 450
  Entonces el total a cobrar es $ 405
  Y el descuento queda visible en el resumen

Escenario: el descuento no puede dejar el total en negativo
  Cuando aplico un descuento mayor al total
  Entonces el sistema lo rechaza con un mensaje claro
```

### Cobro

```gherkin
Escenario: cobro con recibo
  Dado una venta con total $ 450
  Cuando toco "Cobrar $ 450" y elijo el medio de pago
  Entonces veo "Venta cobrada. Recibo <número> por $ 450."
  Y la venta deja de figurar como impaga en la cuenta del paciente

Escenario: el importe del botón coincide con el total
  Dado un total de $ 1.280
  Entonces el botón dice exactamente "Cobrar $ 1.280"
```

## Casos límite que hay que probar

| Caso                            | Qué debería pasar                              |
| ------------------------------- | ---------------------------------------------- |
| Cobrar con caja cerrada         | se rechaza y se explica que hay que abrir caja |
| Doble clic en «Cobrar»          | se genera **un** recibo, no dos                |
| Importe con centavos            | se muestra y se guarda sin redondeos           |
| Venta con total 0               | el botón de cobrar está deshabilitado          |
| Recarga después de cobrar       | la venta no vuelve a aparecer como pendiente   |
| Monto grande (más de un millón) | se muestra completo, sin notación científica   |

## Cómo verificar

1. Ir a `#/venta`.
2. Elegir «Ana Gómez», agregar «Limpieza facial».
3. Verificar el total y el texto del botón.
4. Cobrar y comprobar el número de recibo.
5. Evidencia: captura del recibo emitido.

## Criterios de aceptación

- El total se calcula con enteros en centavos: nunca aparece un centavo perdido por redondeo.
- El recibo emitido es irreversible desde la pantalla.
- `pnpm e2e` cubre venta y cobro con recibo.

## Fuera de alcance

- Presupuesto enviado al paciente y aceptado online (HU-003).
- Factura fiscal (depende del adaptador de ARCA).
