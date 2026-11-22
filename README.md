# AUREA

Plataforma SaaS multi-negocio y multi-sucursal. Núcleo agnóstico del rubro, con packs por vertical
(el primero: estética).

> **Estado**: semilla documental. Todavía no hay código. El esqueleto técnico se crea en el paso
> 0.1 del flujo de codificación, y esta carpeta es su base.

## Empezá por acá

1. **`AGENTS.md`** — las reglas que no se negocian. Lo primero que lee cualquier agente de IA y
   cualquier persona nueva.
2. **`docs/contexto.md`** — qué es el producto y para quién.
3. **`docs/estado.md`** — dónde estamos hoy y qué está bloqueado.
4. **`docs/pendientes.md`** — lo que falta y las trampas conocidas.

## Estructura

```
AGENTS.md                    reglas permanentes y protocolo de trabajo
CLAUDE.md                    puntero a AGENTS.md para Claude Code
docs/
  contexto.md                qué es el producto y por qué
  estado.md                  tablero: fase, avance y bloqueos
  pendientes.md              append-only
  mejoras.md                 append-only
  plantilla-historia.md      formato obligatorio de historia
  historias/                 una historia por archivo + índice
  decisiones/                un ADR por decisión (a crear)
  source/                    documentos fuente: análisis funcional, arquitectura, UX
```

## Cómo se trabaja

Resumen; el detalle está en `AGENTS.md`.

1. `git pull --rebase` antes de tocar nada.
2. Leer `estado.md` y la historia asignada.
3. Rama `hu/<id>-<slug>`, un cambio por historia.
4. Pruebas primero, después la implementación.
5. En el mismo commit: código + historia + estado + pendientes.
6. `git pull --rebase` otra vez y push.

## Documentos fuente

Los tres documentos que definen el producto viven en `docs/source/`:

| Documento                   | Define                                      |
| --------------------------- | ------------------------------------------- |
| Análisis funcional v1.0     | qué hace el sistema (243 requisitos con ID) |
| Manual de arquitectura v1.0 | cómo se construye                           |
| Modelo UX/UI v1.0           | cómo se ve y se navega                      |

El flujo de codificación (49 pasos) es la guía de ejecución y vive junto a ellos.
