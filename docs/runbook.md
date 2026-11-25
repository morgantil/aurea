# Runbook de operación

Procedimientos para cuando algo falla. Escrito para que **otra persona** pueda resolverlo sin
adivinar.

## Arranque local

```bash
pnpm infra:up        # Postgres, MinIO y Mailpit
pnpm db:migrate      # esquema al día
pnpm --filter @aurea/api dev     # API en :4000
pnpm --filter @aurea/web dev     # interfaz en :3000
pnpm --filter @aurea/worker dev  # despachador de eventos
```

Datos de demostración: negocio `dddddddd-dddd-4ddd-8ddd-dddddddddddd`,
usuario `demo@aurea.local`, clave `arbet-clinica-2026-ok`.

## Verificar que está sano

| Qué             | Cómo                                    |
| --------------- | --------------------------------------- |
| Proceso vivo    | `GET /health` → `{"ok":true}`           |
| Dependencias    | `GET /health/deps` → `{"sano":true}`    |
| Métricas        | `GET /metrics` (texto Prometheus)       |
| Base al día     | `pnpm db:migrate` → "base al día"       |
| Aislamiento     | `pnpm test:isolation` → "todo en orden" |
| Todo el sistema | `pnpm verify` → exit 0                  |

## Síntomas y qué hacer

### "session invalid or revoked" en todas las peticiones

El token de sesión venció (12 h de inactividad) o se revocó. Volver a ingresar. Si persiste, revisar
`iam.session` para ese usuario: `revoked_at` no nulo significa que alguien la cerró.

### Los eventos no se procesan

1. ¿Está corriendo el trabajador? `pnpm --filter @aurea/worker dev`.
2. ¿Hay eventos pendientes?
   `SELECT type, count(*) FROM events.outbox_event WHERE processed_at IS NULL GROUP BY 1;`
3. ¿Fallan siempre? Mirar `last_error` y `attempts`. Tras 5 intentos queda visible en el registro y
   no se reintenta solo.

### Errores 500 en todas las rutas

Casi siempre es la base. `GET /health/deps` lo confirma. Si la base está caída, `pnpm infra:up` y
`pnpm db:migrate`.

### La configuración de una sucursal no se aplica

La cascada es plataforma → negocio → sucursal. `GET /v1/org/settings?keys=<clave>&branchId=<id>`
devuelve `source`: ahí se ve de dónde salió el valor.

### Un negocio suspendido sigue atendiendo

La resolución por host tiene caché de 30 s. Si se cambió el estado hace menos de eso, esperar o
reiniciar la API.

## Apagar sin romper

1. Detener API y trabajador con `SIGINT` (Ctrl+C): el trabajador termina el lote en curso.
2. `pnpm infra:down` conserva los volúmenes. `pnpm infra:reset` los borra: **no usar en producción**.

## Qué no hacer

- No editar una migración ya aplicada: el ejecutor lo detecta y se niega.
- No borrar filas de `audit.log`: el disparador lo impide, y está bien que lo impida.
- No usar `aurea_migrator` para atender peticiones: saltea RLS.
