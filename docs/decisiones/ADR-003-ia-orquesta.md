# ADR-003 · La IA orquesta, el sistema calcula

**Estado**: aceptado · Noviembre 2026
**Decisores**: Pablo Rizzo, ARBET

## Contexto

El diferencial del producto es un copiloto que responde preguntas de negocio en lenguaje natural
("ventas de los últimos 90 días por sucursal") y avisa sin que le pregunten.

El riesgo es concreto: una cifra equivocada sobre dinero destruye la confianza, y no hay forma de
recuperarla. Un dueño que vio un número mal no vuelve a usar la función.

## Alternativas evaluadas

| Alternativa                                                          | Por qué se descartó                                                            |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| El modelo genera SQL sobre la base                                   | alucina columnas, ignora el aislamiento y no hay forma de auditar el resultado |
| El modelo calcula sobre datos que se le pasan                        | costoso en contexto, no escala y sigue siendo un cálculo no reproducible       |
| Un reporte fijo por pregunta frecuente                               | no es conversacional; termina siendo un menú                                   |
| **El modelo elige herramientas de un catálogo y el sistema ejecuta** | la cifra la produce el mismo código que alimenta el reporte                    |

## Decisión

Existe un **catálogo de métricas**: cada una declara nombre, parámetros, permiso requerido y la
consulta que la resuelve. Las herramientas expuestas al modelo se generan desde ese catálogo.

El modelo elige **qué métrica** y **con qué filtros**. No escribe consultas ni calcula. La ejecución
ocurre con la identidad y el alcance del usuario, aplicando RLS.

Toda respuesta incluye la cifra, la consulta ejecutada y el enlace al reporte equivalente. Si no hay
métrica, se responde "no lo tengo".

Ninguna herramienta modifica datos sin confirmación explícita en la interfaz.

## Consecuencias

**Se gana**: la cifra del copiloto coincide siempre con la del reporte, porque es la misma. Los
permisos se aplican solos. Cada respuesta es auditable. El catálogo se reutiliza para reportes y
alertas proactivas.

**Se pierde**: no se puede preguntar cualquier cosa; solo lo que tenga métrica. Es una limitación
deliberada y se comunica como tal.

**Obligaciones**: toda métrica nueva se agrega al catálogo con su permiso y su prueba de
equivalencia contra el reporte; casos de inyección de prompt en CI; cupo por negocio.
