# HU-143 · Paginación por cursor del listado de clientes (RT-10)

| Campo         | Valor     |
| ------------- | --------- |
| **Módulo**    | RT        |
| **Prioridad** | Must      |
| **Estado**    | terminada |

## Propósito

`RT-10` (`docs/source/AUREA-Analisis-Funcional-v1.0.md:123-127`): "Todos los listados paginan y
filtran en el servidor, por cursor. El cliente no filtra colecciones completas." → Aceptación:
"con 50.000 clientes cargados, la primera página responde dentro del objetivo de rendimiento y el
navegador no recibe más filas que las de la página."

Gap técnico, no funcional: no requirió relevamiento de SIAP. `searchPatients` (`GET
/v1/crm/patients`) ya resolvía el filtro y el límite en el servidor, pero no tenía forma de pedir
una segunda página — no había ni `offset` ni cursor. El propio ejemplo del requisito ("con 50.000
clientes cargados") apunta directo a este listado.

## Decisión de diseño

**Alcance: el listado de clientes, no "todos los listados" de una sola vez.** El texto dice
"todos los listados", pero convertir cada listado del sistema (`audit.log`, `tenant-listing`,
`segment`, reportes, etc. — `grep -rn "LIMIT.*OFFSET"` da más de una decena) en una sola historia
sería "hacer algo grande sin pruebas intermedias", lo que `AGENTS.md` pide evitar. Esta historia
construye el cursor contra el listado que el propio requisito usa como ejemplo de escala (clientes)
y dos primitivas reutilizables (`encodeCursor`/`decodeCursor` en `@aurea/kernel`) para que el
próximo listado que lo necesite no vuelva a inventar el formato. El resto de los listados por
`LIMIT`/`OFFSET` queda documentado, explícitamente, como pendiente — no se tocan en esta historia.

**Cursor por valor de orden, no por `offset` numérico.** Un `offset` desplaza por posición: si
alguien da de alta un cliente entre que pedís la página 1 y la 2, la página 2 repite o salta una
fila. El cursor codifica `(full_name, id)` de la última fila ya vista — `id` desempata nombres
iguales — y la próxima página pide `WHERE (full_name, id) > (cursor.n, cursor.i)` sobre el mismo
`ORDER BY`. Es keyset pagination, no una reinvención: la razón de no usarla desde el principio fue
que el listado nunca había tenido una segunda página pedible.

**El cursor es opaco (`base64url` de un JSON), no un `offset` disfrazado.** El cliente nunca arma
ni interpreta su contenido — lo recibe y lo reenvía tal cual. Esto deja la puerta abierta a
cambiar la forma interna del cursor (agregar un campo de desempate, por ejemplo) sin romper a
quien ya lo tenía guardado en una URL o un estado de paginación.

**Respuesta aditiva: `{ patients, nextCursor }`, no se saca nada.** `patients` sigue siendo el
mismo array con el mismo contenido; `nextCursor` es `null` cuando la página no está llena (no hay
más). Ningún llamador existente que lee `.patients` se rompe.

## Supuestos

- El resto de los listados con `LIMIT`/`OFFSET` (bitácora, reportes, listados de otros módulos)
  no se tocan en esta historia — quedan documentados en `pendientes.md` como la continuación
  pendiente de `RT-10`.
- La exportación CSV (`?format=csv`, `CLI-12`) sigue exportando una sola página (la primera, con
  el límite pedido): no pagina sola. No era parte de este requisito y ya se comportaba así antes.
- `encodeCursor`/`decodeCursor` viven en `@aurea/kernel` (no en `crm`) porque son una primitiva
  técnica sin conocimiento de negocio, pensada para que el próximo listado cursor-paginado las
  reutilice en vez de reinventar el formato.

## Gherkin

```gherkin
Escenario: la primera página no trae más filas que el límite pedido
  Dado 5 clientes que coinciden con un filtro
  Cuando se pide la primera página con límite 2
  Entonces responde exactamente 2 clientes
  Y trae un cursor para la página siguiente

Escenario: pedir con el cursor retoma exactamente donde terminó la página anterior
  Dado una página ya pedida con su cursor de continuación
  Cuando se pide la página siguiente con ese cursor
  Entonces no repite ninguna fila de la página anterior
  Y no se salta ninguna fila

Escenario: un cursor que no generó este endpoint se rechaza
  Cuando se pide una página con un cursor inválido
  Entonces la respuesta es 400, no un resultado interpretado a ciegas
```

## Qué se construyó

- **`packages/kernel/src/cursor.ts`** (nuevo): `encodeCursor`/`decodeCursor`, reutilizable por
  cualquier módulo. Un cursor que no decodifica a JSON lanza `VALIDATION_FAILED`.
- **`packages/modules/crm/src/application/patient.ts`**: `searchPatients` acepta `cursor` en
  `SearchInput`, pagina por `(full_name, id)` con keyset, y devuelve
  `{ patients, nextCursor }` en vez del array crudo.
- **`packages/modules/crm/src/interface/routes.ts`**: `GET /v1/crm/patients` acepta `?cursor=` y
  devuelve `nextCursor` en la respuesta, de forma aditiva.

## Cómo verificar

```bash
pnpm --filter @aurea/kernel test -- run
pnpm --filter @aurea/module-crm typecheck
node_modules/.bin/vitest run apps/api/src/crm.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] El navegador no recibe más filas que las de la página pedida (`LIMIT` real, nunca una
      lista completa traída y recortada en memoria — esto ya era así desde antes).
- [x] La paginación es por cursor, no por `offset`: pedir la página siguiente no repite ni
      saltea filas aunque hubiera inserciones entre una página y la otra (keyset sobre
      `(full_name, id)`, inmune a desplazamientos de posición).
- [x] Un cursor inválido se rechaza con `400`, no se interpreta a ciegas.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- El resto de los listados `LIMIT`/`OFFSET` del sistema (bitácora, reportes, otros módulos): la
  letra completa de `RT-10` ("todos los listados") sigue sin cumplirse en el resto del sistema.
  Documentado en `pendientes.md`.
- Paginación por cursor en la exportación CSV: sigue siendo una sola página.
