# ADR-005 · Grilla de agenda por recurso

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET
**Prueba de concepto**: `apps/web/spikes/agenda` · prototipo aislado, fuera del build de producción

## La pregunta

La agenda es la pantalla que más se usa y la que más discute con el usuario: columnas por recurso,
turnos que se arrastran, y 300 turnos en un día con 30 recursos. ¿Se construye a mano o se compra un
calendario comercial?

## Qué se construyó

| Elemento       | Detalle                                           |
| -------------- | ------------------------------------------------- |
| Stack          | React + Vite + `@dnd-kit/core`                    |
| Recursos       | 30 columnas                                       |
| Turnos         | 300 por día, duraciones de 30 y 60 minutos        |
| Franjas        | 15 minutos, de 08:00 a 20:00 (48 por día)         |
| Vistas         | día (grilla por recurso) y semana (7 columnas)    |
| Virtualización | solo se montan las franjas visibles más un margen |
| Arrastre       | mueve el turno en tiempo y de recurso             |

## Mediciones

| Métrica                             | Valor                                  |
| ----------------------------------- | -------------------------------------- |
| **Paquete (gzip)**                  | **82,43 kB** (261,61 kB sin comprimir) |
| Render inicial, escritorio 1440×900 | **280 ms**                             |
| Primer pintado, escritorio          | 351 ms                                 |
| Render inicial, móvil 390×844       | 654 ms                                 |
| Nodos del DOM                       | **536**, constante al desplazar        |
| Turnos montados                     | **134 de 300** (virtualización)        |
| Franjas montadas                    | 19 al inicio, 26 al desplazar          |
| **Arrastre**                        | **58 fps**, cuadro más largo 34 ms     |
| Cambio a vista semana               | 19 ms                                  |
| Volver a vista día                  | 64 ms                                  |

## Lectura de los números

**La virtualización funciona y es lo que sostiene todo.** Con 30 columnas y 300 turnos, el DOM se
mantiene en 536 nodos sin importar dónde estés en el día. Sin eso, el árbol crece con cada recurso y
la pantalla se vuelve lenta en el momento más incómodo: a las 10 de la mañana.

**El arrastre va a 58 fps** con el peor cuadro en 34 ms. Es fluido: se percibe como continuo.

**El paquete de 82 kB comprimido es aceptable**, aunque incluye React completo. Con división de
código en la aplicación real debería bajar.

## Dos defectos que la prueba encontró

**1. La grilla no tenía desplazamiento vertical.** El contenedor crecía con el contenido, así que
solo existían las primeras 19 franjas: después de las 13:00 la agenda era inalcanzable. Lo detecté
porque la medición mostraba `clientHeight` de 1445 px con contenido de 2161 px. Corregido con altura
fija y desplazamiento propio.

**2. La primera versión medía una pantalla truncada.** Al no haber desplazamiento, la cifra de
"134 turnos montados" describía una vista incompleta, no la agenda real. Se rehizo la medición
después de corregir.

## Comparación con alternativas

| Opción                                                       | Licencia y costo                                                | Vistas por recurso                  | Veredicto                                                         |
| ------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------- |
| **Grilla propia**                                            | MIT (dependencias)                                              | sí, a medida                        | **elegida**                                                       |
| FullCalendar Premium                                         | **desde US$ 480** para 1–10 desarrolladores, renovación al 50 % | sí (Timeline y Vertical Resource)   | buena, pero la vista de recursos es de pago                       |
| FullCalendar Standard                                        | MIT, gratis                                                     | **no** incluye timeline ni recursos | descartada: no sirve para esto                                    |
| [ilamy-calendar](https://github.com/kcsujeet/ilamy-calendar) | MIT                                                             | sí, horizontales y verticales       | **evaluar como base** si falta tiempo                             |
| Bryntum Scheduler Pro                                        | comercial, cotización por desarrollador                         | sí, muy completo                    | no verificado el precio; se evalúa solo si la grilla propia falla |

**El punto crítico de FullCalendar es la licencia, no el precio.** Si ARBET entrega el producto a
clientes que pueden editar el código, cada cliente necesita su propia licencia; la alternativa es la
licencia OEM, de precio a convenir. Para un producto que se vende a muchas clínicas, eso convierte
US$ 480 en un costo por cliente o en una negociación.

## Decisión

**Se construye la grilla propia.** Las razones, en orden:

1. **La interacción es específica del producto**: elegir recurso y horario respetando conflictos,
   duraciones variables y reglas de sobrecupo. Eso se escribe igual, con o sin componente comercial.
2. **La licencia comercial complica la venta** a múltiples clientes.
3. **El rendimiento medido alcanza** con margen: 280 ms de render y 58 fps de arrastre.
4. **El paquete queda bajo control**: 82 kB es el techo, no el piso.

Se deja **ilamy-calendar** como plan B concreto: es MIT, ya tiene vistas por recurso y arrastre. Si
la grilla propia se desvía del presupuesto, se cambia sin drama.

## Reglas que se derivan (obligatorias)

1. **Virtualización no opcional.** Sin ella, 30 recursos degradan la pantalla.
2. **El arrastre nunca decide solo.** Al soltar, el servidor valida el conflicto y puede rechazar:
   la pantalla no es la fuente de verdad.
3. **El móvil necesita otra vista.** Ver riesgos.
4. **La grilla es un componente de presentación**: no calcula disponibilidad ni costos; recibe
   turnos y devuelve intención de movimiento.

## Riesgos

**El móvil es el riesgo grande.** A 390 px de ancho entran **2,5 de 30 columnas**. Una grilla de 30
recursos en un teléfono no es una grilla: es una tortura. La vista móvil debe ser otra cosa —agenda
del día por profesional, o lista— y no está diseñada todavía. Queda anotado como pendiente del
módulo `AGE`.

**Otros riesgos**: el prototipo no mide con turnos solapados por recurso (el modelo lo impide, pero
la vista tiene que mostrarlo); no mide accesibilidad por teclado; y la vista de semana es un resumen,
no la semana operativa.

## Reproducir

```bash
pnpm --filter @aurea/spike-agenda build     # tamaño del paquete
pnpm --filter @aurea/spike-agenda preview   # http://localhost:4173
```
