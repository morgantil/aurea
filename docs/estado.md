# Estado del proyecto

> Único tablero. Se actualiza en cada commit que avance trabajo.
> Si algo no está acá, no está pasando.

**Última actualización**: 2026-11-19

## Dónde estamos

| Campo                 | Valor                                                         |
| --------------------- | ------------------------------------------------------------- |
| Fase                  | **0 — fundación en curso**: monorepo e infraestructura listos |
| Repositorio de código | ✅ https://github.com/morgantil/aurea (privado, rama `main`)  |
| Entorno local         | ✅ `pnpm infra:up` levanta Postgres 17, MinIO y Mailpit       |
| Último hito           | **paso 0.1 completo** — `pnpm verify` en verde                |

## Qué está listo

| Artefacto                                    | Estado                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Relevamiento del sistema actual              | ✅ 10 documentos + 53 capturas                                                      |
| Análisis funcional v1.0                      | ✅ **Completo** — 243 requisitos de módulo + 14 reglas transversales (257 entradas) |
| Manual de arquitectura v1.0                  | ✅ 13 secciones + anexo — pendiente revisión de Pablo                               |
| Modelo UX/UI                                 | ✅ 11 páginas, 22 módulos                                                           |
| Flujo de codificación (49 pasos)             | ✅ completo                                                                         |
| Presentación para ARBET                      | ✅ 16 slides                                                                        |
| Protocolo de trabajo y plantilla de historia | ✅                                                                                  |
| Cumplimiento legal                           | ✅ `docs/cumplimiento.md` — **requiere validación de abogado**                      |
| Seguridad y modelo de amenazas               | ✅ `docs/seguridad.md` — 7 amenazas, controles por capa, respuesta a incidentes     |
| Decisiones registradas (ADR)                 | ✅ ADR-001 multi-tenencia · ADR-002 dinero inmutable · ADR-003 IA orquesta          |

## En curso

| Quién | Qué | Desde |
| ----- | --- | ----- |
| —     | —   | —     |

## Bloqueos

Ninguno. El repositorio existe y el primer commit está publicado.

## Riesgos asumidos

Decisiones tomadas: **no se frena el proyecto por estos puntos**. Quedan registrados para que, si
aparecen, se sepa que fueron una elección y no un olvido.

| Riesgo                                                     | Qué se asume                                                                                               | Cuándo se revisa                        |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Propiedad intelectual del código sin definir               | se avanza sin contrato de titularidad; si el cliente reclama autoría, el conflicto es más caro de resolver | antes de vender a un segundo cliente    |
| Validación legal pendiente (6 puntos en `cumplimiento.md`) | se construye con datos ficticios y adaptadores simulados; no se opera con datos reales hasta validar       | antes del primer cliente real           |
| Manual de arquitectura sin revisión de Pablo               | se toma como propuesta vigente y se corrige sobre la marcha con ADR                                        | en la primera revisión técnica conjunta |
| Rama `main` sin protección                                 | repos privados requieren GitHub Pro para proteger ramas; se compensa con PR y disciplina                   | al sumar a Pablo como colaborador       |

## Próximos pasos

1. **Ejecutar el paso 0.1 del flujo**: monorepo, herramientas, CI y servicios locales.
2. Escribir las historias del primer hito (H0) a partir de los requisitos de `PLT`, `IAM`, `ORG` y
   `AUD`.
3. Construir H0 hasta tener un negocio creado con sucursales, usuarios y auditoría.
