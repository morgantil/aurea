# HU-136 · Estado "disconforme" del cliente (CLI-06)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CLI       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`CLI-06` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:426-430`): "Tipos de cliente y reglas de
contacto. Estados con regla asociada: normal, baja comercial, disconforme, fallecido, en legales,
solicita no ser contactado." → Aceptación: "un cliente con 'no contactar' no recibe
comunicaciones automáticas ni entra en campañas; el bloqueo es verificable en el envío."

**Relevamiento en vivo de SIAP** (misma instancia, 2026-12-26, formulario "Modificar Datos" de un
cliente real — `CORIA, JESICA (15544)`): el desplegable "Estado del Cliente" tiene exactamente
cinco valores: **"Baja comercial", "Disconforme", "Falleció", "Legales", "Normal"**. SIAP trata
"disconforme" como un estado propio, distinto de "baja comercial" — no es lo mismo un cliente que
dejó de venir por decisión comercial que uno que se fue disconforme con el servicio. ("Solicita no
ser contactado" no aparece como un sexto valor del desplegable; en SIAP es un campo aparte
—"Recibe correos y WhatsApps"—, que en AUREA ya es `do_not_contact`.)

AUREA tenía 5 estados (`active, inactive, deceased, legal, do_not_contact`) y usaba `inactive`
tanto para "baja comercial" como para "disconforme", perdiendo la distinción que el propio SIAP
hace. Esta historia agrega un sexto estado, `dissatisfied`, para esa diferencia.

## Decisión de diseño

Se agrega `"dissatisfied"` a `PATIENT_STATUSES` sin tocar el comportamiento de `canBook` ni
`canContact`: el análisis funcional solo liga una regla de bloqueo de contacto a
"solicita no ser contactado" (`do_not_contact`), no a "disconforme". Un cliente disconforme:

- **no puede agendar turno nuevo** (como cualquier estado que no sea `active`/`inactive` —
  `canBook` ya solo habilita esos dos, sin necesidad de tocarlo),
- **sí puede recibir comunicaciones transaccionales y, con consentimiento, de marketing** — igual
  que un cliente `legal` o `deceased` hoy; no hay pedido explícito de bloquearlo y agregar ese
  bloqueo sería inventar un requisito (regla 2 de AGENTS.md).

No se migran datos existentes: no hay forma de distinguir, para los clientes ya marcados
`inactive` en AUREA, cuáles eran "baja comercial" y cuáles "disconforme" en SIAP — esa
reclasificación queda para cuando el negocio cargue el estado real de cada cliente, no es una
migración automática que se pueda inferir.

**Migración**: `packages/modules/crm/migrations/0055-disconforme.sql` agrega `'dissatisfied'` al
`CHECK` de `crm.patient.status`, sin editar la migración original (regla 11 de AGENTS.md).

**Permiso**: se reutiliza `crm.patient.write` (ya es el permiso para cambiar el estado del
cliente); no hay permiso nuevo.

## Supuestos

- "Disconforme" se traduce en el código como `dissatisfied` (consistente con el resto del dominio
  en inglés) y en la interfaz como "Disconforme".
- No hay regla de negocio adicional para `dissatisfied` más allá de ser un valor distinto de
  `inactive`: SIAP no muestra ninguna regla asociada visible más allá de la lista de estados.

## Gherkin

```gherkin
Escenario: un cliente puede marcarse como disconforme, distinto de baja comercial
  Dado un cliente activo
  Cuando se cambia su estado a "disconforme"
  Entonces el cliente queda en estado "dissatisfied", no "inactive"

Escenario: un cliente disconforme no puede agendar un turno nuevo
  Dado un cliente en estado "dissatisfied"
  Cuando se intenta agendar un turno
  Entonces se rechaza, igual que para "legal" o "deceased"

Escenario: un cliente disconforme sigue recibiendo mensajes transaccionales
  Dado un cliente en estado "dissatisfied"
  Cuando se evalúa si puede recibir un mensaje transaccional
  Entonces se permite, porque el bloqueo de contacto es solo para "do_not_contact"
```

## Qué se construyó

- **`packages/modules/crm/migrations/0055-disconforme.sql`**: agrega `'dissatisfied'` al `CHECK`
  de `crm.patient.status`.
- **`packages/modules/crm/src/domain/patient.ts`**: `PATIENT_STATUSES` incluye `"dissatisfied"`.
- **`packages/modules/engagement/src/domain/segment.ts`**: la lista local de estados válidos para
  segmentos se reemplazó por el `PATIENT_STATUSES` real de `@aurea/module-crm` (estaba duplicada
  y ya se había desincronizado una vez; ahora no puede volver a pasar).
- **`apps/web/src/api.ts`**: `textoEstadoPaciente` traduce `dissatisfied` → "Disconforme".

## Cómo verificar

```bash
pnpm --filter @aurea/module-crm test -- run
pnpm --filter @aurea/module-engagement test -- run
pnpm verify
```

## Criterios de aceptación

- [x] `dissatisfied` es un valor válido y distinto de `inactive` para `crm.patient.status`.
- [x] Un cliente `dissatisfied` no puede agendar turno nuevo (`canBook` sigue excluyéndolo).
- [x] Un cliente `dissatisfied` puede recibir mensajes transaccionales (`canContact` no lo
      bloquea; solo `do_not_contact` bloquea).
- [x] Los segmentos de retención (`RET-01`) aceptan `dissatisfied` como valor de filtro por
      estado.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- Reclasificar automáticamente clientes `inactive` existentes en `inactive`/`dissatisfied`: no
  hay dato de origen para inferirlo (ver "Decisión de diseño").
- Cualquier regla de bloqueo de contacto o de campañas para `dissatisfied`: SIAP no muestra ese
  vínculo para este estado, solo para "no contactar".
