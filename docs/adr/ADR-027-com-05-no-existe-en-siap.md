# ADR-027 · `COM-05` (ventanas de envío): fuera de alcance porque SIAP no la tiene

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`COM-05` pide "horario permitido y zona horaria para cada canal, configurable por negocio", con
reprogramación (no descarte) para lo que cae fuera de ventana. Antes de escribir su historia se
revisó el SIAP real siguiendo la metodología vigente del proyecto.

Resultado de la inspección en vivo:

- **Administración → WhatsApp → Configuración**: un único campo "Hora de recordatorio automático
  de turnos" (una hora puntual, sin rango, sin zona horaria, aplicado solo a ese mensaje).
- **Administración → Operación → Eventos automáticos** (23 eventos, email): cada uno dispara
  inmediato (al suceder el hecho) o en un horario fijo no configurable (ej. "Confirmación de
  turno" se ejecuta "automáticamente todas las noches"). Ninguno tiene ventana configurable,
  zona horaria ni lógica de reprogramación — lo que cae fuera de ese horario fijo simplemente no
  se contempla, no se reprograma.
- Ningún canal (WhatsApp, email) tiene un concepto de "horario permitido" configurable por
  negocio.

AUREA, independientemente, ya tiene en `packages/modules/comms/src/domain/message.ts`
(`inQuietHours`/`adjustForQuietHours`) un horario de silencio para marketing (21–9 UTC) que
reprograma en vez de descartar — en ese punto concreto ya hace más que SIAP. Pero está
hardcodeado, no es por canal, y no es configurable por negocio: no cumple la letra de `COM-05`
tal como está escrito, y corregir el hardcodeo sin agregar la ventana configurable por canal que
SIAP tampoco tiene sería una mejora de código, no el cierre del requisito.

## Decisión

**`COM-05` queda fuera de la medición de paridad con SIAP**, mismo tratamiento que `ORG-08/10` y
`REP-12` (`ADR-025`): no se construye la ventana configurable por canal porque SIAP no tiene esa
pantalla en ningún lado. Pasa de `🔴` a `⚪` en `docs/cobertura-requisitos.md`.

El hardcodeo de `inQuietHours` (21–9 UTC) sigue como deuda técnica separada, ya anotada en
`docs/pendientes.md` si corresponde — no es parte de esta decisión, que es sobre si construir la
pantalla de configuración por canal que pide el requisito.

## Cuándo revisar esto

Cuando el proyecto deje la etapa de clon 1:1 y empiece a agregar funcionalidad nueva que SIAP no
tiene. Ahí se evalúa si vale la pena construir una ventana de envío configurable por canal y por
negocio como mejora propia, con su propia historia.

## Consecuencias

**Se gana**: no se invierte en una pantalla de configuración que el sistema de referencia no
tiene en ningún canal.

**Se pierde / queda pendiente**: el horario de silencio de marketing sigue hardcodeado en 21–9
UTC hasta que se decida corregirlo como deuda técnica aparte.
