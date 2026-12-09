# ADR-024 · El copiloto con ejecución de acciones reales sigue pausado (CPL-01 a CPL-07)

**Estado**: aceptado · Diciembre 2026 (reconfirma la decisión del 2026-12-05)
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

El 2026-12-05 el dueño del producto pidió explícitamente no invertir por ahora en la arquitectura
completa de `CPL-01` a `CPL-07` (que el copiloto pueda ejecutar acciones reales — agendar, cobrar,
etc. — no solo responder preguntas con datos reales). Al revisar todas las decisiones de producto
pendientes el 2026-12-08, se volvió a preguntar explícitamente si eso seguía vigente.

## Decisión

**Sigue pausado, sin cambios.** El copiloto se mantiene como asistente de consulta: responde
preguntas con datos reales del negocio (ya construido, con sus pruebas de resistencia a
inyección, `HU-110`), pero no ejecuta ninguna acción por su cuenta.

## Cuándo revisar esto

Cuando el dueño del producto decida retomarlo explícitamente — no hay ninguna señal automática
(de uso, de pedidos de clientes, etc.) que deba disparar esto por sí sola.

## Consecuencias

**Se gana**: se evita construir una arquitectura de ejecución de herramientas (tool-calling) con
los riesgos de seguridad y de costo que eso implica, sin un caso de uso que lo justifique todavía.

**Se pierde / queda pendiente**: `CPL-01` a `CPL-04` y `CPL-07` siguen sin construir, documentados
como decisión del negocio, no como deuda técnica.
