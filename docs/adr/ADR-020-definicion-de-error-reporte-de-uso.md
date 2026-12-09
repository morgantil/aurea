# ADR-020 · Qué cuenta como "error" en el reporte de uso por negocio (PLT-09)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`PLT-09` (reporte de uso por negocio) debería mostrar "errores", pero no existe ningún registro
de errores por negocio en todo el proyecto — ni una tabla, ni un log estructurado por tenant.
Antes de construir el mecanismo había que decidir qué cuenta como error: ¿cualquier 5xx?,
¿solo excepciones no capturadas?, ¿los rechazos de reglas de negocio (`DomainError`) también?

El criterio que dio el dueño del producto no fue una de esas tres categorías puntuales, sino el
objetivo de fondo: **algo simple, que permita diagnosticar y encontrar todo rápido, sin perder
horas entendiendo qué pasó y por qué**.

## Decisión

**Se cuentan y se registran con detalle los errores inesperados (5xx / excepciones no
capturadas)** — no los rechazos de negocio esperables (`DomainError` que resulta en un 4xx, como
"dato inválido" o "no autorizado"), que son parte del flujo normal del sistema, no una falla.

Lo importante para cumplir "diagnosticar rápido" no es solo contar un número, es **qué se guarda
de cada uno**: cada error 5xx se registra con el tenant, la ruta, el método, el código y mensaje
del error, un identificador de la request y el momento exacto — suficiente para que, cuando el
reporte de uso muestre "14 errores" de un negocio en la semana, se pueda entrar y ver
inmediatamente qué pasó en cada uno, sin tener que ir a buscar en logs crudos del servidor.

- El reporte de uso (`platform.usageReport`) suma estos registros por tenant y período, igual
  que ya hace con usuarios activos, mensajes y consultas al copiloto.
- No se mezcla con `audit.log` (eso es acción de usuarios, esto es fallas del sistema) ni con
  `DomainError` de negocio — son conceptos distintos, con dueños distintos.

## Cuándo revisar esto

Si en la práctica "0 errores" en el reporte no coincide con la experiencia real del negocio
(porque el problema que tuvieron fue un `DomainError` repetido, no un 5xx), se reconsidera incluir
una categoría separada de "fricciones" junto a "errores" — son cosas distintas y no deberían
mezclarse en el mismo número.

## Consecuencias

**Se gana**: cuando un negocio reporta "algo falló", soporte puede buscar por tenant y período y
ver el detalle completo de inmediato, sin reconstruir nada a mano.

**Se pierde / queda pendiente**: un `DomainError` repetido (por ejemplo, un negocio chocando
siempre contra la misma validación) no aparece en este contador — si eso resulta ser una señal
útil, es la revisión de arriba.
