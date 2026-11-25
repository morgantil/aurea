# Hito H0 — fundación operable

Cierre de la fase 0. Lo que sigue es la lista de verificación con evidencia, no una declaración.

## Qué tiene que poder hacer

| Capacidad                      | Cómo se prueba                                                     |
| ------------------------------ | ------------------------------------------------------------------ |
| Instalar en una máquina limpia | `node scripts/instalar.mjs` termina sin errores                    |
| Levantar los servicios         | `docker compose ps` muestra Postgres, MinIO y Mailpit arriba       |
| Aplicar el esquema             | `node tools/db/migrate.mjs` responde "base al día"                 |
| Crear un negocio               | `POST /v1/platform/tenants` devuelve 201 con host                  |
| Entrar                         | la interfaz en `http://localhost:3000` permite ingresar            |
| Elegir sucursal                | el panel muestra las sucursales del negocio                        |
| Aislamiento                    | `pnpm test:isolation` → 16 verificaciones en orden                 |
| Permisos                       | `pnpm verify` → 130 pruebas en verde                               |
| PWA instalable                 | manifiesto + service worker servidos; el navegador ofrece instalar |

## Estado verificado

| Verificación          | Resultado                                                      |
| --------------------- | -------------------------------------------------------------- |
| `pnpm verify`         | exit 0 · 130 pruebas · 101 módulos · `check-rls` con 16 tablas |
| `pnpm test:isolation` | 16 verificaciones, incluida concurrencia 50/50                 |
| Creación de negocio   | ~84 ms por API                                                 |
| Interfaz              | login + panel con selector de sucursal, probado en navegador   |

## Lo que H0 **no** incluye

- Ningún módulo de negocio: no hay pacientes, turnos, ventas ni caja.
- Sin facturación fiscal ni cobros online.
- Sin segundo rubro.

Eso corresponde a las fases 1 a 5.

## Cómo se demostró

1. `node scripts/instalar.mjs` en una base vacía.
2. Alta del negocio de demostración y de su administrador por API.
3. Ingreso desde el navegador con la cuenta creada.
4. Captura del panel con las sucursales cargadas.

## Deuda declarada al cerrar H0

Está en `docs/pendientes.md`, ordenada por paso. Las tres que más pesan:

1. **El paso 0.7 se ejecutó sin la aprobación previa que el flujo exigía** (decisión del
   responsable del proyecto).
2. **La interfaz usa Vite en lugar de Next.js** (ADR-009).
3. **El despachador de eventos existe pero los manejadores todavía no crean datos**: el alta de
   organización se llama directo desde plataforma.
