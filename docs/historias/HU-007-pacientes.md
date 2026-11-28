# HU-007 — Pacientes: búsqueda, alta, edición y acceso al portal

**Módulo**: CLI · **Prioridad**: Must · **Estado**: lista · **Pantalla**: `#/pacientes`

## Propósito

Registrar a un paciente sin trabas, corregir sus datos cuando están mal y entregarle el enlace con el
que va a ver sus turnos. Es la puerta de entrada del negocio: sin paciente no hay turno, venta ni
ficha.

## Actores

| Actor            | Qué puede hacer                                                             |
| ---------------- | --------------------------------------------------------------------------- |
| Recepcionista    | buscar, dar de alta, editar datos de contacto, generar el enlace del portal |
| Dueño del centro | lo mismo, más ver la cuenta corriente                                       |

## Datos previos

- Negocio con sucursal activa.
- Para el enlace del portal: paciente activo y token de portal habilitado.

## Escenarios

### Buscar

```gherkin
Escenario: la búsqueda encuentra por nombre, documento o teléfono
  Dado que escribo al menos dos caracteres
  Entonces veo los pacientes que coinciden
  Y el resultado indica cuántos encontró

Escenario: la búsqueda espera antes de consultar
  Cuando escribo rápido "Ana"
  Entonces se hace una sola consulta después de una pausa breve
  Y no una por cada letra
```

### Alta

```gherkin
Escenario: alta mínima
  Cuando completo nombre y apellido y guardo
  Entonces el paciente queda creado y aparece en la lista
  Y puedo abrir su ficha

Escenario: aviso de posible duplicado
  Dado un paciente "Ana Gómez" con documento 30951957
  Cuando doy de alta otra "Ana Gómez" con el mismo documento
  Entonces el sistema me muestra las coincidencias
  Y me deja decidir si igual lo creo

Escenario: nombre incompleto
  Cuando escribo solo "Ana"
  Entonces se rechaza con "indicá nombre y apellido"
```

### Edición de datos de contacto

```gherkin
Escenario: corregir un teléfono mal cargado
  Dado un paciente con teléfono vacío
  Cuando abro sus datos, escribo 11 4555 7777 y guardo
  Entonces veo "Datos actualizados."
  Y el teléfono nuevo aparece en la ficha y en la tabla

Escenario: un correo con forma inválida no se guarda
  Cuando escribo "sin-arroba" y salgo del campo
  Entonces el campo se marca y aparece el aviso con el formato esperado
  Y el botón Guardar no envía el cambio

Escenario: borrar un dato es una intención válida
  Dado un paciente con correo cargado
  Cuando dejo el correo vacío y guardo
  Entonces el correo queda vacío
  Y no se conserva el valor anterior
```

### Enlace del portal

```gherkin
Escenario: generar el enlace de un paciente
  Cuando toco "Generar enlace del portal"
  Entonces veo una dirección que empieza con el dominio del sistema y contiene ?portal=
  Y veo la fecha y hora de vencimiento

Escenario: el enlace se muestra una sola vez
  Dado un enlace ya generado
  Cuando recargo la pantalla
  Entonces el enlace ya no se muestra
  Y puedo generar uno nuevo

Escenario: copiar el enlace
  Cuando toco "Copiar enlace"
  Entonces veo "Enlace copiado."
  Y el contenido del portapapeles es exactamente ese enlace
```

## Casos límite que hay que probar

| Caso                                               | Qué debería pasar                                               |
| -------------------------------------------------- | --------------------------------------------------------------- |
| Paciente deshabilitado                             | aparece en la búsqueda con su estado y no se le puede dar turno |
| Nombre con acentos y ñ                             | se guarda y se encuentra tal cual                               |
| Documento repetido en otro paciente                | se avisa, no se bloquea                                         |
| Edición de un paciente ajeno al negocio            | no debe ser posible (aislamiento por negocio)                   |
| Enlace del portal de un paciente deshabilitado     | no se genera                                                    |
| Copiar en un navegador sin permiso de portapapeles | muestra cómo copiar a mano                                      |

## Cómo verificar

1. Entrar con el negocio de demostración y `demo@aurea.local`.
2. Ir a `#/pacientes`.
3. Buscar «Ana», abrir la ficha y editar el teléfono.
4. Generar el enlace, copiarlo y abrirlo en una pestaña privada.
5. Evidencia: capturas de «Datos actualizados» y del enlace con su vencimiento.

## Criterios de aceptación

- Los cuatro flujos (buscar, alta, editar, enlace) funcionan contra la API real.
- La validación de correo y teléfono se muestra solo después de interactuar con el campo.
- `pnpm e2e` cubre edición de paciente y generación del enlace.

## Fuera de alcance

- Fusionar dos pacientes duplicados.
- Cambiar el estado del paciente (baja, suspensión) desde esta pantalla.
- Enviar el enlace por correo o WhatsApp (depende de los adaptadores reales).
