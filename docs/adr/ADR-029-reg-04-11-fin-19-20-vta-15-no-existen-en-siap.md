# ADR-029 — REG-04, REG-11, FIN-19, FIN-20 y VTA-15 no existen en SIAP

## Estado

Aceptada (2026-12-26).

## Contexto

El mandato del proyecto es clonar SIAP 1:1 antes de agregar nada que SIAP no tenga. Cinco
requisitos del análisis funcional estaban marcados 🔴 (no existe) en `docs/cobertura-requisitos.md`
sin haber sido verificados contra la instancia real de SIAP
(`https://mbesteticaysalud.siap.miami/`). Se hizo esa verificación en vivo, con sesión autenticada,
antes de decidir si correspondía construirlos.

### REG-04 · Lógica condicional

> Mostrar u ocultar campos según respuestas anteriores, evaluado en el servidor al guardar.

Se inspeccionó Administración → Operación → "Ficha medica" (constructor de plantillas,
`/admin/index.php?action=hc_campos`). La plantilla "Ficha medica general" tiene 27 campos, cada
uno con nombre, tipo (Texto largo, Texto corto, Lista, Checks, Sí/No, Fecha, Número) y opciones
separadas por coma. No existe ningún mecanismo de dependencia entre campos: no hay forma de
configurar que un campo se muestre u oculte según la respuesta de otro. Los 27 campos son
independientes entre sí.

### REG-11 · Alertas por respuesta

> Una respuesta puede disparar un aviso al profesional o una marca de contraindicación en la
> ficha.

En la misma pantalla de "Ficha medica" no hay ninguna opción de configurar un aviso o alerta
asociado a un valor de campo. Los campos son de captura pura; no disparan ninguna acción. Tampoco
se encontró un mecanismo equivalente en otra parte de Administración.

### FIN-19 · Conciliación de medios de pago

> Comparación entre lo registrado y lo informado por el proveedor o el banco, con detección de
> diferencias.

Se inspeccionaron Administración → Caja (Boxes, Conceptos de boxes, Conceptos de caja,
Configuración, Medios de pago, Monedas) y la pantalla operativa de Caja
(`/do.php?controller=cashier&screen=main`). Caja es un listado de movimientos por método de pago
con saldo acumulado por método; no existe ninguna pantalla de conciliación contra un archivo o
reporte de proveedor/banco, ni detección de diferencias.

### FIN-20 · Transferencias entre cajas

> Movimiento entre cajas o sucursales con doble registro y confirmación de recepción.

En "Nuevo movimiento de caja" (`/do.php?controller=cashier&screen=new`) los únicos campos son
Fecha, Concepto, Importe, Método y Detalle — un movimiento simple, no una transferencia entre dos
cajas. "Transferencia" aparece únicamente como un método de pago más (al igual que "Efectivo" o
"Tarjeta de Débito"), no como una operación de traspaso de saldo entre cajas o sucursales. Los 8
conceptos de caja configurados (Comisiones, Egreso diario final, Gastro extra, Horas extras,
Ingreso de efectivo, Proveedores, Recargo de Tarjeta de Crédito, Nuevo) tampoco incluyen un
concepto de transferencia entre cajas. No existe estado "pendiente de confirmación de recepción".

### VTA-15 · Ajuste posterior de venta

> Agregar o quitar líneas después de la venta, con permiso y registro del cambio.

Se inspeccionó un presupuesto convertido en venta (`#5874`, estado CONVERTIDO) en
`/do.php?controller=quote&screen=view`. La pantalla de un presupuesto convertido es de solo
lectura: muestra el contenido original, los tratamientos adquiridos y permite Ver, E-Mail,
Imprimir, Facturar, Mercado Pago o Duplicar — no hay forma de agregar o quitar líneas de una venta
ya concretada, ni un registro de ajuste posterior.

## Decisión

Ninguno de los cinco requisitos tiene equivalente real en SIAP. Por el mandato de no construir lo
que SIAP no tiene, se excluyen de la medición de paridad (pasan de 🔴 a ⚪ en
`docs/cobertura-requisitos.md`) y no se implementan mientras el proyecto esté en la etapa de clonado
1:1. Si en el futuro el producto decide ir más allá de SIAP, quedan disponibles como roadmap nuevo,
no como deuda de paridad.

## Consecuencias

- `docs/cobertura-requisitos.md` actualizado: `REG`, `FIN` y `VTA` pasan sus 🔴 correspondientes a
  ⚪, citando este ADR.
- Con esto se cierra el relevamiento completo de los "gaps reales" identificados tras HU-141: todos
  los puntos funcionales pendientes fueron verificados contra SIAP en vivo y, o bien no existen (y
  quedan diferidos por ADR-025 a ADR-029), o siguen abiertos como trabajo genuino (`PLN-07`) o son
  puramente técnicos (`RT-10`, `PLT-02/03`, `COB-10`), sin relevamiento funcional pendiente.
