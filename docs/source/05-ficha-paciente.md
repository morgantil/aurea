# Fase 3 — Ficha del paciente (`client`)

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Ruta base | `/do.php?controller=client&screen=<screen>&client=<id>&tab=<n>` |
| Método | Navegación `GET`, **solo lectura** (no se creó ni modificó ninguna ficha) |
| Capturas | `capturas/paciente/` (10) |

> Se usó un paciente de referencia. En este documento **no se registran nombres ni datos
> personales**: solo estructura, campos y comportamiento.

## La ficha es un tablero de 15 pestañas

| # | Pestaña | `screen` / controller | Qué contiene |
|---|---|---|---|
| 1 | Resumen | `client&screen=resume` | vista general del paciente |
| 2 | **Datos** | `client&screen=data` | datos personales |
| 3 | **Ficha Médica** | `client&screen=medical_history` | formularios médicos dinámicos |
| 4 | **PTS** | `client&screen=stp` | Plan Terapéutico Sugerido |
| 5 | Presupuestos | **`quote&screen=list`** | otro controller |
| 6 | Productos | `client&screen=products_list` | productos vendidos |
| 7 | **Balance** | `client&screen=balance` | cuenta corriente, puntos, facturas |
| 8 | Turnos | `client&screen=appointments` | turnos del paciente |
| 9 | Consentimientos | `client&screen=consent_list` | consentimientos firmados |
| 10 | Tratamientos | `client&screen=treatment_list` | tratamientos comprados |
| 11 | Sesiones | `client&screen=session_list` | sesiones realizadas |
| 12 | Mensajes | `client&screen=messages` | WhatsApp / mensajería |
| 13 | Documentos | `client&screen=document_list` | archivos del paciente |
| 14 | Recetas | **`prescription&screen=list`** | otro controller |
| 15 | Seguimiento | `client&screen=following` | historial de contactos |

**Observación de arquitectura**: la ficha es un *shell* que embebe controllers distintos
(`quote`, `prescription`). El paciente es el eje donde se cruzan ventas, clínica y cobranza.

## Tags operativos — señales de negocio en la ficha

Los tags son etiquetas por paciente que el personal usa como advertencia. Observados:

| Tag | Qué significa operativamente |
|---|---|
| `Paciente oncológica !!!!` | contraindicación: no aplicar cierto tipo de tratamientos |
| `Paciente alérgica : VER SEGUIMIENTO` | reenvía a la pestaña Seguimiento |
| `No cancelar turno` | regla de agenda: no se le cancela |
| `No hace circuito` | circuito interno de la clínica |
| `Paciente complicada` | advertencia de trato |
| `Referido por Paciente` | origen comercial |
| `Amiga de Maru y Guille` | vínculo informal con el equipo |

> **Esto es un sistema de alertas clínicas disfrazado de etiquetas.** Los tags de
> contraindicación (oncológica, alérgica) son seguridad del paciente, no cosmética.
> Un clon que los omita es peligroso, no solo incompleto.

## Pestaña 2 — Datos personales

| Campo | Nota |
|---|---|
| Nro Cliente | identificador interno |
| Apellido y Nombre | |
| Documento | DNI |
| **ID fiscal** | CUIT/CUIL — necesario para facturar |
| Género | |
| Domicilio · Ciudad · Barrio · País | normalizado por tablas de admin |
| Fecha Nacimiento · **Edad** | la edad se deriva |
| Teléfonos · E-Mail | |
| Grupo | agrupación de pacientes |

Acciones: **Modificar Datos** · **Borrar Cliente** · checkbox `chknewsletter` (acepta/newsletter).

## Pestaña 4 — PTS: Plan Terapéutico Sugerido

Definición textual del sistema:

> "El Plan Terapéutico Sugerido es el plan de tratamientos asignado por los profesionales y su
> orden de ejecución sugerido."

| Campo | Tipo |
|---|---|
| `cmbProcedure` | select de procedimiento |
| `sessions` | número — "Cantidad de sesiones" |
| `date` | fecha — "Fecha sugerida" |
| `comment` | texto — "Comentario" |

> El PTS es una **receta de tratamiento**: procedimiento + cantidad de sesiones + fecha sugerida.
> Es distinto del presupuesto (dinero) y del tratamiento comprado (venta). Tres capas separadas:
> **sugerencia → presupuesto → compra**.

## Pestaña 6 — Productos

Columnas: ID · Presupuesto · Fecha · **Asesora** · Producto · Total · Pagado · Debe · Cargado Por

Cada producto vendido queda atado a un presupuesto y a la asesora que lo vendió.

## Pestaña 7 — Balance (la más densa)

Encabezado: `BALANCE ACTUAL $0,00` · `0 PUNTOS`

Sub-pestañas: **Cuenta Corriente** · **Movimientos de caja** · **Puntos** · **Facturas** ·
**MercadoPago**

| Sección | Columnas observadas |
|---|---|
| Cuenta corriente | ID · Fecha · Concepto · Usuario · Fecha de carga · Método · Importe · **Balance** (acumulado) |
| Facturas del cliente | (listado) |
| Órdenes de pago del cliente | (listado) |

Acciones: **Pagar** · `Pagar (legacy)` · **Emitir comprobante** · Guardar · Crear factura ·
Generar nueva orden de pago.

> Hay un **libro mayor con balance acumulado por movimiento**, un **esquema de puntos**
> (fidelización) y **órdenes de pago** como entidad propia. Y convive un "Pagar (legacy)" al
> lado del nuevo: hay dos generaciones de cobro en producción.

## Pestaña 8 — Turnos

Acciones: **Asignar turno** · **Enviar turnos por mail** · **Enviar por web WhatsApp** ·
**Enviar por WhatsApp**

> Dos vías de WhatsApp: "por web" y "por WhatsApp". Probablemente enlace `wa.me` vs API de
> instancia. Detalle a confirmar en Fase 4.

Formato de turno observado: `26 OCT 2026 · 18:30–19:00 · 30 mins · Consultorio: Consultas en…`

## Pestañas 10, 11 y 13

| Pestaña | Acción principal | Estado observado |
|---|---|---|
| Tratamientos | **Nueva consulta médica** · Emitir comprobante | "No hay tratamientos comprados" |
| Sesiones | **Nueva sesión** · Imprimir | requiere paciente con sesiones |
| Documentos | Subir archivo (drag & drop) | — |

## Pestaña 3 — Ficha Médica: formularios dinámicos

La ficha médica **no es un formulario fijo**: es un motor de formularios.

- Un paciente puede tener **varias fichas** (`select form_id`: "Nueva ficha" / "Ficha medica general").
- Tipos de campo disponibles: **Texto largo · Texto corto · Lista · Checks · Sí/No · Fecha · Número**.
- Cada campo puede tener **opciones separadas por coma** (listas y checks).
- El paciente de referencia **no tenía ficha creada**: la funcionalidad existe pero no está en uso
  pleno en esta clínica.

### Los 27 campos configurados ("Ficha médica general")

Plantilla autogenerada: *"Plantilla creada automáticamente con los campos existentes."*

| # | Campo | Tipo |
|---|---|---|
| 1 | Motivo de Consulta | texto largo |
| 2 | En caso de ser mujer, ¿posee algún DIU? | Sí/No |
| 3 | ¿Cuál DIU? | texto |
| 4 | ¿Posee implantes metálicos? | texto |
| 5 | ¿Enfermedades cardíacas? | Sí/No |
| 6 | ¿Enfermedades renales? | Sí/No |
| 7 | ¿Enfermedades circulatorias? | Sí/No |
| 8 | ¿Enfermedades hematológicas? | Sí/No |
| 9 | ¿Enfermedades endócrinas? | Lista (Hipotiroidismo, Hipertiroidismo, Hashimoto, No posee) |
| 10 | ¿Enfermedades neurológicas? | Sí/No |
| 11 | ¿Problemas de presión? | Sí/No |
| 12 | Colesterol alto | Sí/No |
| 13 | Hígado graso | Sí/No |
| 14 | Alergias | texto |
| 15 | Diabetes | Sí/No |
| 16 | ¿Realizó algún tratamiento oncológico? | texto |
| 17 | ¿Cómo suele ser tu alimentación? | Lista (Muy buena / Buena / Mala / Muy mala) |
| 18 | ¿Toma agua? | Lista (Mucha / Regular / Poca / No toma) |
| 19 | ¿Realiza actividad física? | Lista (2 / 3 veces por semana, No realiza) |
| 20 | ¿Qué tipo de actividad física realizás? | texto |
| 21 | ¿Realizó alguna cirugía? | texto |
| 22 | Otros datos médicos | texto largo |
| 23 | ¿Tiene colocado BOTOX? | Sí/No |
| 24 | ¿Tiene colocado relleno de ácido hialurónico? | Sí/No |
| 25 | Tratamientos estéticos realizados anteriormente | texto largo |
| 26 | ¿Hace cuánto te colocaste Botox o relleno? | texto |
| 27 | Medicaciones | texto largo |

**Lectura**: es un **cuestionario de aptitud para tratamientos estéticos**, no una historia
clínica completa. Pregunta lo que contraindica: oncológico, cardíaco, implantes, embarazo (DIU),
medicación, botox/relleno previo. Es el mínimo legal y clínico para aplicar energía sobre la piel.

## Qué falta de esta pantalla

- [ ] Pestañas 9 (Consentimientos), 12 (Mensajes), 14 (Recetas), 15 (Seguimiento)
- [ ] Pestaña 5 — `quote&screen=list` (presupuestos), con su propio detalle
- [ ] `screen=unify` (unificador de duplicados) y `batch_executive` (asignación de cartera)
- [ ] Alta de paciente: campos del formulario de creación (sin crear ninguno)
- [ ] Cómo se cargan las fotos antes/después en la ficha (no aparecen en estas pestañas:
      probablemente dentro de Sesiones o en el módulo de fotos)

## Evidencia

`capturas/paciente/` — data, medical_history, stp, products_list, balance, appointments,
treatment_list, session_list, document_list, hc_campos.
