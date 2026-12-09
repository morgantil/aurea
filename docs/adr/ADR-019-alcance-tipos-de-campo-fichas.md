# ADR-019 · Alcance de los tipos de campo nuevos en fichas: firma y calculado ahora, archivo e imagen después (REG-02)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`REG-02` pide cuatro tipos de campo que las fichas clínicas todavía no tienen: archivo, imagen,
firma y campo calculado. El dueño del producto pidió explícitamente empezar por "lo más sencillo
y más económico, después agregamos más" — había que traducir eso a cuáles construir primero.

## Decisión

**Ahora: firma y campo calculado. Después: archivo e imagen.**

La diferencia de costo entre los dos grupos no es de esfuerzo de código, es de **infraestructura
nueva**:

- **Firma**: `records` ya tiene captura de trazo de firma para congelar una ficha completa
  (`sign`). Un campo de tipo "firma" dentro de una ficha reutiliza exactamente ese mecanismo
  (el trazo se guarda igual, solo que atado a un campo en vez de a la ficha entera) — no hace
  falta ninguna pieza nueva. Sigue sin tener validez legal de firma electrónica, es evidencia
  visual dentro de la ficha, igual que la firma de cierre.
- **Campo calculado**: una fórmula simple sobre otros campos numéricos de la misma ficha (ej. IMC
  a partir de peso y altura). Es lógica pura sobre datos que ya están en la ficha al momento de
  calcularlo — no necesita ningún servicio externo ni almacenamiento nuevo.
- **Archivo e imagen**: los dos necesitan subir un binario a algún lado y guardar su referencia.
  Hoy no hay ningún proveedor de almacenamiento de archivos elegido en todo el proyecto (ni local
  ni en la nube) — **elegir ese proveedor es una decisión aparte**, no algo que se pueda inventar
  dentro de esta decisión. Hasta que se eligiera, cualquier implementación de archivo/imagen
  sería un supuesto no pedido por nadie, violando la regla de no inventar requisitos.

## Cuándo revisar esto

Cuando haga falta archivo o imagen de verdad (por ejemplo, alguien pide subir un estudio en PDF a
una ficha), se abre esa decisión aparte: qué proveedor de almacenamiento usar (local en disco,
algo tipo S3, u otro ya elegido para otra cosa del proyecto si existe) — recién ahí se construye,
detrás de un puerto propio como ya manda `AGENTS.md` para proveedores externos.

## Consecuencias

**Se gana**: `REG-02` avanza de inmediato con las dos piezas que no tienen ninguna decisión
pendiente debajo, sin esperar a elegir un proveedor de almacenamiento.

**Se pierde / queda pendiente**: `REG-02` sigue parcial — archivo e imagen quedan documentados en
`pendientes.md` como bloqueados por la elección de proveedor, no como deuda silenciosa.
