# HU-001 · Alta rápida de paciente

## Identificación

| Campo      | Valor                   |
| ---------- | ----------------------- |
| ID         | `HU-001`                |
| Título     | Alta rápida de paciente |
| Estado     | `borrador`              |
| Prioridad  | Must                    |
| Dueño      | —                       |
| Rama       | `hu/001-alta-paciente`  |
| Estimación | 2 días                  |

## La historia

**Como** recepcionista
**quiero** dar de alta a un paciente con los datos mínimos, sin sacar la vista de la pantalla
**para** que la persona que está en el mostrador no tenga que esperar y el turno se asigne en el
momento.

## Por qué ahora

Sin pacientes no hay nada: ni turno, ni presupuesto, ni sesión. Es la primera entidad de negocio
del sistema y la que más veces por día se usa. Si el alta es lenta, la recepción la evita y el
sistema arranca con datos sucios.

## Requisitos que satisface

- `CLI-01` — Alta de cliente/persona _(pendiente de numeración definitiva)_
- `CLI-03` — Detección de duplicados
- `RT-01` — Aislamiento por negocio
- `RT-08` — Auditoría

## Permisos involucrados

| Acción          | Permiso            | Alcance              |
| --------------- | ------------------ | -------------------- |
| Crear paciente  | `crm.party.create` | sucursal del usuario |
| Buscar paciente | `crm.party.read`   | cartera y sucursal   |
| Ver duplicados  | `crm.party.read`   | sucursal             |

## Criterios de aceptación

**CA-01 · Alta mínima**

- **Dado** un usuario con permiso de alta en su sucursal
- **Cuando** completa nombre, apellido y un teléfono, y confirma
- **Entonces** el paciente queda creado, visible en el listado y asociado a esa sucursal, en menos
  de 30 segundos desde el inicio de la carga

**CA-02 · Datos obligatorios**

- **Dado** el formulario de alta
- **Cuando** se intenta guardar sin nombre o sin apellido
- **Entonces** se rechaza con un mensaje que indica el campo que falta, sin perder lo ya cargado

**CA-03 · Documento duplicado**

- **Dado** que ya existe un paciente con el documento ingresado
- **Cuando** se intenta guardar
- **Entonces** el sistema **no bloquea**: muestra las coincidencias con nombre y último turno, y
  permite continuar dejando constancia de que se revisó

**CA-04 · Aislamiento**

- **Dado** un usuario del negocio A
- **Cuando** intenta leer o modificar un paciente del negocio B por cualquier vía
- **Entonces** la operación falla y no se revela la existencia del registro

**CA-05 · Auditoría**

- **Dado** un alta exitosa
- **Cuando** se consulta la auditoría de esa entidad
- **Entonces** figura quién la creó, cuándo y con qué valores iniciales

**CA-06 · Búsqueda inmediata**

- **Dado** un paciente recién creado
- **Cuando** se busca por apellido o documento
- **Entonces** aparece en los resultados en la primera página

## Casos borde

- [ ] Documento repetido con distinto tipo (DNI/CUIT) — no se considera duplicado
- [ ] Teléfono con formato inválido — se acepta y se normaliza, no se bloquea
- [ ] Dos recepcionistas dan de alta al mismo paciente a la vez — se detecta por documento
- [ ] Paciente sin documento — se permite, con advertencia
- [ ] Paciente creado como "Solicita no ser contactado" — no debe recibir comunicaciones
- [ ] Nombre con caracteres especiales o muy largo — no rompe la interfaz ni el orden

## Datos de prueba

Seed de demostración con 50 pacientes y 3 documentos repetidos a propósito, para probar la
detección de duplicados sin datos reales.

## Fuera de alcance

- Importación masiva (historia aparte)
- Ficha completa y campos clínicos
- Unificación de duplicados existentes (historia aparte)
- Carga de foto

## QA manual

1. Entrar con un usuario de recepción → el botón "Nuevo paciente" está visible.
2. Alta con nombre, apellido y teléfono → aparece en el listado.
3. Intentar guardar sin apellido → error de campo, datos conservados.
4. Cargar el documento de un paciente existente → aparecen coincidencias y se puede continuar.
5. Buscar el paciente recién creado → aparece.
6. Abrir la auditoría del paciente → figura el alta con usuario y fecha.

## Notas y decisiones

- Se decide **no bloquear** el alta por documento duplicado: en la práctica, la recepción lo
  resuelve conversando con el paciente. Bloquear genera pacientes "truchos" con documento
  inventado, que es peor.
- La normalización de teléfonos se hace en el dominio, no en la pantalla (`ORG` define formato).

## Definición de terminado

- [ ] CA-01 a CA-06 automatizados
- [ ] Prueba de aislamiento con dos negocios
- [ ] Evento `PartyCreated` documentado
- [ ] `estado.md` y `pendientes.md` actualizados
- [ ] QA manual registrado
