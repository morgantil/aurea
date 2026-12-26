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

| Estado                                         | Cantidad | %      |
| ---------------------------------------------- | -------- | ------ |
| ✅ Construido completo                         | 225      | 87,5 % |
| 🟡 Parcial (construido, pero con un hueco)     | 5        | 1,9 %  |
| 🔴 No existe                                   | 23       | 8,9 %  |
| ⚪ Diferido por decisión de producto (cerrado) | 4        | 1,6 %  |
| **Total**                                      | **257**  | 100 %  |

**El número para "qué falta de verdad"**: 23 + 5 = **28 requisitos (10,9 %)** todavía necesitan
código. (`CLI-06` pasó de parcial a construido con `HU-136`, 2026-12-26.) Los 4 "diferidos" no son deuda — son alcance cerrado por decisión ya tomada (`ADR-016`,
`ADR-017`, `ADR-022`), no hay nada que construir ahí hasta que cambie esa decisión.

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

| Módulo                            | Reqs    | ✅      | 🟡    | 🔴     | ⚪    | Qué falta (si no está 100 %)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------- | ------- | ----- | ------ | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RT — reglas transversales         | 14      | 13      | 1     | 0      | 0     | `RT-10`: la paginación en servidor es real (nadie trae la lista completa al navegador), pero es `LIMIT`/`OFFSET`, no por cursor como pide la letra del requisito — en listas muy profundas eso es más lento que un cursor/keyset.                                                                                                                                                                                                                                                                                            |
| PLT — plataforma SaaS             | 12      | 10      | 2     | 0      | 0     | `PLT-02`/`PLT-03`: existe `resolveTenantByHost` en el módulo, pero la API real resuelve el negocio por la cabecera `x-tenant-id`, no por el host/subdominio de la petición — la función no está conectada al pipeline de requests.                                                                                                                                                                                                                                                                                           |
| IAM — identidad y permisos        | 14      | 14      | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| AGE — agenda                      | 20      | 20      | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| AUD — auditoría                   | 8       | 5       | 0     | 3      | 0     | `AUD-06` (integridad encadenada de la bitácora), `AUD-07` (retención/purga de la propia bitácora) y `AUD-08` (exportación de auditoría) no tienen ningún código — ya estaban anotados en el backlog.                                                                                                                                                                                                                                                                                                                         |
| CAT — catálogo y precios          | 10      | 10      | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| CLI — clientes                    | 17      | 16      | 0     | 1      | 0     | `CLI-14` (grupos familiares, `Could`): no existe. `CLI-06` construido con `HU-136` (2026-12-26).                                                                                                                                                                                                                                                                                                                                                                                                                             |
| CMS — comisiones y honorarios     | 7       | 7       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| COB — cobros y facturación fiscal | 10      | 9       | 0     | 1      | 0     | `COB-10` (reintentos y seguimiento fiscal): no hay cola de reintentos en el código — no es solo que falten credenciales reales de ARCA/AFIP, el mecanismo de reintento en sí no está escrito.                                                                                                                                                                                                                                                                                                                                |
| COM — comunicaciones              | 10      | 9       | 0     | 1      | 0     | `COM-05` (ventanas de envío / horario permitido para enviar): no se encontró ningún código que respete una ventana horaria — hallazgo nuevo, no estaba en ningún backlog.                                                                                                                                                                                                                                                                                                                                                    |
| CPL — copiloto                    | 8       | 4       | 0     | 4      | 0     | `CPL-01`/`02`/`05`/`06`: el copiloto de hoy clasifica una intención fija contra un `switch`, no deja que el modelo elija herramientas sobre un catálogo administrable, no tiene alertas proactivas ni dictado a ficha. Mejor noticia de lo que decía el backlog: `CPL-03` (trazabilidad) y `CPL-07` (cuotas) sí están — cada respuesta guarda sus referencias de datos y hay cupo por plan con alerta (`HU-058`).                                                                                                            |
| DOC — documentos y fotos          | 8       | 8       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| FIN — finanzas                    | 20      | 17      | 0     | 2      | 1     | `FIN-19`/`FIN-20` (conciliación de medios de pago, transferencias entre cajas): sin código, ya anotado en el backlog. `FIN-16` (multimoneda y cotización): diferido — bloqueado hasta que exista un segundo país/moneda real.                                                                                                                                                                                                                                                                                                |
| INT — integraciones               | 7       | 4       | 0     | 0      | 3     | `INT-01`/`03`/`07` (API pública versionada, credenciales a terceros, sincronización de calendario): diferidos por decisión ya tomada (`ADR-016`/`017`/`022`), no por falta de tiempo.                                                                                                                                                                                                                                                                                                                                        |
| INV — inventario                  | 8       | 8       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ORG — organización                | 10      | 8       | 0     | 2      | 0     | `ORG-08` (agrupación de sucursales) y `ORG-10` (vista consolidada), ambos `Could`: sin código.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| PLN — planes de sesiones          | 10      | 7       | 0     | 3      | 0     | `PLN-07`/`08`/`10` (vencimiento, transferencia y congelamiento de unidades): sin código. Relevado en vivo contra SIAP (2026-12-26): tampoco se encontró evidencia clara de que SIAP las tenga para este concepto — no construir sin volver a relevar con más cuidado.                                                                                                                                                                                                                                                        |
| POR — portal del paciente         | 8       | 8       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| REG — fichas y formularios        | 12      | 10      | 0     | 2      | 0     | `REG-04` (lógica condicional entre campos) y `REG-11` (alertas por respuesta): sin código — ninguna de las dos estaba documentada en ningún lado, hallazgo nuevo de esta auditoría.                                                                                                                                                                                                                                                                                                                                          |
| REP — reportes                    | 12      | 11      | 0     | 1      | 0     | `REP-12` (constructor de reportes a medida, `Could`): sin código.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| RET — retención y fidelización    | 9       | 9       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| RRH — recursos humanos            | 8       | 8       | 0     | 0      | 0     | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| VTA — ventas                      | 15      | 10      | 2     | 3      | 0     | `VTA-12` (duplicar presupuesto), `VTA-13` (envío al cliente por correo/enlace) y `VTA-15` (ajuste posterior de venta): sin código, hallazgo nuevo. `VTA-11` (devoluciones de venta): hay reversa de pago (`FIN`), no una devolución de línea de venta específica. `VTA-14` (listados con filtros): existe por paciente; un listado general de presupuestos/ventas con filtros por estado/fecha/sucursal/asesor en el propio módulo de ventas no se encontró (el reporte de ventas sí cubre parte de esto desde otro ángulo). |
| **Total**                         | **257** | **225** | **5** | **23** | **4** |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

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
- **Encontró que `RT-10` y `PLT-02`/`PLT-03` no cumplen la letra del requisito**, aunque el
  sistema funciona: paginación por `LIMIT`/`OFFSET` en vez de cursor, y resolución de tenant por
  cabecera en vez de por host real. Ninguna rompe nada hoy, pero son la causa de que esos tres
  requisitos no se puedan marcar 100 % cumplidos.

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
