# ADR-007 · Formularios versionados y validador generado

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET
**Prueba de concepto**: `tools/spikes/forms` · 12 pruebas, 2 de propiedades con fast-check

## La pregunta

El módulo `REG` necesita fichas clínicas configurables: cada negocio define sus formularios, y las
respuestas quedan guardadas con la versión exacta del formulario que las capturó. Había que
demostrar que un esquema de definición alcanza para un formulario clínico real (**25 campos**) y que
de él se puede generar un validador confiable, sin escribir código por formulario.

## La decisión

**La definición es un dato; el validador se deriva de ella en tiempo de ejecución.** No se genera
código ni se compila nada por formulario: `compileForm(definición)` devuelve un validador con la
misma forma que un esquema escrito a mano.

### Forma de la definición

```ts
FormDefinition = {
  id, version, title,
  sections: [{ id, title }],
  fields: [{
    id, sectionId, type, label, required?,
    options?,                  // solo para select y multiselect
    validation?,               // min, max, minLength, maxLength, pattern
    visibleWhen?,              // { fieldId, equals }
    formula?,                  // { op: sum | difference, fields[] }
    alert?                     // { level, message, when }
  }]
}
```

**Once tipos de campo**: texto, texto largo, número, fecha, lista, selección múltiple, sí/no,
archivo, imagen, firma y calculado.

### Reglas que el motor garantiza

| Regla                                              | Por qué                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Un campo **oculto** por condición no exige valor   | la ficha de embarazo no pide lactancia si no hay embarazo                             |
| Un campo oculto **no acepta** valor                | si llega, la lógica condicional está inconsistente y hay que verlo                    |
| Un campo **calculado nunca se acepta del cliente** | el cliente no define el resultado de un cálculo                                       |
| Una opción **fuera de la lista** se rechaza        | el identificador de opción es una clave estable, no un texto libre                    |
| Un **campo desconocido** se rechaza                | una respuesta con campos de otra versión es un error, no un dato                      |
| La **definición se valida** a sí misma             | campos duplicados, secciones inexistentes y referencias rotas se detectan al publicar |

### Versionado

La definición es **inmutable**: publicar una versión nueva no toca la anterior. Las respuestas se
guardan con el número de versión y se validan **contra esa versión**, no contra la vigente.

La prueba lo demuestra: una respuesta construida con la versión 1 sigue siendo válida cuando ya
existe la versión 2, porque se valida con el documento histórico.

## Lo que se probó

| Prueba                                                           | Resultado                          |
| ---------------------------------------------------------------- | ---------------------------------- |
| La ficha de ejemplo tiene 25 campos y compila                    | ✅                                 |
| Una respuesta completa válida pasa                               | ✅                                 |
| Falta un obligatorio → rechaza con `obligatorio`                 | ✅                                 |
| Enviar un campo calculado → rechaza                              | ✅                                 |
| Valor en un campo que no aplica → rechaza                        | ✅                                 |
| La condición lo vuelve visible y obligatorio → exige             | ✅                                 |
| Opción inexistente → rechaza                                     | ✅                                 |
| Los campos derivados se calculan en el servidor                  | ✅                                 |
| La versión nueva no invalida respuestas viejas                   | ✅                                 |
| **Propiedad**: toda respuesta construida como válida es aceptada | ✅ 30 definiciones × 20 respuestas |
| **Propiedad**: quitar un obligatorio siempre invalida            | ✅ 30 definiciones × 20 respuestas |
| Cuenta de pruebas                                                | **12**                             |

## Limitaciones conocidas

| Limitación                                       | Consecuencia                                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Fórmulas solo `sum` y `difference`               | no hay IMC ni fórmulas arbitrarias; si hacen falta, se agrega una operación al enum                |
| Condición solo por igualdad                      | no hay rangos ni combinaciones `Y`/`O`; alcanza para contraindicaciones, no para árboles complejos |
| Sin referencias entre formularios                | un formulario no lee valores de otro                                                               |
| Validación de archivos por nombre, tipo y tamaño | el tipo real se valida al subir, en `DOC`, no acá                                                  |
| Sin renderizador                                 | este paso valida el contrato; la interfaz es trabajo del módulo `REG`                              |

## Consecuencias

**Se gana**: un solo motor cubre todas las fichas del negocio; el validador es la especificación
ejecutable; agregar un campo es un dato, no un despliegue; y una ficha vieja se puede seguir leyendo
exactamente como se capturó.

**Se asume**: el esquema de definición queda congelado en su forma básica. Cambiarlo después obliga
a versionar **el formato de la definición**, no solo el formulario.

**Obligaciones para `REG`**: las respuestas se guardan con `formId` + `version`; el validador se
compila desde la definición histórica; ninguna migración reescribe respuestas existentes; los campos
calculados se recalculan al leer, no se persisten como dato del cliente.

## Reproducir

```bash
pnpm vitest run tools/spikes/forms
```
