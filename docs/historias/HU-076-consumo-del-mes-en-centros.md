# HU-076 · Consumo del mes en el listado de centros

| Campo         | Valor          |
| ------------- | -------------- |
| **Módulo**    | PLT (HU-005.1) |
| **Prioridad** | Must           |
| **Estado**    | lista          |

## Propósito

Cierra lo que había quedado pendiente de `HU-005.1`: el listado de centros de la consola muestra
nombre, plan, estado y último acceso, pero no "consumo del mes" — el escenario no dice contra qué
métrica medirlo, y la propia historia lo dejó anotado como supuesto pendiente en vez de inventar
una definición. Esta historia resuelve esa ambigüedad reutilizando lo que ya existe, sin agregar
una métrica nueva.

## Gherkin (de `HU-005.1`, ya escrito, ahora completo)

```gherkin
Escenario: listado de centros
  Dado que hay centros cargados
  Cuando el superadmin abre «Centros»
  Entonces ve nombre, plan, estado, último acceso y consumo del mes
  Y puede ordenar por facturación o por último acceso
```

## Qué se construyó

- `listarCentros` ahora trae, para cada centro de la página pedida, el mismo `usageWithLimits`
  que ya calcula `billing` (`HU-016`) para la pantalla de facturación del propio negocio: usuarios
  activos, sucursales, pacientes, almacenamiento y mensajes del mes — cada uno con el tope de su
  plan si tiene uno asignado.
- No es una consulta cruzada nueva: por cada fila de la página (como máximo 200, por la paginación
  que ya tenía `HU-005.1`), se llama a `usageWithLimits({tenantId})` de `@aurea/module-billing`,
  la misma puerta pública que ya usa el propio negocio. Nada de esto duplica la definición de
  "consumo" en dos lugares.

## Supuestos (regla 2 de `AGENTS.md`)

- **"Consumo del mes" son las cinco métricas que ya mide `billing.usage`, no una elegida entre
  ellas.** La propia historia, al anotar esto como pendiente, ya había dejado planteada esta
  opción ("¿mensajes? ¿pacientes? ¿las cinco a la vez, como el límite de un plan?"). Elegir una
  sola hubiera sido inventar un recorte que el escenario no pide; mostrar las cinco es,
  literalmente, lo mismo que ya ve el negocio en su propia pantalla de plan y consumo — ninguna
  definición nueva, ningún campo que no exista.
- **No se optimiza con una consulta cruzada-tenant de una sola pasada.** El resumen del negocio
  (`HU-005.2`) sí usa SQL directo contra tablas de plataforma porque sus números son agregados de
  toda la base. Acá cada fila necesita el consumo de **ese** negocio puntual, que ya es
  exactamente lo que `billing.usage` calcula — llamarlo por fila reutiliza la lógica en vez de
  reimplementarla, y el volumen (una pantalla paginada de superadmin, no un endpoint de alto
  tráfico) no justifica la complejidad de una consulta agregada a mano.

## Cómo verificar

1. Crear dos negocios, uno con plan asignado y otro sin plan.
2. Generarle algún consumo a cada uno (pacientes, mensajes).
3. `GET /v1/platform/tenants` → cada fila trae su `usage`, con el tope del plan cuando lo tiene,
   y sin tope (`limit: null`) cuando no.
4. El número coincide exactamente con lo que devuelve `GET /v1/billing/usage` para ese mismo
   negocio (misma función, mismo resultado).

## Criterios de aceptación

- El listado de centros nunca muestra un número de consumo que no sea, literalmente, el de
  `billing.usage`/`usageWithLimits` para ese negocio.
- Sigue ordenable por facturación o último acceso, sin que el agregado de consumo lo rompa.

## Fuera de alcance

- Cambiar la definición de "consumo" o agregar una métrica que `billing` no calcule hoy.
- Optimizar el agregado con una sola consulta cruzada si el volumen de centros creciera lo
  suficiente para justificarlo — medir antes de optimizar.
