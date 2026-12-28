# HU-153 · `pnpm audit` dentro de `pnpm verify`

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | PLT       |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`docs/seguridad.md` §2.6 y §3 dicen que "dependencias: versiones fijadas, `pnpm audit`
bloqueante" y listan `audit` como una de las siete verificaciones que tienen que estar en verde
antes de un merge. No estaba en ningún lado: `pnpm audit` no corría ni manual ni en `pnpm verify`.
Encontrado durante la misma auditoría de seguridad que `HU-152`; no es paridad SIAP.

## Decisión de diseño

**`--audit-level=high`, bloqueante, sin excepción documentada porque no hizo falta.** Correr
`pnpm audit` (y también sin el filtro de nivel, para confirmar que no hay nada de menor severidad
escondido) sobre el lockfile actual no encontró ninguna vulnerabilidad conocida, en ningún nivel.
No hubo que decidir entre arreglar algo riesgoso ahora o documentarlo como deuda — el chequeo se
agrega directamente como bloqueante, igual que el resto de `pnpm verify`.

**Por qué `high` y no `moderate` o `critical`.** `high` es el piso razonable para bloquear un
merge sin generar ruido por cada vulnerabilidad de severidad baja en una dependencia transitiva de
build que nunca corre en producción (ej. una herramienta de lint). Si en el futuro aparece una
vulnerabilidad real por debajo de ese nivel, se evalúa caso por caso — no amerita bajar el piso
para todo el proyecto de antemano sin una medición de cuánto ruido generaría.

## Supuestos

- `pnpm audit` depende del índice de vulnerabilidades de npm, que cambia con el tiempo: una
  corrida en verde hoy no garantiza que siga en verde mañana sin que cambie una sola línea del
  código. Es exactamente el comportamiento esperado de este chequeo (detectar una vulnerabilidad
  _nueva_ reportada sobre una dependencia que ya estaba fijada).
- No se corrió con `--offline`: `pnpm audit` necesita consultar el índice de vulnerabilidades, no
  solo el store local. En el entorno de esta sesión (sin acceso de red para instalar paquetes
  nuevos) sí hubo acceso de red para esta consulta puntual — se confirmó corriendo el comando
  antes de decidir el diseño.

## Gherkin

```gherkin
Escenario: pnpm verify falla si aparece una vulnerabilidad de severidad alta o crítica
  Dado que una dependencia fijada en el lockfile tiene una vulnerabilidad conocida de severidad
    alta o crítica
  Cuando se corre `pnpm check:audit`
  Entonces el comando termina con código distinto de cero y lista la vulnerabilidad

Escenario: pnpm verify no se ve afectado por vulnerabilidades de severidad baja o moderada
  Dado que una dependencia tiene una vulnerabilidad conocida de severidad baja
  Cuando se corre `pnpm check:audit`
  Entonces el comando termina en verde
```

## Qué se construyó

- **`package.json`**: nuevo script `check:audit` (`pnpm audit --audit-level=high`), agregado al
  final de `verify`.
- **`docs/seguridad.md`** §3: la fila `audit` pasa de aspiracional a real, con referencia a esta
  historia.

## Cómo verificar

```bash
pnpm check:audit
pnpm verify
```

Al momento de esta historia, `pnpm audit` (sin filtro de nivel) no reporta ninguna
vulnerabilidad conocida contra el lockfile actual.

## Criterios de aceptación

- [x] `pnpm check:audit` existe y corre `pnpm audit --audit-level=high`.
- [x] `check:audit` está dentro de `pnpm verify`.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida (ciclo de `comms`).

## Fuera de alcance

- Arreglar vulnerabilidades existentes: no hizo falta, no se encontró ninguna (ver Decisión de
  diseño).
- Fijar un umbral distinto de `high` — se deja como está hasta que haya un caso real que lo pida.
