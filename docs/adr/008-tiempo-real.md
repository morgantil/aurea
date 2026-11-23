# ADR-008 · Tiempo real con SSE y LISTEN/NOTIFY

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET
**Prueba de concepto**: `tools/spikes/sse` · dos instancias, 2.000 conexiones

## La pregunta

La agenda, la sala de espera y la pantalla de llamado necesitan que un cambio llegue a todos los
clientes conectados **en segundos**, sin importar a qué instancia de la API estén conectados. El
manual propone SSE con `LISTEN/NOTIFY` de Postgres. Había que medirlo.

La pregunta concreta: **¿el aviso llega a las otras instancias sin coordinación entre ellas?**

## Montaje

| Elemento           | Valor                                                                |
| ------------------ | -------------------------------------------------------------------- |
| Instancias         | 2 servidores Fastify en puertos 4101 y 4102                          |
| Reparto de eventos | `LISTEN aurea_events` en cada instancia, `pg_notify` desde el emisor |
| Canales            | `negocio:sucursal` — cada conexión se suscribe a uno                 |
| Conexiones         | **2.000** (1.000 por instancia)                                      |
| Eventos            | 40, espaciados 25 ms                                                 |
| Reenvío            | historial en memoria de 500 eventos por canal + `Last-Event-ID`      |
| Heartbeat          | comentario SSE cada 15 s                                             |

## Resultados

| Métrica                        | Valor                                         |
| ------------------------------ | --------------------------------------------- |
| Apertura de 2.000 conexiones   | **2,9 s**                                     |
| Conexiones por instancia       | 1.000 / 1.000                                 |
| Entregas recibidas             | 4.000 (40 eventos × 100 conexiones del canal) |
| **Latencia p50**               | **7 ms**                                      |
| **Latencia p95**               | **17 ms**                                     |
| **Latencia p99**               | **24 ms**                                     |
| Máxima                         | 26 ms                                         |
| Memoria por instancia          | 63 MB → 66 MB con 1.000 conexiones            |
| Costo por conexión             | **≈ 7 KB**                                    |
| Reconexión con `Last-Event-ID` | ✅ recibe lo perdido y el evento nuevo        |

**El objetivo era "pocos segundos". Se obtuvo un p95 de 17 ms**: dos órdenes de magnitud de margen.

## Lo que esto demuestra

1. **No hacen falta sesiones pegajosas.** El evento se origina en la base, no en una instancia: las
   dos lo reciben por igual. Un cliente puede reconectarse a cualquier nodo.
2. **El costo por conexión es bajo** (≈7 KB). Diez mil conexiones en un nodo serían unos 70 MB.
3. **La reconexión funciona**: con `Last-Event-ID` el cliente retoma sin perder el hilo.

## Errores de método que se corrigieron

**La primera medición dio p50 de 3.860 ms.** Era falsa: la latencia se calculaba al final del
experimento en lugar de al recibir cada evento. Corregido tomando la marca de tiempo en el momento
de la llegada, el mismo escenario dio **7 ms**. Se documenta porque un número así de malo habría
descartado una tecnología que funciona.

**La distribución de conexiones colapsó los canales.** Con `negocio = índice % 20` y
`sucursal = índice % 4`, las 100 conexiones de cada negocio cayeron todas en la misma sucursal. La
prueba de reparto entre canales quedó débil: sirvió para medir volumen, no para probar filtrado por
sucursal. Queda anotado para la prueba del módulo real.

## Reglas que se derivan (obligatorias)

1. **El evento es un aviso, no la verdad.** `NOTIFY` es "disparar y olvidar": si el cliente está
   desconectado, el evento no existe para él. La fuente de verdad es la tabla de eventos; SSE solo
   avisa que algo cambió.
2. **Payload chico.** `NOTIFY` tiene un límite de 8.000 bytes. Se envían identificadores y tipo, no
   el objeto completo: el cliente vuelve a consultar si necesita el detalle.
3. **El reenvío real va contra la base, no contra la memoria.** El historial en memoria es una
   optimización para cortes cortos; un cliente que vuelve a los diez minutos debe poder pedir los
   eventos desde la tabla.
4. **Un solo `LISTEN` por instancia**, no uno por conexión. El fan-out es en memoria.
5. **Heartbeat cada 15 s.** Sin eso, un proxy intermedio corta la conexión por inactividad.
6. **Límite de conexiones por nodo** configurado y monitoreado: es el recurso que se agota.

## Límites conocidos

| Límite                           | Consecuencia                                                         |
| -------------------------------- | -------------------------------------------------------------------- |
| Prueba en una sola máquina       | el costo de red real entre nodos no se midió                         |
| 2.000 conexiones                 | a 10.000 hay que repetir con el límite de descriptores ajustado      |
| Sin autenticación en el endpoint | en producción el SSE pasa por el mismo control de sesión y permisos  |
| Un canal por negocio y sucursal  | muchas sucursales implican más fan-out en memoria; acotado y medible |
| Sin prueba de caída de instancia | falta verificar que los clientes reconectan solos al nodo sano       |

## Consecuencias

**Se gana**: sala de espera y agenda en vivo sin sondeo, sin websockets, sin sesiones pegajosas, y
con una latencia que el usuario no percibe.

**Se asume**: si la base cae, el tiempo real se detiene aunque la API siga viva. Es coherente: sin
base no hay novedad que anunciar.

**Obligaciones para el módulo de tiempo real**: el evento se escribe en la tabla **y** se emite el
`NOTIFY` en la misma transacción; el cliente reconecta con `Last-Event-ID`; el servidor nunca
depende de su memoria para garantizar entrega.

## Reproducir

```bash
# dos instancias
PORT=4101 node tools/spikes/sse/server.mjs &
PORT=4102 node tools/spikes/sse/server.mjs &

node tools/spikes/sse/load.mjs 2000 40
```
