# Cobertura de requisitos: qué está construido y qué no

**Actualizado**: 2026-12-26 (auditoría línea por línea real, no una suma de estimaciones) ·
**Fuente**: `docs/source/AUREA-Analisis-Funcional-v1.0.md`

## El número real

El documento tiene **257 requisitos** repartidos en **23 módulos** (confirmado de nuevo con el
mismo comando de siempre, sigue dando 257):

```bash
grep -oE '^\*\*[A-Z]{2,4}-[0-9]{2} · [^*]+' docs/source/AUREA-Analisis-Funcional-v1.0.md | wc -l
```

De esos 257, al 2026-12-26, mirando el código real (no el título de una historia, no una nota
vieja):

| Estado                                        | Cantidad | %      |
| --------------------------------------------- | -------- | ------ |
| ✅ Construido completo                        | 235      | 91,4 % |
| 🟡 Parcial (construido, pero con un hueco)    | 1        | 0,4 %  |
| 🔴 No existe                                  | 0        | 0 %    |
| ⚪ Diferido / fuera de la medición de paridad | 20       | 7,8 %  |
| **Total**                                     | **257**  | 100 %  |

**El número para "qué falta de verdad"**: ya no quedan `🔴`, solo **1 requisito (0,4 %)**
parciales todavía necesitan código. (`CLI-06` pasó de parcial a construido con `HU-136`,
`VTA-12`/`VTA-13` de no existir a
construidos con `HU-137`, `AUD-06` con `HU-138`, `AUD-07` con `HU-139`, `AUD-08` con `HU-140` y
`CLI-04` con `HU-141`, todas el 2026-12-26 — el módulo `AUD` queda cerrado. `ORG-08`, `ORG-10` y
`REP-12` pasaron de 🔴 a ⚪ el mismo día: se verificó en el SIAP real que ninguna pantalla los
tiene, así que construirlos violaría la regla de no agregar nada que SIAP no tenga — `ADR-025`.
`CPL-01`/`02`/`05`/`06` también pasaron de 🔴 a ⚪ ese día, pero por un motivo distinto: SIAP no
tiene copiloto de IA en absoluto, así que el módulo entero es roadmap de producto nuevo, no deuda
de clonado — queda fuera de esta medición, no descartado para siempre (`ADR-026`). `COM-05`
(ventana de envío configurable por canal) pasó de 🔴 a ⚪ el mismo día: se verificó en el SIAP real
que ningún canal tiene esa configuración — `ADR-027`. `CLI-14`, `PLN-08` y `PLN-10` también
pasaron de 🔴 a ⚪ ese día por el mismo motivo: ningún vínculo familiar, transferencia ni
congelamiento de unidades existe en SIAP — `ADR-028`. `PLN-07` quedó en 🟡 en vez de 🔴: SIAP sí
tiene un antecedente parcial, los estados "Vencido"/"Suspendido por vencimiento", aunque se
cambian a mano sin fecha/plazo automático. `REG-04`, `REG-11`, `FIN-19`, `FIN-20` y `VTA-15`
pasaron de 🔴 a ⚪ el mismo día: se verificó en el SIAP real que ninguno tiene equivalente —
lógica condicional y alertas por respuesta en fichas médicas, conciliación de medios de pago y
transferencias entre cajas, ajuste posterior de una venta ya convertida — `ADR-029`. Con esto
queda cerrado el relevamiento completo de los gaps detectados tras `HU-141`. `COB-10` (cola de
reintentos fiscales, el único `🔴` que no necesitaba relevamiento en SIAP por ser técnico) se
construyó con `HU-142` el mismo día — ya no queda ningún `🔴`. `RT-10` sigue 🟡, ahora parcial en
vez de totalmente pendiente, con `HU-143` (paginación por cursor del listado de clientes) y
`PLT-02`/`PLT-03` pasaron de 🟡 a ✅ con `HU-144` (el guardián de sesión ahora cruza `x-tenant-id`
contra el host real de la petición cuando hay una ruta registrada) — ambos eran gaps técnicos, no
requirieron relevamiento de SIAP. `VTA-14` pasó de 🟡 a ✅ con `HU-145` (2026-12-27): listado
general de presupuestos y ventas, con filtro por estado/fecha/sucursal/asesor/cliente y el total
exacto de lo filtrado — deuda ya documentada desde antes, no un gap nuevo. `PLN-07` pasó de 🟡 a
✅ con `HU-146` (2026-12-27): vencimiento con registro explícito (`status='expired'`, evento,
bitácora) y aviso previo único por plan, ambos ya documentados como huecos, no gaps nuevos.
`VTA-11` pasó de 🟡 a ✅ con `HU-147` (2026-12-27): devolución total o parcial de una venta, con
motivo, asiento compensatorio en la cuenta corriente del paciente y la venta original intacta —
deuda ya documentada, no un gap nuevo. Con esto queda un solo requisito `🟡` parcial en todo el
relevamiento: `RT-10`. `HU-148` (2026-12-27) avanzó dentro de ese mismo parcial sin cerrarlo: los
cuatro listados con crecimiento genuinamente sin tope detectados en un inventario (bitácora,
sesiones, liquidaciones de profesionales, entregas de webhook) pasaron de `LIMIT`/`OFFSET` o sin
paginación a cursor. `RT-10` sigue `🟡` porque la letra completa ("todos los listados") exige
también los que tienen un techo natural — quedan documentados en `pendientes.md` como la próxima
continuación.)

Los 20 "⚪" no son un solo tipo de cosa: 16 son alcance cerrado por decisión ya tomada y no se
construyen hasta que cambie esa decisión (`ADR-016`, `ADR-017`, `ADR-022`, `ADR-025`, `ADR-027`,
`ADR-028`, `ADR-029`); los otros 4 (`CPL`) siguen abiertos a construirse como producto nuevo, solo
que no cuentan como "falta clonar algo que SIAP tiene" (`ADR-026`).

**Comparación con el número anterior**: el `~87 %` (`224/257`) que venía circulando desde
`HU-121` (2026-12-12) era una suma de notas en prosa de módulo por módulo, nunca reverificada
contra el código. Esta auditoría es otro método completamente distinto — grep + lectura de
código, módulo por módulo, hoy — y **da casi el mismo número de construidos completos (224)**,
pero no por las mismas razones: encontró gaps nuevos que esa estimación no tenía (`VTA-12/13/15`,
`COM-05`, `REG-04/11`) y dio por resueltas cosas que esa estimación daba por abiertas (ninguna en
esta pasada — lo que estaba marcado pendiente en `docs/backlog-siap/pendientes-priorizados.md`
seguía pendiente). La coincidencia en el número total es casualidad de que se cancelan los
aciertos y los errores de la estimación vieja, no prueba de que el método viejo era bueno — a
partir de hoy, este documento es el que hay que volver a auditar así, no sumar prosa.

## Estado por módulo

Método: para cada requisito se buscó su endpoint o función real en
`packages/modules/<módulo>/src/{interface,application,domain}/*.ts`, se cruzó contra
`docs/historias/` y `docs/backlog-siap/pendientes-priorizados.md`, y se leyó el código citado
antes de marcarlo. "Mencionado en una historia" no alcanza para marcar ✅: se verificó que la
ruta o la función exista y haga lo que el requisito pide.

| Módulo                            | Reqs    | ✅      | 🟡    | 🔴    | ⚪     | Qué falta (si no está 100 %)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ------- | ------- | ----- | ----- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RT — reglas transversales         | 14      | 13      | 1     | 0     | 0      | `RT-10`: con `HU-143` (2026-12-26), el listado de clientes (`GET /v1/crm/patients`, el ejemplo del propio requisito) ya pagina por cursor. Con `HU-148` (2026-12-27), los cuatro listados de mayor riesgo de crecimiento sin tope (`audit.searchLog`, `iam.listSessions`, `staff.listSettlements`, `integrations.listWebhookDeliveries`) también pasan a cursor. El resto de los listados del sistema (con techo natural: por paciente, por sucursal, por período) siguen por `LIMIT` fijo — la letra completa ("todos los listados") sigue sin cumplirse, deliberadamente fuera de esta historia (`pendientes.md`). |
| PLT — plataforma SaaS             | 12      | 12      | 0     | 0     | 0      | `PLT-02`/`PLT-03` construidos con `HU-144` (2026-12-26): el guardián de sesión cruza `x-tenant-id` contra `resolveTenantByHost` cuando el host tiene ruta registrada.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| IAM — identidad y permisos        | 14      | 14      | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AGE — agenda                      | 20      | 20      | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| AUD — auditoría                   | 8       | 8       | 0     | 0     | 0      | `AUD-06` construido con `HU-138`, `AUD-07` con `HU-139`, `AUD-08` (exportación) con `HU-140` — módulo cerrado al 2026-12-26.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| CAT — catálogo y precios          | 10      | 10      | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| CLI — clientes                    | 17      | 16      | 0     | 0     | 1      | `CLI-14` (grupos familiares, `Could`): verificado en el SIAP real, no existe ningún vínculo de facturación/contacto compartido entre clientes — diferido por decisión (`ADR-028`). `CLI-04` construido con `HU-141` (2026-12-26).                                                                                                                                                                                                                                                                                                                                                                                    |
| CMS — comisiones y honorarios     | 7       | 7       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| COB — cobros y facturación fiscal | 10      | 10      | 0     | 0     | 0      | `COB-10` construido con `HU-142` (2026-12-26): cola de reintentos (`finance.fiscal_invoice_attempt`), estado visible por venta y reintento sin duplicar número.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| COM — comunicaciones              | 10      | 9       | 0     | 0     | 1      | `COM-05` (ventanas de envío por canal, configurable): verificado en el SIAP real, ningún canal tiene esa configuración — diferido por decisión (`ADR-027`), no por falta de tiempo.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| CPL — copiloto                    | 8       | 4       | 0     | 0     | 4      | `CPL-01`/`02`/`05`/`06`: SIAP no tiene ningún copiloto de IA — esto es roadmap de producto nuevo, no deuda de clonado; fuera de la medición de paridad (`ADR-026`). `CPL-03` (trazabilidad) y `CPL-07` (cuotas) sí están construidos.                                                                                                                                                                                                                                                                                                                                                                                |
| DOC — documentos y fotos          | 8       | 8       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| FIN — finanzas                    | 20      | 17      | 0     | 0     | 3      | `FIN-19`/`FIN-20` (conciliación de medios de pago, transferencias entre cajas): verificado en el SIAP real, Caja es un listado de movimientos por método sin conciliación ni traspaso entre cajas — diferidos por decisión (`ADR-029`). `FIN-16` (multimoneda y cotización): diferido — bloqueado hasta que exista un segundo país/moneda real.                                                                                                                                                                                                                                                                      |
| INT — integraciones               | 7       | 4       | 0     | 0     | 3      | `INT-01`/`03`/`07` (API pública versionada, credenciales a terceros, sincronización de calendario): diferidos por decisión ya tomada (`ADR-016`/`017`/`022`), no por falta de tiempo.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| INV — inventario                  | 8       | 8       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ORG — organización                | 10      | 8       | 0     | 0     | 2      | `ORG-08` (agrupación de sucursales) y `ORG-10` (vista consolidada): verificado en el SIAP real, ninguna pantalla los tiene — diferidos por decisión (`ADR-025`), no por falta de tiempo.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| PLN — planes de sesiones          | 10      | 8       | 0     | 0     | 2      | `PLN-07` (vencimiento) construido con `HU-146` (2026-12-27): vence por fecha con registro explícito (`status='expired'`, evento, bitácora) y aviso previo único por plan. `PLN-08`/`10` (transferencia, congelamiento): verificado en el SIAP real, el combo de estados de un tratamiento no tiene nada parecido — diferidos por decisión (`ADR-028`).                                                                                                                                                                                                                                                               |
| POR — portal del paciente         | 8       | 8       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| REG — fichas y formularios        | 12      | 10      | 0     | 0     | 2      | `REG-04` (lógica condicional entre campos) y `REG-11` (alertas por respuesta): verificado en el SIAP real, el constructor de fichas médicas es un listado plano de campos independientes, sin dependencias ni alertas configurables — diferidos por decisión (`ADR-029`).                                                                                                                                                                                                                                                                                                                                            |
| REP — reportes                    | 12      | 11      | 0     | 0     | 1      | `REP-12` (constructor de reportes a medida): verificado en el SIAP real, es un catálogo fijo de ~70 reportes, sin constructor — diferido por decisión (`ADR-025`), no por falta de tiempo.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| RET — retención y fidelización    | 9       | 9       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| RRH — recursos humanos            | 8       | 8       | 0     | 0     | 0      | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| VTA — ventas                      | 15      | 14      | 0     | 0     | 1      | `VTA-12`/`VTA-13` construidos con `HU-137` (2026-12-26). `VTA-14` (listados con filtros) construido con `HU-145` (2026-12-27): `GET /v1/sales/quotes` y `GET /v1/sales/sales`, con filtro y total exacto sobre todo lo filtrado. `VTA-11` (devoluciones de venta) construido con `HU-147` (2026-12-27): devolución total o parcial con motivo, asiento compensatorio en `finance` y la venta original intacta. `VTA-15` (ajuste posterior de venta): verificado en el SIAP real, una venta convertida queda de solo lectura, sin forma de agregar o quitar líneas — diferido por decisión (`ADR-029`).               |
| **Total**                         | **257** | **235** | **1** | **0** | **20** |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### Lo que esta auditoría corrigió respecto al backlog ya conocido

`docs/backlog-siap/pendientes-priorizados.md` ya tenía bien relevados `AUD-06/07/08`, `CLI-04`,
`COB-10`, `IAM-11` (construido pero no conectado — no se cambió esa clasificación), `ORG-08/10`,
`PLN-07/08/10`, `REP-12` y el grupo `CPL-01/02/03/05/06/07`. Esta auditoría:

- **Separó `CPL-03` y `CPL-07` del resto del grupo**: están construidos (trazabilidad por
  `data_refs`, cuota con alerta por `HU-058`), a diferencia de `CPL-01/02/05/06` que no.
- **Encontró seis gaps que no estaban en ningún documento**: `COM-05` (ventanas de envío),
  `REG-04` (lógica condicional), `REG-11` (alertas por respuesta), `VTA-12` (duplicar
  presupuesto), `VTA-13` (envío de presupuesto al cliente), `VTA-15` (ajuste posterior de venta).
  Ninguno estaba en `pendientes.md` ni en el backlog de SIAP — no se habían relevado todavía.
- **Encontró dos parciales nuevos**: `CLI-06` (falta el estado "disconforme") y `VTA-11`/`VTA-14`
  (devolución de línea de venta y listado general de ventas/presupuestos, respectivamente).
- **Encontró que `RT-10` y `PLT-02`/`PLT-03` no cumplían la letra del requisito**, aunque el
  sistema funcionaba: paginación por `LIMIT`/`OFFSET` en vez de cursor, y resolución de tenant por
  cabecera en vez de por host real. Ninguna rompía nada, pero eran la causa de que esos tres
  requisitos no se pudieran marcar 100 % cumplidos. `PLT-02`/`PLT-03` se cerraron con `HU-144`;
  `RT-10` sigue parcial (solo el listado de clientes pagina por cursor, ver `HU-143`).

Ninguno de estos seis hallazgos nuevos se agregó a `docs/pendientes.md` ni al backlog de SIAP:
por instrucción explícita, esta auditoría es solo relevamiento y documentación, no decide
prioridad. Quien retome el trabajo tiene que decidir si entran al backlog y con qué prioridad.

## Cómo se hizo esta auditoría

1. Se extrajeron los 257 requisitos con el `grep` de arriba y se agruparon por los 23 prefijos de
   módulo (`RT`, `PLT`, `IAM`, `AGE`, `AUD`, `CAT`, `CLI`, `CMS`, `COB`, `COM`, `CPL`, `DOC`,
   `FIN`, `INT`, `INV`, `ORG`, `PLN`, `POR`, `REG`, `REP`, `RET`, `RRH`, `VTA`).
2. Para cada requisito se buscó evidencia en dos fuentes, en este orden:
   - **Código citado explícitamente**: muchas rutas y funciones tienen un comentario con el
     código del requisito (ej. `/** Política de cancelación (AGE-15, HU-091) */`). Se extrajeron
     todos con `grep -oE '[A-Z]{2,4}-[0-9]{2}'` sobre `packages/modules/*/src/{interface,
     application}/*.ts`.
   - **Historias y backlog**: `grep -rl "<código>" docs/historias/*.md docs/pendientes.md
     docs/backlog-siap/*.md`, para los que no tienen cita directa en el código.
3. **Ningún requisito se marcó ✅ solo por aparecer mencionado.** Para cada uno sin cita directa
   en código (87 de 257 no tenían ninguna de las dos evidencias) se abrió el archivo
   `routes.ts`/`application/*.ts`/`domain/*.ts` del módulo correspondiente y se verificó a mano
   que la ruta o función exista y haga lo que el requisito describe — no su título, su acceptance
   criteria.
4. Para los que no se pudo confirmar con certeza desde el código solo (por ejemplo, si algo
   depende de verificarlo en vivo contra SIAP, o de una decisión de producto que no está escrita
   en ningún lado), se lo marcó explícitamente, no se adivinó.
5. **No se escribió ni se modificó código durante esta auditoría.** Es pura lectura y
   documentación, por pedido explícito.

Para repetir esta auditoría en el futuro: no alcanza con sumar las notas en prosa de esta tabla
(ese fue justamente el error del número anterior) — hay que volver a abrir el código de cada
módulo. El método de los pasos 1 a 4 es reproducible; no hay atajo más rápido que sea confiable.
