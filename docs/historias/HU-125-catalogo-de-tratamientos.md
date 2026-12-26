# HU-125 · Catálogo de tratamientos: alta, categorías, precio por sucursal y disponibilidad (CAT-01/04/05/09/10)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | CAT   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

Segundo punto de la prioridad de Pablo Renzo (tratamientos/procedimientos, después de sucursales
en `HU-124`). Hoy solo se puede cargar **un** tratamiento, mediante la tarjeta de onboarding
"Primeros Pasos" (`apps/web/src/componentes/PrimerosPasos.tsx`), que desaparece en cuanto el
negocio tiene ≥1 servicio y ≥1 profesional. No existe ninguna otra pantalla que llame a
`POST /v1/catalog/services`, aunque el backend del módulo `catalog` está completo y probado:
creación de servicio con precio inicial, categorías, versiones de precio por sucursal o por todo
el negocio, y disponibilidad por sucursal (`CAT-01`, `CAT-04`, `CAT-05`, `CAT-09` en
`docs/source/AUREA-Analisis-Funcional-v1.0.md`, ya marcados "Resuelto" en
`docs/cobertura-requisitos.md` por tener el backend, aunque sin pantalla). Mismo patrón de
"backend adelantado al frontend" que en `HU-124`.

## Decisión de diseño

**Dónde va la pantalla**: vista nueva en `VISTAS` (no una sección de `Ajustes.tsx` como en
sucursales) porque cargar y mantener tratamientos es una tarea recurrente del día a día del
negocio, no una configuración inicial — amerita su propio ítem de menú en `Marco.tsx`, p. ej.
"Tratamientos".

**Qué se expone de lo que ya existe en el backend**: listar servicios (con filtro opcional por
sucursal, trae el precio ya resuelto — `GET /v1/catalog/services`), crear servicio con código,
nombre, duración y categoría opcional (`POST /v1/catalog/services`), crear categoría
(`POST /v1/catalog/categories`), fijar una nueva versión de precio por sucursal o para todo el
negocio (`POST /v1/catalog/services/:id/prices`), habilitar/deshabilitar un servicio en una
sucursal puntual (`POST`/`DELETE /v1/catalog/services/:id/branches[/:branchId]`).

**Qué queda explícitamente afuera** (ver "Fuera de alcance"): editar nombre/duración de un
servicio ya creado y desactivarlo no tienen endpoint hoy (la columna `active` existe en
`catalog.service` pero ninguna función la usa) — no se agrega ahora porque el análisis funcional no
fija un criterio de aceptación para editar/desactivar, solo para crear (regla 2 de `AGENTS.md`).
Paquetes/protocolos (`CAT-03`) tiene un gap más grande: existe `createPackage` pero no hay
`listPackages` — ni GET en el backend. "Grupo" y "especialidad" (mencionados en el texto de
`CAT-01` pero sin campo en `ServiceInput`) no se definen en esta historia: SIAP los tiene como
taxonomía propia (Especialidades, Grupos de tratamiento, Zonas, Tipos de sesión), más rica que lo
que el análisis funcional de AUREA especifica — requiere una conversación de alcance aparte con
Pablo/el usuario antes de construirse.

**Moneda**: se mantiene `ARS` fija al crear precios, igual que el resto de la app hoy — multimoneda
es un punto propio de la cola de Pablo (`FIN-16`), con su propia historia.

## Gherkin

```gherkin
Escenario: crear un tratamiento nuevo
  Dado un negocio con al menos una sucursal
  Cuando se crea un servicio con código, nombre, duración y un precio inicial
  Entonces aparece en `GET /v1/catalog/services` con ese precio resuelto

Escenario: cargar más de un tratamiento
  Dado un negocio que ya tiene un tratamiento (cargado por "Primeros Pasos" o por esta pantalla)
  Cuando se crea un segundo tratamiento desde la pantalla de catálogo
  Entonces ambos aparecen listados, sin que el segundo reemplace al primero

Escenario: agrupar tratamientos por categoría
  Cuando se crea una categoría y se asigna a un servicio nuevo o existente
  Entonces el servicio aparece agrupado bajo esa categoría en el listado

Escenario: precio distinto por sucursal
  Dado un servicio con un precio para todo el negocio
  Cuando se fija un precio específico para una sucursal con una fecha de vigencia
  Entonces esa sucursal resuelve su propio precio y las demás siguen con el precio general

Escenario: disponibilidad por sucursal
  Dado un servicio sin ninguna declaración de disponibilidad (disponible en todas por defecto)
  Cuando se deshabilita ese servicio para una sucursal puntual
  Entonces `GET /v1/catalog/services?branchId=<esa sucursal>` deja de incluirlo, y las demás
  sucursales lo siguen viendo
```

## Qué se construye

- **`apps/web/src/api.ts`**: wrappers nuevos sobre endpoints ya existentes — `categorias`,
  `crearCategoria`, `tratamientos` (lista, con `branchId` opcional), `crearTratamiento`,
  `fijarPrecio`, `habilitarEnSucursal`, `deshabilitarEnSucursal`.
- **`apps/web/src/paginas/Tratamientos.tsx`** (nueva): listado agrupado por categoría, con el
  precio resuelto de cada servicio; formulario de alta (código, nombre, duración, categoría
  opcional, precio inicial opcional); formulario de alta de categoría; por cada servicio, un
  control para fijar un precio nuevo (todo el negocio o una sucursal) y para
  habilitar/deshabilitar por sucursal.
- **`apps/web/src/Marco.tsx`**: nueva entrada de menú "Tratamientos" en `VISTAS`.
- **`apps/web/src/App.tsx`**: enrutar la vista nueva igual que las demás de `VISTAS`.

No se toca ningún archivo del backend: todo lo que esta historia expone ya existe y está probado
en `packages/modules/catalog`.

## Supuestos

- No hay edición ni desactivación de un servicio ya creado (sin endpoint hoy) — si hace falta, es
  una historia aparte que primero agregue el endpoint.
- Paquetes/protocolos (`CAT-03`) quedan fuera: falta el endpoint de listado en el backend, un gap
  más grande que el de esta historia.
- "Grupo" y "especialidad" como taxonomía (más allá de categoría) no se definen acá — requiere
  conversación de alcance con Pablo/el usuario.
- No hay suite de pruebas de frontend en el repo — verificación manual/visual, mismo criterio que
  `HU-123`/`HU-124`.

## Cómo verificar

```bash
pnpm --filter module-catalog test
pnpm --filter api test -- --run catalog
pnpm verify
```

Frontend: build local + navegación manual de "Tratamientos" — crear categoría, crear dos
servicios, fijar un precio por sucursal, deshabilitar uno en una sucursal y confirmar que
desaparece del listado filtrado por esa sucursal.

## Criterios de aceptación

- [x] Se puede crear más de un tratamiento (ya no limitado a uno solo vía onboarding).
- [x] Los tratamientos se pueden agrupar por categoría, y las categorías se pueden crear desde la
      pantalla.
- [x] Un tratamiento puede tener un precio distinto por sucursal, con fecha de vigencia.
- [x] Un tratamiento se puede habilitar/deshabilitar para una sucursal puntual.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ver estado.md).

## Fuera de alcance

- Editar o desactivar un servicio ya creado.
- Paquetes/protocolos (`CAT-03`): falta el endpoint de listado en el backend.
- Taxonomía de "grupo"/"especialidad" más allá de categoría (`CAT-01`).
- Actualización masiva de precios (`CAT-06`), costos y márgenes (`CAT-07`), reglas impositivas
  (`CAT-08`) — todas _Should_, sin código hoy.
- Multimoneda (`FIN-16`): punto propio de la cola de Pablo, con su propia historia.
