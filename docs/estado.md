# Estado del proyecto

> Único tablero. Se actualiza en cada commit que avance trabajo.
> Si algo no está acá, no está pasando.

**Última actualización**: 2026-11-22

## Dónde estamos

| Campo                 | Valor                                                               |
| --------------------- | ------------------------------------------------------------------- |
| Fase                  | **0 — fundación en curso**: kernel, base de datos y plataforma      |
| Repositorio de código | ✅ https://github.com/morgantil/aurea (privado, rama `main`)        |
| Entorno local         | ✅ `pnpm infra:up` levanta Postgres 17, MinIO y Mailpit             |
| Último hito           | **paso 0.7 completo** — identidad, sesiones y permisos por sucursal |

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
| Decisiones registradas (ADR)                 | ✅ **ADR-001 a 008** — 4 fundacionales + 4 con medición                             |
| Pruebas de concepto (paso 0.2)               | ✅ **4 de 4**: RLS con pooler · formularios · tiempo real · agenda UI               |
| Kernel técnico (paso 0.3)                    | ✅ dinero, prorrateo, IDs, contexto, módulos, eventos, idempotencia — **92,8 %**    |
| Base de datos y multi-tenencia (paso 0.4)    | ✅ RLS forzada, outbox, `check-rls` y **16 verificaciones de aislamiento**          |
| Plataforma (paso 0.5)                        | ✅ alta de negocio por API, estados, módulos, flags y resolución por host           |
| Organización (paso 0.6)                      | ✅ entidades legales, sucursales, configuración en cascada y terminología           |

## En curso

| Quién | Qué | Desde |
| ----- | --- | ----- |
| —     | —   | —     |

## Bloqueos

Ninguno. El repositorio existe, la infraestructura levanta y las pruebas están en verde.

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

1. **Paso 0.6: organización** — entidades legales, sucursales y configuración en cascada.
2. Paso 0.7: identidad y acceso (reemplaza el token de operador por identidad real).
3. Pasos 0.8 a 0.13 hasta el hito H0: negocio operable en 15 minutos.
