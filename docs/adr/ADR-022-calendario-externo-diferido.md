# ADR-022 · Sincronización con calendario externo (INT-07): diferida

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`INT-07` pide sincronizar los turnos con un calendario externo. No existe ningún código de esto
hoy. Faltaba decidir con qué proveedor (Google Calendar, Outlook/Microsoft 365, o ambos) y si
arrancar ahora.

## Decisión

**Se difiere, no se construye por ahora.** Ningún proveedor elegido todavía.

## Cuándo revisar esto

Cuando haya un pedido concreto de un negocio real que lo necesite — ahí se decide el proveedor
según cuál use ese negocio, en vez de adivinar cuál conviene sin un caso de uso real delante.

## Consecuencias

**Se gana**: no se invierte en una integración (OAuth contra Google/Microsoft, manejo de
tokens de terceros, sincronización bidireccional) que hoy nadie pidió.

**Se pierde / queda pendiente**: `INT-07` sigue en 🔴, documentado como diferido por decisión, no
como deuda silenciosa.
