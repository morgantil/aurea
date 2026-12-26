# Pendientes priorizados para paridad 1:1 con SIAP

> Tablero de trabajo — se reescribe a medida que se resuelve cada ítem (a diferencia de
> `pendientes.md`, que es append-only). Fuente: `docs/cobertura-requisitos.md` (2026-12-06, con
> correcciones puntuales hasta `HU-121`, 2026-12-12) + verificación en vivo contra SIAP del
> 2026-12-26 para el primer ítem. **Antes de prometer ninguno de estos números como exacto, releer
> el paso 2 del `README.md` de esta carpeta: relevar en SIAP real, no confiar ciegamente en esta
> lista.**

Marcado `[ ]` pendiente, `[~]` relevado contra SIAP real (listo para convertirse en historia),
`[x]` resuelto (mover a "Resueltos" al pie cuando pase a historia terminada).

## Impacto alto — lo que un usuario de SIAP notaría primero

- [ ] **`CAT-06` — Actualización masiva de precios.** SIAP la tiene como pantalla propia
      (`Administración → Procedimientos y Productos → Actualizar precios`, "actualización masiva con
      vista previa y redondeo"). Sin relevar en detalle todavía. `Should`.
- [ ] **`CAT-07` — Costos y márgenes.** La pantalla de "Procedimientos" en SIAP ya incluye
      "costos y ventas sugeridas" por tratamiento — parte de este requisito puede estar adentro de
      `CAT-03`/catálogo general, no ser una pantalla aparte. Verificar en SIAP antes de escribir
      historia. `Should`.
- [ ] **`FIN` — notas de crédito, cierre de período, conciliación de medios de pago,
  transferencias entre cajas.** Cuatro piezas del módulo de caja/finanzas que SIAP tiene
      (`Administración → Caja` tiene "Medios de pago" y "Monedas" con conversión, ya vistos en vivo;
      falta relevar notas de crédito/cierre/conciliación/transferencias puntualmente). Todos
      `Should`. Alto impacto: se usan todos los días en la operación de caja.
- [ ] **`INV-07` — Compras y recepción contra orden de compra.** No existe en AUREA. Confirmar
      contra el flujo real de SIAP (no relevado todavía en esta vuelta).
- [ ] **`INV-08` — Costo promedio ponderado real.** Parcial en AUREA. SIAP lo calcula al cargar
      insumos (relevar la pantalla de `Insumos` en `Sucursal → Insumos` para confirmar el mecanismo
      exacto).

## Impacto medio

- [ ] **`PLN-07/08/10`** — aviso de vencimiento, transferencia y congelamiento de planes
      prepagos de sesiones. `Should`/`Could`.
- [ ] **`REP-10`** — clientes sin cohortes/riesgo/ranking (reporte parcial).
- [ ] **`REP-11`** — reporte de inventario, no existe.
- [ ] **`AUD-06/07/08`** — integridad encadenada de la bitácora, purga propia, exportación.
- [ ] **`CLI-04`** — fusión de clientes duplicados.
- [ ] **`CLI-09`** — timeline unificado de cliente.
- [ ] **`COB-10`** — cola de reintentos de facturación fiscal (`Should`). El adaptador real de
      ARCA/AFIP está bloqueado por credenciales reales (no es falta de código) — en SIAP vive en
      `Administración → Mi SIAP → Facturación ARCA` (CUIT emisor, ambiente, CSR, certificado), ya
      visto en vivo. Relevar el flujo de emisión real antes de tocar código acá.
- [ ] **`IAM-11` sin conectar** — el mecanismo de aprobación (pedir/decidir/consumir) está
      construido pero ningún módulo lo usa todavía. No es un requisito sin construir, es una pieza
      sin enchufar — definir primero a qué acción real se conecta (ej. anular un cobro).

## De nicho, o que requieren definición de producto antes de tocar código

- [ ] **`ORG-08/10`** — agrupación de sucursales y vista consolidada. `Could`.
- [ ] **`REP-12`** — constructor de reportes a medida. `Could`.
- [ ] **`CPL-01/02/03/05/06/07`** — el copiloto hoy es un MVP de preguntas fijas; la arquitectura
      real (catálogo de métricas administrable, herramientas elegidas por el modelo, alertas
      proactivas, dictado a ficha, cuotas por plan) es un proyecto grande aparte, no una historia
      chica. Evaluar si entra en "paridad con SIAP" o es mejora nueva — SIAP puede no tener un
      copiloto de IA en absoluto; confirmar antes de invertir acá.

## Diferidos por decisión ya tomada (no son trabajo pendiente, son alcance cerrado)

- `INT-01/03/07` (API pública versionada, credenciales a terceros, integración de calendario):
  sin consumidor real todavía, construirlos sería inventar alcance (`ADR-016/017/022`).
- Reglas impositivas y de facturación de un segundo país: en espera de que se decida habilitar
  un país nuevo (ver `docs/historias/HU-127-pais-y-moneda-base-del-negocio.md`).
- Conversión de cambio entre monedas (`FIN-16` literal): bloqueado hasta que exista un segundo
  país/moneda real habilitado.

## Resueltos (historias terminadas de esta misma tanda)

- `HU-124` — sucursales
- `HU-125` — catálogo de tratamientos
- `HU-126` — lotes y vencimientos
- `HU-127` — país y moneda base del negocio
- `HU-128` — protocolos y paquetes: listado, detalle, edición y precio cerrado (`CAT-03`)

## Cómo se calculó el número aproximado de avance

`docs/cobertura-requisitos.md` tiene 257 requisitos en 23 módulos. Sumando las notas "Real ahora:
X/Y" de cada fila (actualizadas hasta `HU-121`, 2026-12-12) da aproximadamente **224/257 (~87%)**.
**Este número es una suma de estimaciones en prosa, no una reverificación línea por línea contra el
código** — la única auditoría que sí fue línea por línea (2026-12-06) dio 29% antes de que se
resolvieran decenas de historias después. Tratar el 87% como "cota superior optimista", no como un
hecho verificado, hasta que se repita ese tipo de auditoría.
