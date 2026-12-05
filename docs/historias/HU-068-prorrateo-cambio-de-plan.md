# HU-068 · Prorrateo al cambiar de plan desde la consola

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | platform (HU-005.3) |
| **Prioridad** | Should              |
| **Estado**    | lista               |

## Propósito

`HU-005.3` (consola de superadmin, detalle de un centro) pide: "puede cambiarlo de plan, viendo
el prorrateo antes de confirmar". El superadmin ya podía asignar un plan (`HU-005`), pero sin
ninguna previsualización — y ni siquiera aplicaba el prorrateo de verdad en ningún lado, aunque
`billing` (el módulo de autogestión del negocio, `HU-016`) ya tenía todo el cálculo construido
desde antes (`proratedChange`, por días restantes, con prueba de propiedad).

## El hallazgo: dos sistemas que no se hablaban

`platform.tenant.plan_id` (lo que asigna el superadmin) y `billing.subscription` (lo que
autogestiona el propio negocio, con su período de facturación) eran dos cosas separadas que
nunca se sincronizaban. Asignar un plan desde la consola nunca tocaba la suscripción del negocio,
aunque exista una — así que "ver el prorrateo antes de confirmar" hubiera sido cosmético si
confirmar no aplicaba ese mismo prorrateo en ningún lado.

## Qué se construyó

- `GET /v1/platform/tenants/:id/plan/preview?planId=...`: devuelve, sin tocar nada,
  `{ hasSubscription, fromPlanCode?, toPlanCode, toPriceMinor, prorated? }`. Si el centro no
  tiene una suscripción propia (`billing.subscribe` es un paso aparte, ningún flujo la crea
  sola), lo dice en vez de inventar un prorrateo que no existe.
- `asignarPlan` ahora, si el centro **tiene** una suscripción activa, llama a
  `billing.changePlan` (mismo módulo, mismo cálculo, sin duplicar lógica) para que la asignación
  del superadmin y la suscripción del negocio queden sincronizadas de verdad — no solo la
  previsualización.
- `DetalleCentro.tsx`: el selector de plan dispara la previsualización al cambiar, y el mensaje
  de confirmación informa el mismo monto que se aplicó.
- **Bug encontrado y corregido en el camino**: el selector de "Asignar plan" eligió siempre el
  primer plan del catálogo como valor por defecto, sin filtrar por `active` — con un plan
  desactivado de primero (algo que pasa seguido, ver `pendientes.md`), la previsualización
  fallaba con 400 apenas se abría el detalle de un centro. Se corrigió filtrando por `active` en
  el valor por defecto y en las opciones del `<select>` (el mismo filtro que ya tenía el
  selector del formulario de alta, `FormaAlta`).

## Supuestos

- El prorrateo se calcula contra el período **actual** de la suscripción del negocio (`billing`),
  no contra uno propio del lado de plataforma: no existía ningún otro período contra el que
  prorratear, e inventar uno hubiera sido una decisión de negocio sin pedido.

## Cómo verificar

1. Centro sin suscripción propia: la previsualización dice `hasSubscription: false`; asignar un
   plan no toca nada de `billing`.
2. Centro con suscripción propia: elegir un plan más caro muestra "se cobra"; uno más barato,
   "se acredita" — con el monto y los días exactos. Confirmar aplica el mismo cambio en
   `billing.subscription` (verificado contra la base real, no solo con datos de prueba).

## Criterios de aceptación

- La previsualización nunca inventa un prorrateo si no hay suscripción.
- Confirmar aplica exactamente lo que la previsualización mostró.
- El selector de plan de la consola solo ofrece planes activos, en los dos formularios que lo
  usan.
