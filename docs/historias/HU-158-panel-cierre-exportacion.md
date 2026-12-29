# HU-158 · Cierre de cuenta y exportación desde el panel (PLT-11, Should)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`POST .../request-closure`, `POST .../cancel-closure` y `GET .../export` (PLT-11, HU-037) ya
existían y estaban probados contra la API desde `HU-037` — nunca tuvieron pantalla. Encontrado
durante auditoría del panel de administración, no es parte de los 257 requisitos de paridad SIAP
de `docs/cobertura-requisitos.md`.

## Decisión de diseño

**Confirmación escrita, no un `window.confirm()`.** El panel nunca usó cuadros de diálogo nativos
del navegador para confirmar una acción sensible — `cambiar("suspended")` ya resuelve esto
pidiendo un motivo obligatorio que habilita el botón recién cuando tiene contenido. Pedir el
cierre es más sensible que suspender (aunque también reversible dentro del plazo de gracia): se
exige escribir el **nombre exacto del centro** para habilitar "Solicitar cierre de cuenta", mismo
patrón de "escribí para confirmar" que usan otras consolas para operaciones de esta clase.
Cancelar el cierre no pide confirmación — es la acción que deshace algo, igual criterio que
"Reactivar centro" no pide motivo aunque "Suspender" sí.

**Exportar pide un chequeo, no un texto.** No hay un "nombre" natural para confirmar una
descarga; se usa un checkbox ("Entiendo que esto descarga todos los datos del negocio") que
habilita el botón. Es sensible por el volumen de datos que trae (toda tabla de negocio del
tenant), no destructivo — un chequeo alcanza, un texto a mano sería fricción sin ganar seguridad
real.

**El detalle del negocio ahora informa `closes_at`.** `GET /v1/platform/tenants/:id` devolvía
`tenant` sin esa columna (existía en `platform.tenant` desde `HU-037`, sin usar en esta ruta). Se
agregó al `SELECT` porque sin ella el panel no puede mostrar "se cierra el [fecha]" después de
recargar la pantalla — sin este dato, solo se podía ver la fecha una vez, en la respuesta
inmediata de `request-closure`, y se perdía al volver a entrar al detalle.

**La exportación se descarga como archivo**, no se muestra en pantalla: se arma un `Blob` del
JSON completo en el navegador y se dispara una descarga con un `<a download>` sintético — el
cuerpo de la respuesta (todas las tablas de negocio del tenant) no es para leer en la pantalla,
es para guardar.

## Supuestos

- "Días de gracia" en el panel tiene 30 como valor por defecto, igual que `DEFAULT_GRACE_DAYS` en
  `closure.ts` — el operador puede cambiarlo antes de confirmar.
- No se agrega ninguna ruta nueva a la API: las tres ya existían y estaban probadas. El único
  cambio de backend es sumar `closes_at` al `SELECT` de una ruta ya existente.

## Gherkin

```gherkin
Escenario: pedir el cierre exige escribir el nombre del centro
  Dado el detalle de un centro activo
  Cuando el operador no escribió el nombre exacto del centro
  Entonces el botón "Solicitar cierre de cuenta" está deshabilitado

Escenario: el cierre pedido se puede cancelar sin fricción
  Dado un centro en "closing"
  Cuando el operador hace clic en "Cancelar cierre"
  Entonces el centro vuelve a "active" sin pedir ninguna confirmación extra

Escenario: exportar exige el chequeo explícito
  Dado el detalle de cualquier centro
  Cuando el checkbox de exportación no está marcado
  Entonces el botón "Exportar datos del negocio" está deshabilitado
```

## Qué se construyó

- **`packages/modules/platform/src/interface/routes.ts`**: `GET /v1/platform/tenants/:id` suma
  `closes_at` al `SELECT` de `platform.tenant`.
- **`apps/api/src/platform.test.ts`**: 1 prueba nueva que confirma que el detalle expone
  `closes_at` mientras el negocio está en `closing`.
- **`apps/web/src/admin/api-admin.ts`**: `solicitarCierre`, `cancelarCierre`, `exportarCentro`.
- **`apps/web/src/admin/DetalleCentro.tsx`**: sección "Cierre de cuenta y exportación" — pedir
  cierre (confirmación escrita + días de gracia), cancelar cierre (sin confirmación) y exportar
  (checkbox + descarga de archivo).

## Cómo verificar

```bash
pnpm infra:up && pnpm db:migrate
node_modules/.bin/vitest run apps/api/src/platform.test.ts
pnpm verify
```

Manual: abrir el detalle de un centro, intentar pedir el cierre sin escribir el nombre (botón
deshabilitado), escribirlo y confirmar, ver que el detalle muestra la fecha de cierre tras
recargar, cancelar el cierre, y exportar con el checkbox marcado para confirmar que descarga un
archivo `.json`.

## Criterios de aceptación

- [x] "Solicitar cierre de cuenta" solo se habilita si el texto escrito coincide exactamente con
      el nombre del centro.
- [x] El detalle del negocio muestra la fecha de cierre (`closes_at`) mientras está en `closing`,
      incluso después de recargar la pantalla.
- [x] "Cancelar cierre" vuelve el negocio a `active` sin pedir confirmación adicional.
- [x] "Exportar datos del negocio" solo se habilita con el checkbox de confirmación marcado, y
      descarga un archivo JSON con la exportación completa.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Programar el cierre a futuro con una fecha elegida a mano en vez de "días de gracia desde hoy"
  — la API no lo soporta hoy, sería una historia de backend aparte.
- Notificar al negocio por correo cuando se pide o se cancela un cierre: no existe ese disparador
  en `comms` para este evento (`platform.tenant.status.changed` no tiene suscriptor de `comms`
  todavía).
