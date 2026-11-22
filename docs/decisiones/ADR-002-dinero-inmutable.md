# ADR-002 · Dinero inmutable con partida doble

**Estado**: aceptado · Noviembre 2026
**Decisores**: Pablo Rizzo, ARBET

## Contexto

El producto maneja cobros, saldos, comisiones y cierres de caja. El sistema de referencia que
relevamos tiene dos generaciones de cobro conviviendo (`Pagar` y `Pagar legacy`), no versiona
precios y no permite reconstruir un saldo pasado. El resultado es que los números no se pueden
defender frente a un contador.

## Alternativas evaluadas

| Alternativa                                      | Por qué se descartó                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| Un campo `pagado` por venta                      | no permite pagos parciales, ni saldo a favor, ni devoluciones, ni auditoría      |
| Un registro de pagos sin asientos                | no garantiza que los totales cierren; los errores se descubren tarde             |
| Editar movimientos para corregir                 | destruye la trazabilidad y hace imposible auditar                                |
| **Libro mayor de partida doble, solo inserción** | cada hecho económico tiene dos lados que deben balancear, y el pasado no se toca |

## Decisión

Todo hecho económico genera un asiento de partida doble. Las líneas del libro son **de solo
inserción**: `REVOKE UPDATE, DELETE` al rol de aplicación y disparador `forbid_mutation`. Las
correcciones se hacen con un asiento de reversa que referencia al original.

Los importes se guardan en **enteros de la unidad menor** con moneda explícita. El reparto de un
total entre conceptos usa **método del mayor resto**, y la suma de las partes es exactamente el
total.

Los precios, tarifas y comisiones se **versionan con vigencia**: cambiar un precio hoy no altera
ninguna venta de ayer.

## Consecuencias

**Se gana**: saldos reproducibles a cualquier fecha, cierre de caja que se puede explicar, reportes
históricos estables y una auditoría que resiste una inspección.

**Se pierde**: no se puede "arreglar" un movimiento a mano. Toda corrección requiere un asiento
nuevo, que es más trabajo y es el punto.

**Obligaciones**: `finance:check-invariants` programado cada noche; propiedades con `fast-check`
sobre prorrateo y saldos; una prueba que verifique que `UPDATE` y `DELETE` fallan.
