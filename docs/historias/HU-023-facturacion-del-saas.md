# HU-023 — Facturación del SaaS

**Módulo**: PLT/BILL · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `/admin` → Facturación

## Propósito

Emitir y controlar **lo que la plataforma le cobra a cada centro**. Hoy el resumen muestra una
facturación _estimada_ (precio de lista) y las facturas que existen son las del centro hacia sus
pacientes, no las del operador hacia el centro. Sin esta pantalla, cobrar la suscripción es una
planilla aparte.

## Actores

| Actor                       | Qué puede hacer                                                            |
| --------------------------- | -------------------------------------------------------------------------- |
| Superadmin                  | ver facturas emitidas, emitir la del período, marcarlas pagadas o anuladas |
| Administrativo del operador | ver y descargar                                                            |

## Datos previos

- Centros activos con plan asignado (el plan define el importe).
- Período mensual en curso.

## Escenarios

```gherkin
Escenario: listado de facturas del operador
  Cuando abro «Facturación» en la consola
  Entonces veo, por factura: centro, período, importe, estado y número
  Y puedo filtrar por período y por estado

Escenario: emitir la factura de un período
  Dado un centro activo con plan
  Cuando emito la factura del mes
  Entonces se crea con un número correlativo y estado "emitida"
  Y el importe es el precio del plan vigente
  Y no se puede emitir dos veces el mismo centro y período

Escenario: marcar como pagada
  Dado una factura emitida
  Cuando la marco pagada
  Entonces el estado cambia y queda la fecha de pago
  Y el resumen deja de contarla como pendiente

Escenario: anular una factura
  Cuando anulo una factura emitida
  Entonces queda en estado "anulada" con su motivo
  Y deja de sumar a lo pendiente

Escenario: centro suspendido
  Dado un centro suspendido con factura impaga
  Entonces la factura sigue visible como pendiente
  Y no se emite una nueva mientras esté suspendido
```

## Casos límite

| Caso                            | Qué debería pasar                                     |
| ------------------------------- | ----------------------------------------------------- |
| Centro sin plan                 | no se puede emitir; se explica que falta asignar plan |
| Dos emisiones del mismo período | la segunda se rechaza por duplicado                   |
| Cambio de plan a mitad de mes   | la factura del período usa el plan vigente al cierre  |
| Importe 0                       | se rechaza: no se emite una factura en cero           |
| Anular y volver a emitir        | se permite, con número nuevo                          |
| Descarga                        | el archivo se llama con número y período              |

## Cómo verificar

1. Abrir `/admin` → «Facturación».
2. Emitir la factura del mes para un centro con plan.
3. Marcarla pagada y comprobar que el resumen cambia.
4. Intentar emitirla de nuevo: debe rechazarse.
5. Evidencia: captura del listado con una emitida y una pagada.

## Criterios de aceptación

- El importe sale del plan, no se escribe a mano.
- El número es correlativo y único por negocio de la plataforma.
- Una factura emitida no se edita: se anula y se emite otra.
- La facturación **estimada** del resumen se reemplaza por la **emitida y pendiente de cobro**.

## Fuera de alcance

- Cobro automático con tarjeta (depende del adaptador de pagos).
- Nota de crédito.
- Factura fiscal con CAE (depende de ARCA).
- Recordatorio de pago por correo.
