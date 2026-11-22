# Plantilla de historia de usuario

> Copiar este archivo a `docs/historias/HU-<número>-<slug>.md` y completar.
> Una historia que no entra en tres días de trabajo es una épica: se parte.

## Identificación

| Campo      | Valor                                                           |
| ---------- | --------------------------------------------------------------- |
| ID         | `HU-000`                                                        |
| Título     |                                                                 |
| Estado     | `borrador` · `lista` · `en curso` · `en revisión` · `terminada` |
| Prioridad  | `Must` · `Should` · `Could`                                     |
| Dueño      |                                                                 |
| Rama       | `hu/000-slug`                                                   |
| Estimación | días                                                            |

## La historia

**Como** <rol>
**quiero** <acción concreta>
**para** <resultado de negocio que obtiene>

## Por qué ahora

Qué se desbloquea al terminarla y qué pasa si se posterga. Una o dos frases.

## Requisitos que satisface

IDs del análisis funcional. Si el requisito todavía no está escrito, se indica el módulo.

- `XXX-00` — …

## Permisos involucrados

| Acción | Permiso | Alcance |
| ------ | ------- | ------- |
|        |         |         |

## Criterios de aceptación

Numerados, en formato **Dado / Cuando / Entonces**. Cada uno es una prueba automatizada.

**CA-01**

- **Dado** …
- **Cuando** …
- **Entonces** …

**CA-02**

- **Dado** …
- **Cuando** …
- **Entonces** …

## Casos borde

Los que se nos ocurren **antes** de construir, no después.

- [ ] Dato duplicado
- [ ] Campo obligatorio vacío
- [ ] Permiso insuficiente
- [ ] Otro negocio intentando acceder (aislamiento)
- [ ] Operación repetida (idempotencia)
- [ ] Otro: …

## Datos de prueba

Qué hay que tener cargado para verificarla, y cómo se genera.

## Fuera de alcance

Lo que esta historia **no** hace, para que no crezca.

## QA manual

Pasos para verificarla a mano, sobre el entorno local, con el resultado esperado en cada uno.

1. …
2. …

## Notas y decisiones

Supuestos tomados, dudas abiertas, enlaces a ADR.

## Definición de terminado

- [ ] Criterios de aceptación automatizados y en verde
- [ ] Pruebas de permiso y aislamiento, si toca datos de negocio
- [ ] Eventos y permisos documentados
- [ ] `estado.md` actualizado
- [ ] `pendientes.md` actualizado con lo que quedó abierto
- [ ] QA manual ejecutado y registrado
