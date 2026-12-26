# ADR-025 · `ORG-08`, `ORG-10` y `REP-12`: fuera de alcance porque SIAP no los tiene

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

El mandato del proyecto es clonar SIAP función por función antes de agregar nada nuevo: "no
hagamos nada que SIAP no tiene". `ORG-08` (agrupación de sucursales), `ORG-10` (vista consolidada
multi-sucursal) y `REP-12` (constructor de reportes a medida, guardable y compartible) están en
el análisis funcional (`docs/source/AUREA-Analisis-Funcional-v1.0.md`), pero antes de escribir
sus historias se revisó el SIAP real (`https://mbesteticaysalud.siap.miami/`) siguiendo la
metodología vigente de este proyecto: inspeccionar la pantalla real antes de clonar, nunca
confiar solo en el documento.

Resultado de la inspección en vivo:

- **Menú "Sucursal"**: agenda, insumos, caja, sala de espera, caller screen. Ningún concepto de
  agrupación.
- **Administración → Agenda y turnos → Sucursales y consultorios**: 4 sedes, cada una con sus
  propios datos de contacto y consultorios. Ninguna columna ni pantalla de "grupo de sucursales"
  ni de permisos por grupo.
- **Menú "Informes"**: un catálogo fijo de ~70 reportes predefinidos agrupados por categoría
  (Agenda, Análisis, Caja, Clientes, Producción, etc.), con la posibilidad de marcar algunos como
  favoritos. Ninguna opción de crear, armar campos y agrupaciones, guardar o compartir un reporte
  propio.
- Ninguna pantalla de la aplicación (se revisó también "Administración" completo, 53
  configuraciones) ofrece un panel consolidado multi-sucursal: cada reporte y cada pantalla
  filtra por una sucursal a la vez.

Los tres son los únicos casos de la cola priorizada (`ORG-08`, `ORG-10`, `REP-12`) que no se
construyeron todavía; el resto de la deuda pendiente ya tiene su propio ADR o sigue abierta por
otro motivo.

## Decisión

**Los tres quedan fuera de alcance mientras el objetivo sea el clon 1:1 de SIAP.** No se
construye código para ninguno. No es una omisión por falta de tiempo: es que construirlos
violaría la regla explícita de "no agregar nada que SIAP no tiene".

Se mantiene la redacción del requisito en el análisis funcional (no se borra el documento
fuente), pero en `docs/cobertura-requisitos.md` pasan de 🔴 ("no existe") a ⚪ ("diferido por
decisión de producto, cerrado") — mismo tratamiento que `INT-01`/`INT-03`/`INT-07` (`ADR-016`,
`ADR-017`, `ADR-022`).

## Cuándo revisar esto

Cuando el proyecto deje la etapa de clon 1:1 y empiece a agregar funcionalidad nueva que SIAP no
tiene (la fase explícitamente posterior al cierre del 101% de requisitos). Ahí los tres vuelven a
evaluarse como features nuevas, con su propio análisis de valor — no como deuda de clonado.

## Consecuencias

**Se gana**: no se invierte tiempo en construir pantallas que el sistema de referencia no tiene,
y la cobertura documentada queda alineada con la regla real del proyecto en vez de perseguir un
ítem del análisis funcional que nunca va a tener un equivalente para comparar.

**Se pierde / queda pendiente**: si en algún momento un negocio real pide agrupar sucursales, ver
un consolidado multi-sucursal o armar reportes propios, hoy no hay nada construido — hay que
empezar desde cero, sin el antecedente de SIAP para guiarse.
