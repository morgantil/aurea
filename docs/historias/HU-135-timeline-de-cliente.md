# HU-135 · Línea de tiempo unificada del cliente (CLI-09)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | CLI       |
| **Prioridad** | Should    |
| **Estado**    | terminada |

## Propósito

`CLI-09` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:441`): "Línea de tiempo unificada del
cliente: turnos, ventas, pagos, comunicaciones, documentos y accesos." → Aceptación: "se muestra
ordenada y paginada en servidor; no se carga completa en el navegador."

**Relevamiento en vivo de SIAP** (misma instancia, 2026-12-26, ficha de un cliente real —
`CORIA, JESICA (15544)`): la ficha del cliente tiene **13 pestañas separadas** (Datos, Ficha
Médica, PTS, Presupuestos, Productos, Balance, Turnos, Consentimientos, Tratamientos, Sesiones,
Mensajes, Documentos, Recetas) más una pestaña "Seguimiento". **No existe ninguna pestaña ni
pantalla que unifique todo en una sola línea de tiempo cronológica.** "Seguimiento" es lo más
cercano: un muro de notas manuales que el personal escribe a mano (tipo "Comentario",
"Reclamo", "Recomendación", "Control de calidad"), donde a veces se pega a mano la transcripción
de una conversación de WhatsApp — pero es contenido escrito por una persona, no un registro
automático de turnos/ventas/pagos/documentos/accesos como pide el requisito. No hay nada que
relevar de SIAP para esto: el requisito pide explícitamente una vista que SIAP no tiene, así que
se construye a partir de los datos que ya existen en AUREA, sin inventar ningún dato nuevo.

Los seis tipos de evento que pide el requisito ya existen, cada uno en su propio módulo:

- **Turnos**: `scheduling.appointment` (`patient_id`, `starts_at`, `status`, `service_id`).
- **Ventas**: `sales.sale` (`patient_id`, `converted_at`, `status`, `total_minor`).
- **Pagos**: `finance.payment` (`patient_id`, `created_at`, `amount_minor`, `method`, `status`).
- **Comunicaciones**: `comms.message` (`patient_id`, `sent_at`/`created_at`, `channel`, `subject`).
- **Documentos**: `documents.document` (`owner_type = 'patient'`, `owner_id`, `created_at`,
  `filename`) — solo los documentos cuyo dueño directo es el paciente (no los que cuelgan de un
  turno o una venta de otro paciente).
- **Accesos**: `portal.activity` (`patient_id`, `created_at`, `action = 'login'`) — el portal del
  paciente ya registra cada inicio de sesión para trazabilidad; es el dato que corresponde a
  "accesos" porque el paciente no tiene ningún otro mecanismo de acceso propio al sistema.

## Decisión de diseño

Un único endpoint que hace `UNION ALL` de las seis fuentes, cada una normalizada a
`{ kind, occurredAt, summary }`, ordenado por `occurredAt DESC` y paginado con `LIMIT`/`OFFSET`
**en la consulta SQL**, no en memoria — así se cumple el criterio de aceptación ("paginada en
servidor; no se carga completa en el navegador") de forma literal: el servidor nunca arma la
lista completa, solo la página pedida.

Se construye en el módulo `crm` (no en `reports`): es parte de la ficha del cliente, no un
informe gerencial. Igual que `reports.ts` ya hace con otros esquemas, la lectura cruzada de
esquemas por SQL está permitida (una sola puerta por módulo es sobre _código_ TypeScript, no
sobre consultas de solo lectura); lo que no se hace es importar código interno de otro módulo.

**Permiso**: se reutiliza `crm.patient.read` (ya es el permiso para ver la ficha del cliente).

## Supuestos

- "Documentos" del timeline son solo los que tienen al paciente como dueño directo
  (`owner_type = 'patient'`). Un documento adjunto a un turno o una venta ya aparece representado
  por ese turno o esa venta en la línea de tiempo; listarlo dos veces sería ruido.
- "Accesos" es el inicio de sesión al portal del paciente (`portal.activity.action = 'login'`).
  No hay otro concepto de "acceso" del cliente al sistema en AUREA.
- El resumen (`summary`) de cada evento es un texto corto pensado para una línea de timeline, no
  el detalle completo (para el detalle, la pantalla ya tiene el enlace a la pestaña específica).

## Gherkin

```gherkin
Escenario: la línea de tiempo mezcla turnos, ventas, pagos y comunicaciones en orden cronológico
  Dado un paciente con un turno, una venta y un pago en fechas distintas
  Cuando se consulta su línea de tiempo
  Entonces los tres eventos aparecen ordenados del más reciente al más antiguo

Escenario: la línea de tiempo se pagina en el servidor
  Dado un paciente con más eventos que el tamaño de una página
  Cuando se pide la segunda página
  Entonces la respuesta trae solo esa página, no la lista completa
```

## Qué se construye

- **`packages/modules/crm/src/application/patient.ts`**: `patientTimeline(context, patientId,
  { limit?, offset? })`.
- **Ruta nueva**: `GET /v1/crm/patients/:id/timeline` (permiso `crm.patient.read`, query
  `limit`/`offset`).
- **`apps/web/src/api.ts`**: `lineaDeTiempoDelPaciente()`.
- **`apps/web/src/paginas/Pacientes.tsx`**: sección "Línea de tiempo" en la ficha del cliente,
  con paginación ("ver más").

## Cómo verificar

```bash
node_modules/.bin/vitest run apps/api/src/crm.test.ts
pnpm --filter web build
pnpm verify
```

## Criterios de aceptación

- [x] La línea de tiempo de un paciente mezcla turnos, ventas, pagos, comunicaciones, documentos
      y accesos.
- [x] Los eventos aparecen ordenados del más reciente al más antiguo.
- [x] La paginación ocurre en la consulta SQL (`LIMIT`/`OFFSET`), no en memoria sobre la lista
      completa.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver `estado.md`).

## Fuera de alcance

- Filtrar la línea de tiempo por tipo de evento (SIAP tampoco lo ofrece como vista unificada;
  es una mejora, no el requisito literal).
- Documentos cuyo dueño no es directamente el paciente (turno, venta): ya están representados
  por ese turno o esa venta.
