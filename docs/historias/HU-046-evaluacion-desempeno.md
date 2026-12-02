| Campo        | Valor   |
| ------------ | ------- |
| **Módulo**   | HR      |
| **Prioridad** | Could  |
| **Estado**   | lista   |
| **Cubre**    | RRH-07  |

## Propósito

Dejar un registro periódico de la evaluación de desempeño de un profesional, con los criterios
que el negocio decida usar esa vez, asociado siempre a un período y a quién evaluó.

## Contrato

```http
POST /v1/hr/performance-reviews
{
  "professionalId": "...",
  "periodStart": "2026-01-01",
  "periodEnd": "2026-06-30",
  "criteria": [
    { "name": "puntualidad", "score": 4, "comment": "llega siempre a horario" },
    { "name": "satisfacción del paciente", "score": 5 }
  ],
  "overallComment": "muy buen semestre"
}
→ 201 { id }

GET /v1/hr/performance-reviews?professionalId=...
→ 200 {
  reviews: [
    {
      id, professionalId, periodStart, periodEnd, evaluatorId,
      criteria: [{ name, score, comment }], overallComment, createdAt
    },
    ...
  ]
}
```

## Escenarios

```gherkin
Escenario: se registra una evaluación con sus criterios
  Dado un profesional activo
  Cuando alguien con permiso registra una evaluación con período y al menos un criterio
  Entonces la evaluación queda guardada con quién la hizo (el usuario autenticado) y cuándo

Escenario: la evaluación exige período y al menos un criterio
  Cuando se intenta registrar una evaluación sin criterios, o con el fin del período antes
    del inicio
  Entonces se rechaza con 400

Escenario: sin el permiso, no se puede registrar ni ver evaluaciones
  Dado un usuario autenticado sin el permiso de evaluación
  Cuando intenta registrar o listar evaluaciones
  Entonces se rechaza con 403

Escenario: las evaluaciones de un profesional se listan más recientes primero
  Dado que un profesional tiene más de una evaluación
  Cuando se listan sus evaluaciones
  Entonces aparecen ordenadas por período, la más reciente primero
```

## Supuestos (regla 2 de AGENTS.md)

- **"Criterios definidos por el negocio"**: no existe en el análisis funcional un catálogo de
  criterios a administrar aparte (no hay historia de alta/edición de criterios). Se interpretó
  como que cada evaluación lleva los criterios que el evaluador decide usar esa vez — una lista
  libre de `{name, score, comment?}` — en vez de inventar una entidad de "catálogo de criterios"
  que nadie pidió. El negocio define los criterios al momento de evaluar, no antes.
- **`score`**: el análisis no fija una escala. Se usa un entero de 1 a 5 (la escala más común en
  evaluaciones de desempeño) validado en el dominio; no es una cifra en centavos ni dinero.
- **El evaluador** es siempre el usuario autenticado que registra la evaluación (`x-user-id`), no
  un campo que se pueda asignar a otra persona — evita que alguien registre una evaluación en
  nombre de otro evaluador.
- Una evaluación, una vez creada, no se edita ni se borra (igual que el resto del historial del
  legajo) — si hace falta corregirla, se crea una nueva. No se pidió corrección, así que no se
  construye ese camino (a diferencia del fichaje, donde sí está en el alcance de `RRH-05`).

## Cómo verificar

1. Con permiso, registrar una evaluación de un profesional con dos criterios y período → 201.
2. Listarla → aparece con `evaluatorId` igual al usuario que la registró.
3. Registrar sin criterios, o con `periodEnd` anterior a `periodStart` → 400.
4. Sin el permiso → 403 al registrar y al listar.
5. Registrar una segunda evaluación con período más reciente → el listado la devuelve primero.

## Criterios de aceptación

- La evaluación queda asociada al período (`periodStart`/`periodEnd`) y al evaluador
  (`evaluatorId`, siempre el usuario autenticado).
- Al menos un criterio es obligatorio; cada criterio tiene nombre y puntaje.
- Lectura y escritura exigen permiso explícito (evaluación de personal es información sensible).

## Fuera de alcance

- Catálogo administrable de criterios por el negocio (no pedido; ver supuesto).
- Corrección o borrado de una evaluación ya registrada.
- Alertas, recordatorios periódicos o flujos de aprobación sobre la evaluación.
- Visualización del profesional evaluado sobre su propia evaluación (hoy solo quien tiene el
  permiso de RRHH puede verla).
