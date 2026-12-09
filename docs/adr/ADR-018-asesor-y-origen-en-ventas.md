# ADR-018 · Agregar asesor y origen a las ventas (REP-06)

**Estado**: aceptado · Diciembre 2026
**Decisores**: dueño del producto, confirmado explícitamente en conversación

## Contexto

`REP-06` pide poder analizar las ventas por "quién vendió" y "de dónde vino el cliente". Ninguno
de los dos datos se registra hoy en `sales.sale`: el reporte de ventas no puede filtrar ni
agrupar por ellos porque la información no existe en ningún lado, no es solo falta de un
reporte.

## Decisión

**Se agregan los dos campos.**

- **Asesor**: quien hizo la venta — una referencia a un usuario del negocio (`iam.user`), no un
  texto libre. Si no se indica, la venta queda sin asesor asignado (no se inventa un valor por
  "vendedor por defecto").
- **Origen**: de dónde vino el cliente para esa venta — un conjunto cerrado de valores (ej.
  "redes", "referido", "web", "local", "otro"), no texto libre, para que el reporte pueda agrupar
  sin normalizar strings a mano. El catálogo exacto de valores lo define la historia que lo
  implemente, contra lo que ya use `crm`/`engagement` si existe algo parecido (por ejemplo, si
  ya hay un concepto de "canal de origen" para clientes, se reutiliza en vez de inventar uno
  nuevo para ventas).
- Ambos campos son opcionales al crear la venta (no bloquean el flujo de venta existente) — el
  reporte de `REP-06` simplemente no puede agrupar lo que no se indicó, igual que ya pasa con
  otros campos opcionales del sistema.

## Cuándo revisar esto

Si en la práctica el asesor casi siempre es quien está logueado haciendo la venta, se podría
evaluar completarlo por defecto con el usuario actual (editable) — eso es un cambio de UX, no de
este ADR, y se decide cuando haya uso real para medir contra.

## Consecuencias

**Se gana**: `REP-06` deja de estar bloqueado por falta de dato — el reporte de ventas puede
filtrar y agrupar por vendedor y por canal.

**Se pierde / queda pendiente**: ventas históricas (anteriores a esta historia) quedan sin
asesor ni origen — no se inventan retroactivamente.
