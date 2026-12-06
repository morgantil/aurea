# HU-078 · Importación de clientes desde archivo

| Campo         | Valor                 |
| ------------- | --------------------- |
| **Módulo**    | integrations (INT-04) |
| **Prioridad** | Should                |
| **Estado**    | lista                 |

## Propósito

Tercera y última de las tres piezas sueltas retomadas tras el cierre de la épica `RET`. Construye
`INT-04`: importación desde archivo con previsualización, validación y simulación antes de
aplicar — y, sobre todo, su criterio de aceptación: una importación con errores no deja datos
parciales.

## INT-04 — Importación de datos (Should)

```gherkin
Escenario: se previsualiza antes de aplicar
  Dado un archivo CSV con clientes
  Cuando se pide la previsualización
  Entonces se ve, fila por fila, qué se va a crear y qué error tiene cada una — sin escribir nada

Escenario: una importación con errores no deja datos parciales
  Dado un archivo con una fila inválida entre varias válidas
  Cuando se pide aplicarlo
  Entonces no se crea ningún cliente — ni los de las filas válidas
```

## Qué se construyó

- **Se eligió clientes (`crm.patient`) como la entidad a importar.** El análisis funcional no
  dice qué importar — es la entidad que de verdad hace falta migrar al pasarse a AUREA (ver
  supuestos).
- `POST /v1/integrations/imports/patients/preview`: recibe el CSV crudo, lo parsea y valida fila
  por fila con las mismas reglas que ya usa el alta manual de un cliente (`assertPatientInput` de
  `crm`, reutilizada, no reinventada) — nunca escribe nada. Devuelve cada fila con sus datos y sus
  errores, más los totales.
- `POST /v1/integrations/imports/patients/apply`: **valida el archivo completo antes de escribir
  una sola fila.** Si una sola fila tiene un error, se rechaza la importación entera (400, con el
  detalle de cada error) y no se crea ningún cliente, ni los de las filas válidas. Si todas las
  filas son válidas, se verifica una sola vez el límite de clientes del plan para todo el lote
  (`assertCanAdd(..., "patients", cantidad)`) y se insertan todas dentro de **una sola
  transacción** — si algo inesperado fallara a mitad de camino, la base revierte todo.

## Supuestos (regla 2 de `AGENTS.md`)

- **La entidad es clientes, no otra cosa.** Entre las candidatas razonables (clientes, catálogo
  de servicios, turnos históricos), clientes es la que de verdad bloquea a un negocio que recién
  se pasa a AUREA — sin sus clientes cargados, no puede operar. Importar otra entidad es una
  historia aparte si se pide.
- **La importación crea, no actualiza.** No busca coincidencias con clientes existentes ni
  decide si una fila es "la misma persona" — eso es exactamente lo que ya hace, a propósito,
  el alta manual (`createPatient`, que "no bloquea por duplicados": devuelve candidatos y deja
  que la persona decida). Mezclar eso con una importación masiva sería una historia de
  conciliación de datos mucho más grande que lo que pide `INT-04`.
- **El formato es CSV con cabecera por nombre de columna** (`fullName`, `document`, `email`,
  `phone`, `birthDate`), no por posición — más tolerante a que alguien reordene columnas en una
  planilla.
- **Una fila importada no dispara los mismos eventos que una alta manual** (no hay
  `iam`/`comms` reaccionando a cada cliente importado) — es una migración masiva, no una altas
  una por una; si se necesita ese enganche, es una decisión de producto aparte.

## Cómo verificar

1. Previsualizar un CSV con tres filas válidas y una sin nombre → la previsualización marca esa
   fila con su error, sin escribir nada en `crm.patient`.
2. Aplicar ese mismo archivo (con el error) → 400, ningún cliente nuevo en la base.
3. Corregir la fila y aplicar de nuevo → los cuatro clientes se crean, en una sola llamada.
4. Aplicar un archivo que haría superar el límite de clientes del plan → se rechaza antes de
   escribir nada.

## Criterios de aceptación

- La previsualización nunca escribe en la base.
- Una sola fila inválida rechaza la importación completa — cero clientes creados, no importa
  cuántas filas eran válidas.
- Las reglas de validación de una fila son exactamente las del alta manual, no una definición
  paralela.

## Fuera de alcance

- Pantalla propia (API primero, mismo criterio que el resto de esta sesión).
- Actualizar clientes existentes, o decidir si una fila es un duplicado.
- Importar otra entidad que no sea clientes.
- Historial de importaciones (qué se importó y cuándo) — no lo pide el criterio de aceptación.
