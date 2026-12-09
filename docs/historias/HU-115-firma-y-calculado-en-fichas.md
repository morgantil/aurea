# HU-115 · Campos de firma y calculado en fichas clínicas (REG-02, ADR-019)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | REG   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`REG-02` pide cuatro tipos de campo que las fichas todavía no tienen: archivo, imagen, firma y
campo calculado. `ADR-019` (2026-12-08) decidió construir los dos que no necesitan ninguna
infraestructura nueva — firma y calculado — y diferir archivo/imagen hasta elegir un proveedor de
almacenamiento. Esta historia construye esos dos.

Al implementar se corrigió una afirmación equivocada del ADR: `records.signRecord` no captura
ningún trazo visual hoy, solo marca la ficha como firmada (evento con autor y momento, no una
imagen) — el ADR ya quedó corregido. La decisión de construir "firma" ahora sigue siendo válida
por la razón real: un trazo vectorial es texto (una ruta SVG o una lista de puntos), así que entra
en la misma columna `content` (JSONB) que ya usa cualquier otro campo — no hace falta storage
nuevo.

## Qué se construye

- **`packages/modules/records/src/domain/record.ts`**:
  - `TemplateField.type` gana `"signature" | "calculated"`.
  - `TemplateField.formula?: string` — solo tiene sentido con `type: "calculated"`.
  - `evaluateFormula(formula, values)`: un parser propio, chico a propósito (no usa `eval()` ni
    `Function()` — no se abre una puerta de ejecución de código arbitrario), que resuelve
    `+ - * /` y paréntesis sobre números y nombres de campo. Devuelve `undefined` si la fórmula
    es inválida o si falta algún campo que necesita.
  - `computeCalculatedFields(template, content)`: por cada campo `calculated` de la plantilla,
    evalúa su fórmula contra los valores numéricos ya presentes en `content` y escribe el
    resultado — si no se puede calcular (falta un dato), el campo queda ausente, no se inventa un
    cero. El campo es siempre derivado: lo que el cliente haya mandado para esa clave se
    descarta y se recalcula.
  - Un campo `signature` no necesita ninguna regla nueva: el `content[key]` guarda el trazo como
    texto, y el `required`/`unknown` genérico de `validateContent` ya lo trata como cualquier
    otro campo de texto (vacío = sin firmar).
- **`packages/modules/records/src/application/record.ts`**: `startRecord`, `saveDraft` y
  `amendRecord` (los tres puntos donde se escribe contenido nuevo) llaman
  `computeCalculatedFields` antes de `assertContentValid`, para que los campos calculados se
  recalculen siempre contra los datos que se están guardando en ese momento. `signRecord` no
  cambia: solo revalida el contenido ya guardado, no acepta contenido nuevo.

## Gherkin

```gherkin
Escenario: un campo calculado se resuelve solo a partir de los demás campos
  Dada una plantilla con "peso", "altura" y un campo calculado "imc" con fórmula "peso/(altura*altura)"
  Cuando se guarda un borrador con peso y altura
  Entonces "imc" queda con el resultado de la fórmula, sin que nadie lo haya mandado

Escenario: un campo calculado sin los datos que necesita queda sin valor, no en cero
  Dada la misma plantilla
  Cuando se guarda un borrador con "peso" pero sin "altura"
  Entonces "imc" no aparece en el contenido guardado

Escenario: lo que el cliente manda para un campo calculado se ignora
  Cuando se manda un valor cualquiera para "imc" junto con peso y altura válidos
  Entonces se guarda el resultado de la fórmula, no el valor mandado

Escenario: un campo de firma se trata como cualquier campo de texto obligatorio
  Dada una plantilla con un campo de firma obligatorio
  Cuando se intenta firmar la ficha sin haber completado ese campo
  Entonces se rechaza igual que cualquier otro campo obligatorio vacío
```

## Supuestos

- La fórmula solo opera sobre números: si un campo que la fórmula necesita no es numérico (o no
  está), el cálculo no se hace — no se inventa una conversión implícita de texto a número.
- No se valida en la plantilla que la fórmula sea sintácticamente correcta al crearla — se
  evalúa recién al guardar contenido, y si falla, el campo simplemente queda sin valor. Validar
  la fórmula al definir la plantilla es una mejora de UX, no un requisito de `REG-02`.
- El trazo de un campo `signature` no tiene ningún límite de tamaño propio — mismo criterio que
  ya rige para `content` en general, no se inventa una validación nueva sin un caso real que la
  pida.

## Cómo verificar

```bash
pnpm --filter @aurea/module-records test
pnpm --filter api test -- --run records.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `evaluateFormula` resuelve `+ - * /` y paréntesis, y devuelve `undefined` ante una fórmula
      inválida o datos faltantes.
- [x] `computeCalculatedFields` recalcula siempre el campo, ignorando lo que haya mandado el
      cliente.
- [x] Un campo `signature` vacío y obligatorio bloquea la firma, igual que cualquier otro campo
      de texto obligatorio.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- Archivo e imagen (`REG-02`): diferido por `ADR-019` hasta elegir proveedor de almacenamiento.
- Validar la sintaxis de una fórmula al crear/publicar la plantilla.
- Cualquier pantalla nueva en `apps/web` para capturar un trazo de firma o definir una fórmula.
