# Puesta en marcha del repositorio

Checklist para el día que se cree el repo de código. Es el paso 0.0 y 0.1 del flujo de
codificación, con los documentos de este repositorio ya integrados.

> **Antes de empezar**: propiedad intelectual del código definida por escrito y validación legal de
> `docs/cumplimiento.md` al menos iniciada. Sin eso, no se escribe la primera línea.

---

## 1. Crear el repositorio

```bash
git init -b main aurea
cd aurea
mkdir -p docs/source docs/adr docs/specs docs/runbooks
```

Repositorio privado en GitHub. `main` protegida: sin push directo, PR obligatorio, verificación en
verde para mergear.

## 2. Copiar los documentos fuente

Desde el workspace del proyecto (`ARBET EYC/aurea`):

```bash
cp docs/source/*.md            aurea/docs/source/
cp docs/source/*.pdf           aurea/docs/source/
cp docs/contexto.md            aurea/docs/
cp docs/estado.md              aurea/docs/
cp docs/pendientes.md          aurea/docs/
cp docs/mejoras.md             aurea/docs/
cp docs/cumplimiento.md        aurea/docs/
cp docs/seguridad.md           aurea/docs/
cp docs/plantilla-historia.md  aurea/docs/
cp -r docs/historias           aurea/docs/
cp -r docs/decisiones          aurea/docs/
cp AGENTS.md CLAUDE.md README.md aurea/
mkdir -p aurea/.github && cp .github/pull_request_template.md aurea/.github/
```

> `docs/source/` es de **solo lectura** para el agente: contiene la verdad funcional y técnica. Se
> actualiza en el workspace del proyecto y se copia, nunca se edita en el repo de código.

## 3. Verificar que el agente lee las reglas

Abrir el agente de código en la raíz del repo y pedirle:

> "Leé `AGENTS.md` y decime en una línea cómo arranca una sesión de trabajo."

Si no nombra el `pull`, el estado y la historia, el archivo no se está leyendo: revisar el nombre y
la ubicación.

## 4. Ejecutar el paso 0.1

Seguir el prompt del flujo de codificación. Al terminar:

- [ ] `pnpm infra:up` levanta PostgreSQL, MinIO y Mailpit
- [ ] `pnpm verify` pasa en verde sobre el esqueleto
- [ ] `dependency-cruiser` falla con un ejemplo de violación (prueba intencional)
- [ ] `check-rls` existe y falla si una tabla no cumple
- [ ] `docs/estado.md` refleja el avance

## 5. Primer commit y primer PR

El primer commit es el de la documentación. El primer PR es el del paso 0.1, y se usa la plantilla
para verificar que el circuito completo funciona desde el inicio.

---

## Orden de los primeros hitos

| Hito | Qué deja funcionando                                             | Requisitos que cubre              |
| ---- | ---------------------------------------------------------------- | --------------------------------- |
| H0   | monorepo, base con aislamiento, identidad, auditoría, instalador | `PLT`, `IAM`, `ORG`, `AUD`        |
| H1   | una sucursal operable: pacientes, catálogo, agenda               | `CLI`, `CAT`, `AGE`               |
| H2   | **cerrar la caja sin planillas** — primer punto vendible         | `VTA`, `PLN`, `FIN`               |
| H3   | cobros online, fiscal, consentimientos, portal                   | `COB`, `REG`, `DOC`, `POR`        |
| H4   | rentabilidad, segmentos, automatizaciones, copiloto              | `RET`, `CMS`, `COM`, `REP`, `CPL` |
| H5   | inventario, personal ampliado, API, app móvil                    | `INV`, `RRH`, `INT`               |

**Decisión comercial importante**: H2 es el primer momento en que se puede cobrar por el producto.
No esperar a H5 para salir a vender.

---

## Lo que no se hace en el arranque

- No se crea infraestructura en la nube (paso 11.2 es opcional y posterior).
- No se conectan credenciales reales de ARCA ni de WhatsApp: usan adaptadores simulados.
- No se optimiza nada antes de medir.
- No se agregan dependencias sin justificarlas en el PR.
