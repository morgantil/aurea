# Catálogo de eventos

Cada evento es un hecho ocurrido, en pasado. Se escribe en `events.outbox_event` **dentro de la
misma transacción** que el cambio que lo origina, y se publica con `NOTIFY`.

Reglas que valen para todos:

- El evento lleva siempre `tenantId`; no existe un evento sin negocio.
- El payload es chico (límite de 8 KB en `NOTIFY`): identificadores y datos mínimos, no objetos
  completos.
- Un consumidor es idempotente: registra `(consumer, event_id)` en `events.inbox_event` y si ya
  está, no vuelve a procesar.
- El evento no es la verdad: la verdad es la tabla. Si un consumidor perdió el evento, se
  reconcilia leyendo el estado.

---

## `platform.tenant.provisioned`

**Cuándo**: se creó un negocio y se reservó su subdominio.
**Productor**: `provisionTenant` (módulo `platform`).
**Consumidores previstos**: `org` (entidad legal y sucursal, paso 0.6), `iam` (administrador,
paso 0.7), pack de estética (semillas, paso 0.12).

```json
{
  "tenantId": "uuid",
  "name": "Clínica Demo",
  "subdomain": "demo",
  "host": "demo.aurea.app"
}
```

**Efecto esperado**: el negocio queda operable. Si un consumidor falla, el negocio existe pero
incompleto: se reintenta hasta completarlo, nunca se borra.

---

## `platform.tenant.status.changed`

**Cuándo**: cambia el estado del negocio (`active`, `read_only`, `suspended`, `closed`).
**Productor**: `changeTenantStatus`.

```json
{
  "tenantId": "uuid",
  "from": "active",
  "to": "suspended"
}
```

**Efecto esperado**: se invalida la caché de resolución de host, de modo que la próxima solicitud
ya ve el estado nuevo. Un negocio suspendido deja de atender de inmediato.

---

## `platform.module.toggled`

**Cuándo**: se activa o desactiva un módulo para un negocio.
**Productor**: `toggleModule`.

```json
{
  "tenantId": "uuid",
  "moduleKey": "scheduling",
  "enabled": true,
  "branchId": "00000000-0000-0000-0000-000000000000"
}
```

`branchId` en cero significa **todo el negocio**; con valor, el módulo aplica solo a esa sucursal.

**Efecto esperado**: la navegación y los permisos se recalculan. Desactivar un módulo con
dependientes activos es un error de dominio (`PRECONDITION_FAILED`), no un evento.

---

## Pendiente

Este catálogo se amplía en cada paso que agregue eventos. La regla es que **ningún evento se
publica sin estar acá**: un evento no documentado es un contrato roto que alguien va a consumir sin
saber qué recibe.
