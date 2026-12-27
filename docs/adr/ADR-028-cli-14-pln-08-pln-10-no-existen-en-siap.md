# ADR-028 · `CLI-14`, `PLN-08` y `PLN-10`: fuera de alcance porque SIAP no los tiene

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

Antes de escribir sus historias se revisó el SIAP real siguiendo la metodología vigente del
proyecto (relevar la pantalla real antes de clonarla).

- **`CLI-14` · Grupos familiares** (vínculo entre clientes con compartición de contacto y
  facturación): se revisó "Administración → Clientes → Grupos de pacientes" (es una etiqueta
  plana para formularios y reportes, sin vínculo entre dos fichas concretas) y la pestaña "Datos"
  de la ficha de un cliente (tiene "Cliente referente", que es atribución de marketing, no un
  vínculo de facturación/contacto compartido). Ningún lugar de SIAP conecta dos clientes con
  comparición de contacto o facturación.
- **`PLN-08` · Transferencia** y **`PLN-10` · Congelamiento** (de unidades de un plan de
  sesiones): se revisó el combo "Cambiar estado" de un tratamiento con sesiones
  (`/do.php?controller=treatment&screen=view`). Los únicos estados disponibles son: Alta Médica,
  Cambio de práctica, En tratamiento, Finalizado, Pendiente de Ejecución, Suspendido desde
  Atención al Cliente, Suspendido por Legales, Suspendido por vencimiento, Vencido, Vendido
  On-Line. Ninguno corresponde a transferir unidades entre sucursales/clientes ni a congelar
  (pausar) un plan extendiendo su vigencia.

(`PLN-07` · Vencimiento no entra en este ADR: a diferencia de los otros dos, sí existe un
antecedente parcial — los estados "Vencido" y "Suspendido por vencimiento" — aunque se cambian a
mano, sin fecha/plazo automático ni aviso previo. Se evalúa aparte, no se difiere acá.)

## Decisión

**`CLI-14`, `PLN-08` y `PLN-10` quedan fuera de la medición de paridad con SIAP**, mismo
tratamiento que `ORG-08/10`, `REP-12` y `COM-05` (`ADR-025`, `ADR-027`): no se construyen porque
SIAP no tiene esas pantallas en ningún lado. Pasan de `🔴` a `⚪` en
`docs/cobertura-requisitos.md`.

## Cuándo revisar esto

Cuando el proyecto deje la etapa de clon 1:1 y empiece a agregar funcionalidad nueva que SIAP no
tiene. Ahí se evalúa cada uno como mejora de producto propia, con su propia historia.

## Consecuencias

**Se gana**: no se invierte en tres pantallas que el sistema de referencia no tiene en ningún
lado.

**Se pierde / queda pendiente**: no hay forma de vincular clientes de una misma familia, ni de
transferir o congelar unidades de un plan de sesiones, hasta que se decida construirlo como
mejora nueva.
