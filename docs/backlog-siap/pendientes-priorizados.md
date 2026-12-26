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

- [x] **`FIN` — notas de crédito y cierre de período.** Resuelto por `HU-131`: botón de "Anular"
      y "Reembolsar" en `Cobros.tsx` (cablea `reversePayment`/`refundPayment`) y botón de "Reabrir
      caja" en `Caja.tsx` (cablea `reopenCashSession`).
- [ ] **`FIN` — conciliación de medios de pago y transferencias entre cajas.** No se encontró
      evidencia de ninguna de las dos cosas en el relevamiento en vivo del 2026-12-26 (ni pantalla,
      ni reporte, ni opción de menú) — es posible que no existan como función separada en SIAP, o
      que vivan en otro lugar no explorado todavía. **No construir nada sin volver a relevar**;
      dejar pendiente hasta confirmar si existen y dónde.
- [x] **`INV-07`/`INV-08` — Compras (con proveedor y costo) y valorizado de stock.** Resuelto por
      `HU-132`: maestra de proveedores, proveedor/costo/factura agregados al lote existente
      (`HU-126`) y un reporte de valorizado por lote (costeo por lote, no promedio ponderado —
      igual que SIAP).

## Impacto medio

- [ ] **`PLN-07/08/10`** — aviso de vencimiento, transferencia y congelamiento de planes
      prepagos de sesiones. `Should`/`Could`. Relevado en vivo (2026-12-26): el tratamiento con
      sesiones de SIAP (`Cliente → Tratamientos → Ver tratamiento`) no muestra vencimiento,
      transferencia ni congelamiento en ningún lado de la pantalla — solo estado, sesiones
      realizadas, fotos y pagos. Puede que estas tres funciones no existan en SIAP para este
      concepto, o vivan en otro lugar no explorado (el botón "Cambiar estado" del tratamiento no
      se probó: cambiar el estado de un tratamiento real de un cliente real es una acción
      destructiva sobre datos de producción ajenos, no una lectura). **No construir nada sin
      volver a relevar con más cuidado** (idealmente con un cliente de prueba, no uno real).
- [x] **`REP-10`** — clientes sin cohortes/riesgo/ranking. Resuelto por `HU-134`: cohortes de
      alta por mes con % retenido alguna vez, clientes en riesgo (360 días sin turnos ni
      presupuestos, igual que "Cartera Pasiva" de SIAP) y ranking por facturación. Ranking por
      referidos queda fuera (SIAP lo calcula pero AUREA no tiene el dato de quién refirió a
      quién).
- [x] **`REP-11`** — reporte de inventario. Resuelto por `HU-133`: consumo de insumos por
      período/sucursal valuado al costo vigente, y movimientos por insumo exportables a CSV. El
      valorizado actual ya estaba resuelto por `HU-132`.
- [ ] **`AUD-06/07/08`** — integridad encadenada de la bitácora, purga propia, exportación.
- [ ] **`CLI-04`** — fusión de clientes duplicados.
- [x] **`CLI-09`** — timeline unificado de cliente. Resuelto por `HU-135`: la ficha del cliente
      muestra turnos, ventas, pagos, comunicaciones, documentos y accesos al portal en una sola
      línea de tiempo, paginada en la consulta SQL. SIAP no tiene esta vista unificada (13
      pestañas separadas); se construyó a partir de datos que ya existen en AUREA.
- [ ] **`COB-10`** — cola de reintentos de facturación fiscal (`Should`). El adaptador real de
      ARCA/AFIP está bloqueado por credenciales reales (no es falta de código) — en SIAP vive en
      `Administración → Mi SIAP → Facturación ARCA` (CUIT emisor, ambiente, CSR, certificado), ya
      visto en vivo. Relevar el flujo de emisión real antes de tocar código acá.
- [ ] **`IAM-11` sin conectar** — el mecanismo de aprobación (pedir/decidir/consumir) está
      construido pero ningún módulo lo usa todavía. No es un requisito sin construir, es una pieza
      sin enchufar — definir primero a qué acción real se conecta (ej. anular un cobro).

## De nicho, o que requieren definición de producto antes de tocar código

- [x] **`ORG-08/10`** — agrupación de sucursales y vista consolidada. `Could`. Resuelto
      2026-12-26: verificado en el SIAP real, ninguna pantalla los tiene. Diferido por decisión
      (`ADR-025`), no se construye.
- [x] **`REP-12`** — constructor de reportes a medida. `Could`. Resuelto 2026-12-26: verificado en
      el SIAP real, es un catálogo fijo de reportes sin constructor. Diferido por decisión
      (`ADR-025`), no se construye.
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
- `HU-129` — actualización masiva de precios con vista previa obligatoria (`CAT-06`)
- `HU-130` — costos y comisiones por procedimiento (`CAT-07`)
- `HU-131` — anular cobro (nota de crédito) y reapertura de caja en pantalla (`FIN`)
- `HU-132` — compras con proveedor y costo, y valorizado de stock por lote (`INV-07`/`INV-08`)
- `HU-133` — reportes de inventario: consumo por período/sucursal y movimientos (`REP-11`)
- `HU-134` — reportes de clientes: cohortes, riesgo y ranking por facturación (`REP-10`)
- `HU-135` — línea de tiempo unificada del cliente (`CLI-09`)

## Cómo se calculó el número aproximado de avance

`docs/cobertura-requisitos.md` tiene 257 requisitos en 23 módulos. Sumando las notas "Real ahora:
X/Y" de cada fila (actualizadas hasta `HU-121`, 2026-12-12) da aproximadamente **224/257 (~87%)**.
**Este número es una suma de estimaciones en prosa, no una reverificación línea por línea contra el
código** — la única auditoría que sí fue línea por línea (2026-12-06) dio 29% antes de que se
resolvieran decenas de historias después. Tratar el 87% como "cota superior optimista", no como un
hecho verificado, hasta que se repita ese tipo de auditoría.
