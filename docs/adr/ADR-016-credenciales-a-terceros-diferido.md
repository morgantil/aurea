# ADR-016 · Credenciales que AUREA emite a un tercero, con registro de uso real (INT-03): diferido

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`INT-03` pide credenciales de API que AUREA emite a un tercero, con un registro de uso
auditable. Lo que existe hoy (`IAM-13`, credenciales de servicio) tiene un `last_used_at` que se
pisa en cada uso — identifica que la credencial se usó, no cuándo ni cuántas veces ni desde
dónde. Faltaba decidir si construir el historial completo ahora, una versión liviana, o
diferirlo.

## Decisión

**Se difiere.** No se construye el historial de uso ahora. El criterio explícito del dueño del
producto: es algo que se puede decidir y construir más adelante sin afectar nada de lo que ya
existe — `last_used_at` sigue siendo la única señal de uso de una credencial de servicio.

Esto no bloquea `ADR-017` (API pública versionada, `INT-01`): mientras no se construya el
historial completo, la API pública reutiliza el mecanismo de credenciales de servicio que ya
existe (`IAM-13`), con la misma limitación de auditoría que tiene hoy. El día que se retome este
ADR, el historial de uso cubre tanto las credenciales de servicio existentes como las que emita
la API pública — es la misma pieza, no dos.

## Cuándo revisar esto

Cuando haga falta diagnosticar un uso indebido o sospechoso de una credencial, o cuando un
tercero pida evidencia de qué hizo con la suya (por ejemplo, para una auditoría de seguridad del
lado de ese tercero) — ahí `last_used_at` no alcanza y hay que retomar esto.

## Consecuencias

**Se gana**: no se invierte tiempo en un historial de uso que hoy nadie necesita.

**Se pierde / queda pendiente**: si una credencial de servicio (propia o de la futura API
pública) se usa de forma indebida, hoy no hay cómo reconstruir qué pasó — solo que se usó por
última vez en tal momento.
