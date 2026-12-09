# ADR-017 · Construir la API pública versionada (INT-01)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`INT-01` pide una API pública versionada para que un tercero integre con AUREA. Hoy no existe:
las rutas actuales (`/v1/...`) son internas, pensadas para la propia interfaz, sin ninguna
garantía de estabilidad hacia afuera. Faltaba decidir si construirla ahora o diferirla.

## Decisión

**Se construye, empezando ahora.**

- Vive bajo su propio prefijo, separado de las rutas internas (por ejemplo `/public/v1/...`), para
  poder versionar sin arrastrar ni romper nada de lo que usa la interfaz propia.
- Se autentica con el mecanismo de credenciales de servicio que ya existe (`iam.service_credential`,
  `IAM-13`) — no se inventa un mecanismo nuevo. Por `ADR-016`, el registro de uso de esas
  credenciales sigue siendo el `last_used_at` actual (sin historial completo) hasta que ese ADR
  se retome.
- El alcance de la primera versión (qué recursos expone: ¿turnos?, ¿clientes?, ¿solo lectura?) no
  se define en este ADR — es trabajo de la historia que lo implemente, guiado por qué integración
  concreta lo necesite primero. No se construye "toda la API" de una sola vez sin un consumidor
  real en mente.

## Cuándo revisar esto

Si en el camino aparece la necesidad de credenciales con historial de uso completo antes de lo
esperado (por ejemplo, un tercero pide auditoría de su propio uso), se retoma `ADR-016` en
paralelo, no se bloquea esta API por eso.

## Consecuencias

**Se gana**: terceros pueden integrar con AUREA sin depender de rutas internas que pueden cambiar
sin aviso.

**Se pierde / queda pendiente**: documentación pública de la API (algo que esta historia también
tiene que dejar, no solo el código) y, mientras no se retome `ADR-016`, un tercero con uso
indebido de su credencial no deja más rastro que `last_used_at`.
