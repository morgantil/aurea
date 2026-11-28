# HU-008 — Fichas clínicas: borrador, firma, enmienda y archivos

**Módulo**: HC · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/fichas`

## Propósito

Registrar lo que pasó en la consulta y que ese registro **no se pueda cambiar en silencio**. La
historia clínica es el documento con valor legal: se firma, se congela y, si hay un error, se
enmienda dejando la versión anterior intacta.

## Actores

| Actor         | Qué puede hacer                      |
| ------------- | ------------------------------------ |
| Profesional   | crear, completar y firmar la ficha   |
| Recepcionista | leer, adjuntar archivos; no firma    |
| Auditor       | leer versiones y motivos de enmienda |

## Datos previos

- Paciente activo.
- Plantilla de ficha activa con sus campos (`records.template`).
- Una ficha firmada en el negocio de demostración («Evolución», v1).

## Escenarios

### Crear un borrador

```gherkin
Escenario: alta de una ficha a partir de una plantilla
  Cuando elijo la plantilla "Evolución" y toco "Crear ficha"
  Entonces la ficha queda en borrador
  Y puedo completar sus campos
  Y puedo guardar sin firmar todas las veces que quiera

Escenario: no se puede crear sin plantilla
  Cuando no elegí plantilla
  Entonces el botón "Crear ficha" está deshabilitado
```

### Firmar

```gherkin
Escenario: firmar congela la ficha
  Dado un borrador completo
  Cuando toco "Firmar ficha"
  Entonces la ficha pasa a firmada con su número de versión
  Y los campos quedan en solo lectura
  Y ya no se ofrece "Guardar borrador"

Escenario: no se firma una ficha con campos obligatorios vacíos
  Dado un borrador al que le falta un campo obligatorio
  Cuando intento firmar
  Entonces el sistema lo rechaza indicando qué campo falta
  Y la ficha sigue en borrador
```

### Enmendar

```gherkin
Escenario: enmendar una ficha firmada crea una versión nueva
  Dado una ficha firmada en la versión 1
  Cuando toco "Enmendar ficha"
  Y escribo el motivo "la paciente informó una alergia nueva"
  Y modifico un campo
  Y toco "Guardar enmienda"
  Entonces veo "Enmienda guardada como versión N"
  Y la versión nueva queda firmada
  Y la versión anterior sigue existiendo en el listado

Escenario: sin motivo no se puede enmendar
  Cuando toco "Enmendar ficha" y dejo el motivo vacío
  Entonces el botón "Guardar enmienda" está deshabilitado

Escenario: los botones son los que corresponden
  Dado una ficha firmada
  Cuando entro en modo enmienda
  Entonces veo "Guardar enmienda" y "Cancelar"
  Y NO veo "Guardar borrador" ni "Firmar ficha"

Escenario: cancelar la enmienda descarta los cambios
  Cuando entro en modo enmienda, cambio un campo y cancelo
  Entonces los valores vuelven a los de la versión firmada
  Y no se crea ninguna versión
```

### Archivos

```gherkin
Escenario: adjuntar un archivo a la ficha del paciente
  Cuando elijo un PDF de menos de 25 MB
  Entonces veo "Subido: <nombre>."
  Y el archivo aparece en la lista con su tamaño legible

Escenario: un archivo demasiado grande se rechaza
  Cuando intento subir un archivo que supera el máximo
  Entonces veo el motivo del rechazo tal como lo devuelve el servidor
  Y el archivo no queda en la lista
```

## Casos límite que hay que probar

| Caso                                       | Qué debería pasar                       |
| ------------------------------------------ | --------------------------------------- |
| Enmendar dos veces seguidas                | la numeración sube (v3, v4) sin repetir |
| Ficha de otro profesional                  | se ve como solo lectura (permisos)      |
| Archivo con nombre con acentos             | se guarda y se puede abrir              |
| Eliminar un archivo                        | pide motivo y queda registrado          |
| Ficha firmada de un paciente deshabilitado | se puede leer, no enmendar sin permiso  |
| Recarga a mitad de una enmienda            | no se pierde la versión firmada         |

## Cómo verificar

1. Ir a `#/fichas` con el negocio de demostración.
2. Buscar «Ana», abrir la ficha «Evolución · Firmada».
3. Intentar guardar sin motivo (debe estar deshabilitado).
4. Enmendar con motivo, verificar la versión nueva y que la anterior siga listada.
5. Subir un PDF y comprobar que aparece con su tamaño.
6. Evidencia: captura del aviso de enmienda y del listado con las dos versiones.

## Criterios de aceptación

- Una ficha firmada nunca se modifica en su lugar: solo se agrega una versión.
- El motivo es obligatorio para enmendar y para eliminar un archivo.
- `pnpm e2e` cubre el ciclo de enmienda completo.

## Fuera de alcance

- Firma digital con certificado.
- Plantillas editables desde la interfaz.
- Comparación visual entre dos versiones.
