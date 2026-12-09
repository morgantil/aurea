# ADR-017 · API pública versionada (INT-01): construcción diferida por falta de consumidor real

**Estado**: aceptado, revisado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`INT-01` pide una API pública versionada para que un tercero integre con AUREA. Hoy no existe:
las rutas actuales (`/v1/...`) son internas, pensadas para la propia interfaz, sin ninguna
garantía de estabilidad hacia afuera. Faltaba decidir si construirla ahora o diferirla.

## Primera decisión (2026-12-08): construir, empezando ahora

Se aprobó construirla ya, bajo su propio prefijo (separado de las rutas internas, para poder
versionar sin arrastrar lo que usa la interfaz propia) y autenticada con las credenciales de
servicio que ya existen (`iam.service_credential`, `IAM-13`) — sin inventar un mecanismo nuevo.
Se dejó explícito que el alcance de la primera versión (qué recursos expone) no se definía en
este ADR: dependía de qué integración concreta la necesitara primero.

## Revisión, el mismo día: se difiere

Al ir a implementarla, no hay ningún consumidor concreto todavía — ni turnos, ni clientes, ni
ningún otro caso real identificado. Construir igual significaría inventar el alcance (qué
recursos expone, con qué forma, con qué permisos) sin que nadie lo haya pedido, violando la
regla de `AGENTS.md` de no inventar requisitos. Se revierte la primera decisión: **se difiere**,
mismo criterio que ya se aplicó a `ADR-016` (credenciales con historial) e `INT-07` (calendario).

El trabajo de diseño que sí quedó resuelto (prefijo propio, autenticación por credencial de
servicio) sigue vigente para el día que se retome — no hay que volver a decidirlo, solo falta el
caso real que le dé forma al primer recorte.

## Cuándo revisar esto

Cuando aparezca un consumidor real y concreto (un tercero que necesite integrar algo puntual),
se retoma con el alcance que ese caso defina — no antes, y no "toda la API" de una sola vez.

## Consecuencias

**Se gana**: no se construye superficie de API pública, con el costo de mantenimiento y
seguridad que eso implica, para que nadie la use todavía.

**Se pierde / queda pendiente**: `INT-01` sigue sin resolver — documentado como diferido por
decisión, no como deuda silenciosa.
