# Fase 6 — Modelo de datos funcional

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Método | Consolidación de la evidencia de fases 1 a 5. **Sin navegación nueva** |
| Alcance | 5 dominios, ~45 entidades, relaciones y reglas |
| Regla | Toda entidad y campo tiene evidencia. Lo inferido está marcado como **(inferido)** |

> Este documento describe **qué datos existen y cómo se relacionan**, no cómo implementarlos.
> El esquema físico es Fase 9.

---

## Núcleo: la cadena que sostiene el negocio

```
Paciente ──1:N──> Presupuesto ──1:N──> Ítem (procedimiento/producto, cantidad, valor)
                       │
                       │ (convertir, reversible con permiso)
                       ▼
                  Tratamiento ──1:N──> Sesión
                       │                   │
                       │                   └──N:1──> Profesional
                       ▼
                  Movimiento de cuenta (DÉBITO cargo / CRÉDITO pago)
                       │
                       └──N:1──> Pago / Comprobante
```

Y en paralelo, la operación diaria:

```
Paciente ──1:N──> Turno ──N:1──> Procedimiento
                    │
                    ├──N:1──> Profesional
                    ├──N:1──> Consultorio ──N:1──> Sucursal
                    └──N:1──> Equipo
```

---

## Dominio 1 — Organización y licencia

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Tenant (clínica)** | Client ID (`cus_…`), licenciatario, estado de suscripción, período, cuota de emails | `/admin` · Mi Subscripción |
| **Módulo contratado** | nombre (16: Alta Online, Autogestión, Body Mapping, Caller Screen, Comercial, DB Creator, Drive, Fidelización, Insumos, Landing pages, Mercado Pago, Recetas, SmartBooking, WhatsApp, …) | Mi Subscripción |
| **Sucursal** | ID, nombre, dirección, teléfono, WhatsApp, e-mail, consultorios, estado | `action=sucursales` · 4 registros |
| **Consultorio** | pertenece a sucursal (24 por sucursal = 96) | `sucursales` |
| **Equipo** | ID, nombre, service hours, estado (26 activos) | `action=equipos` |
| **Service Hours** | plantilla de horarios de atención + detalle | `action=service_hours` |
| **Moneda** | nombre, símbolo, conversión, estado (3) | `action=monedas` |

**Cardinalidad**: `Tenant 1—N Sucursal 1—N Consultorio`. `Equipo` y `Service Hours` son
transversales a sucursal (se listan globalmente, **(inferido)** disponibilidad por sucursal).

## Dominio 2 — Personas y acceso

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Usuario** | ID, nombre, apellido, e-mail, nickname, perfil, sucursal, estado (157) | `action=personal` |
| **Perfil** | ID, descripción, permisos habilitados, usuarios, estado (15) | `action=perfiles` |
| **Permiso** | 161, agrupados en Accesos / Módulos / Reportes | `action=perfiles&id=…` |
| **Categoría profesional** | nombre, tarifa base (3) | `action=categorias_medicos` |
| **Fichaje** | entrada/salida del personal | `user&screen=punch` |

**Cardinalidad**: `Perfil N—N Permiso` (tabla puente). `Usuario N—1 Perfil`, `Usuario N—1 Sucursal`.

**Regla de scoping (crítica)**: el acceso a datos se filtra por **sucursal** y por **cartera**
(usuarios sin `Ver clientes de todas las carteras` ven solo los suyos).

## Dominio 3 — Paciente

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Paciente** | nro_cliente, apellido, nombre, documento, **ID fiscal**, género, domicilio, ciudad, barrio, país, fecha_nacimiento, edad (derivada), teléfonos, e-mail, grupo, newsletter (flag), foto | ficha · pestaña Datos |
| **Tipo de cliente** | 6: Normal, Baja comercial, Disconforme, **Falleció**, **Legales**, **Solicita no ser contactada** — con regla de contacto | `action=tipos_cliente` |
| **Tag de cliente** | 7: visual con color; p. ej. `Paciente oncológica`, `No cancelar turno` | ficha · tags |
| **Origen** | 17: Instagram/Facebook por sucursal, Google, WhatsApp, referido, etc. | `action=origenes` |
| **Ocupación** | 18 | `action=ocupaciones` |
| **Canal** | 6 (contacto preferido) | `action=canales` |
| **Ciudad / Barrio** | 363 / 70 | `action=ciudades`, `action=barrios` |
| **Grupo de pacientes** | agrupaciones para formularios y reportes | `action=grupos_paciente` |

**Relaciones**:
`Paciente N—1 Tipo de cliente` · `Paciente N—N Tag` · `Paciente N—1 Origen` ·
`Paciente N—1 Asesora` (cartera) · `Paciente 1—N Seguimiento` · `Paciente 1—N Ficha médica` ·
`Paciente 1—N Documento` · `Paciente 1—N Foto` · `Paciente 1—N Movimiento` · `Paciente 1—N Puntos`

**Campos derivados**: `Edad` se calcula desde `fecha_nacimiento` (no se almacena).

## Dominio 4 — Clínico

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Ficha médica (formulario)** | id, nombre, descripción, estado; **multi-formulario por paciente** | `medical_history` · `hc_campos` |
| **Campo de ficha** | nombre, tipo (**texto largo, texto corto, lista, checks, sí/no, fecha, número**), opciones separadas por coma (27 campos configurados) | `hc_campos` |
| **Valor de campo** | por paciente y por ficha **(inferido)** | — |
| **PTS** | procedimiento, cantidad de sesiones, fecha sugerida, comentario | pestaña PTS |
| **Procedimiento** | ID, nombre, precio **por sucursal**, duración, costo, venta sugerida, grupo, especialidad, zona (469) | `action=tratamientos` |
| **Producto** | ID, nombre, precio por sucursal, comisión, insumo relacionado (513) | `action=productos` |
| **Protocolo** | ID, nombre, desde, hasta, ítems, valor (57) — **paquete cerrado** | `action=protocolos` |
| **Grupo de tratamiento** | 10 | `action=grupos_tratamiento` |
| **Especialidad** | 13 | `action=especialidades` |
| **Zona de tratamiento** | 182 (zonas anatómicas) | `action=zonas_tratamiento` |
| **Tipo de sesión** | 4 | `action=visitas_tipos` |
| **Consentimiento (plantilla)** | 11, con hasta 34.557 caracteres; incluye **uso de imagen** | `action=consentimientos` |
| **Receta** | plantilla + receta emitida por paciente | `prescription` |
| **Sesión** | ID, fecha, tratamiento, **profesional**, tipo | ficha · Sesiones |
| **Tratamiento comprado** | ID, tratamiento, **sesiones (cantidad)**, **valor**, estado, profesional | presupuesto convertido |

**Cardinalidad clave**:
`Procedimiento N—1 Zona` · `Procedimiento N—1 Grupo` · `Procedimiento N—1 Especialidad` ·
`Procedimiento N—N Sucursal` (precio por sucursal, **precio es una tabla aparte**) ·
`PTS por paciente 1—N` · `Tratamiento 1—N Sesión`

**Observación fuerte**: el **precio no vive en el procedimiento**, vive en
`precio_procedimiento_sucursal`. Lo mismo para productos. Y hay **venta sugerida** y **costo**:
el sistema guarda márgenes, no solo precios.

## Dominio 5 — Comercial y financiero

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Presupuesto** | id, nombre, estado (`PENDIENTE` / `CONVERTIDO` / `ANULADO`), asesor, **derivador**, sucursal, operador, fecha de emisión, **fecha de venta**, operador de venta, neto, total, saldo, comentarios | `quote` |
| **Ítem de presupuesto** | concepto (procedimiento + zona), cantidad, valor (**puede ser negativo**) | quote view |
| **Modificador** | tipo, descripción libre, valor % | alta de presupuesto |
| **Tratamiento** | generado al convertir; valor **prorrateado** | quote view |
| **Movimiento de cuenta** | ID, concepto, fecha, **tipo DÉBITO/CRÉDITO**, importe, saldo acumulado | quote view · balance |
| **Pago** | método, importe, operador, fecha | balance |
| **Medio de pago** | 28, con **costo financiero %** y estado | `action=medios_pago` |
| **Factura / comprobante** | emitido por paciente; integración **ARCA** (no usada por este tenant) | `invoice` · `arca_invoicing_settings` |
| **Orden de pago** | entidad propia (`proof_of_purchase&type=account`) | balance |
| **Caja** | movimientos, conceptos (13), cierre de período, balance por método | `cashier` |
| **Box** | 44 nombres + 44 conceptos; movimientos con importe y usuario | `boxes` |
| **Insumo** | código, nombre, vencimiento, cantidad; requerimientos por sucursal | `modulos/insumos` |
| **Puntos** | 8 conceptos de crédito/débito, 3 categorías, movimiento por paciente | `action=puntos_conceptos` |
| **Cartera** | asignación paciente ↔ asesora; reasignación masiva y de pendientes | `client&screen=batch_executive` |
| **Objetivo de venta** | por asesora / período | `commercial&screen=sales_targets` |
| **Reclamo** | concepto (12) + seguimiento | `action=conceptos_quejas` |
| **Seguimiento** | tipo (16), fecha, usuario, comentario; **polimórfico**: se asocia a paciente y opcionalmente a presupuesto | `following` |

**Cuatro conceptos económicos distintos** (no confundir): `neto` (antes de modificadores),
`total` (final), `saldo` (pendiente), `descuento` (línea negativa o modificador).

## Dominio 6 — Comunicación y captación

| Entidad | Campos observados | Evidencia |
|---|---|---|
| **Plantilla de e-mail** | nombre + cuerpo; biblioteca del sistema (bienvenida, confirmación, turnos futuros, recargo de clave, etc.) | `email_library` |
| **Evento automático** | 24, con **variables** (`$nombre`, `$saldo_total`, `$comentario_medico`, …), plantilla asociada, activo (10/24) | `action=eventos` |
| **Instancia WhatsApp** | 4: número, `instanceNNNNN`, estado, cola, cuenta default | `action=whatsapp_instances` |
| **Mensaje WhatsApp** | por paciente, no leídos, por instancia | home · mensajes |
| **Newsletter** | nombre, modelo de e-mail, **base (segmento)**, reply-to, fecha | `newsletters.php` |
| **Base de clientes (segmento)** | 19 segmentos prearmados con conteo, actualización y query propia | `client_databases` |
| **Landing page** | contenido + código | `landing_page` |
| **Formulario de contacto** | nombre, **URL pública**, **QR** | `contact_form` |
| **Texto prearmado** | respuestas rápidas | `canned_text` |

**Relación clave**: `Evento N—1 Plantilla de e-mail` y `Newsletter N—1 Segmento`.
El **segmento** es una entidad de primera clase (tiene nombre, query, conteo y fecha de
actualización), no un filtro guardado.

## Reglas de negocio que el modelo debe hacer cumplir

| # | Regla | Dónde se evidencia |
|---|---|---|
| R1 | El descuento es una **línea de ítem negativa** con concepto libre | quote #570 |
| R2 | Al convertir, el total se **prorratea** proporcionalmente entre tratamientos | #570: 13.384,62 + 14.000 + 14.615,38 = 42.000 |
| R3 | La caja es **partida doble**: DÉBITO = cargo, CRÉDITO = pago | movimientos del quote |
| R4 | **No se cargan sesiones a tratamientos con saldo** sin permiso explícito | permiso homónimo |
| R5 | La conversión es **reversible** (`Desconvertir`, con permiso) | permiso homónimo |
| R6 | El presupuesto **no se borra**, se anula (irreversible) | quote |
| R7 | Pacientes con tipo `Falleció` / `Legales` / `Solicita no ser contactada` **no se contactan** | tipos de cliente |
| R8 | Los tags de contraindicación (oncológica, alérgica) se muestran antes de tratar | ficha · tags |
| R9 | El acceso a datos se filtra por **sucursal** y **cartera** | permisos de scoping |
| R10 | Cada reporte es un **permiso** independiente | perfiles |
| R11 | La **fecha de venta** es un evento distinto de la fecha de emisión | quote view |
| R12 | La **sesión** tiene profesional propio, distinto del que vendió | quote view |

## Entidades dudosas o sin evidencia suficiente

| Tema | Estado |
|---|---|
| Relación exacta `Turno ↔ Tratamiento` | No observada. ¿Un turno consume una sesión de un tratamiento? **(inferido: sí)** |
| `Equipo` por sucursal | Equipos se listan globalmente; ¿se comparten entre sucursales? **Sin evidencia** |
| `Comisión` | Productos tienen "comisiones" y hay "derivador"; la tabla de liquidación no se observó |
| Auditoría / log de cambios | No visible en admin. **Probablemente inexistente** |
| `Foto` clínica | Existe buscador y "Comparar", pero no se vio la entidad ni su vínculo con sesión/tratamiento |
| Puntos: quién los asigna y cuándo | Hay permiso `Asignar Puntos` y conceptos, pero no el evento que los genera |
| `Reclamo` | Conceptos observados; entidad y flujo no abiertos |

## Núcleo mínimo para una v1 (propuesta, se cierra en Fase 8)

Si hubiera que construir en 3 etapas, el orden que el modelo sugiere:

1. **Operación**: Paciente · Turno · Agenda (sucursal, consultorio, equipo, profesional) ·
   Procedimiento · Precio por sucursal · Sesión.
2. **Dinero**: Presupuesto · Ítem · Conversión con prorrateo · Tratamiento · Movimiento
   (partida doble) · Medio de pago · Caja.
3. **Inteligencia y retención**: Segmentos · Eventos automáticos · Seguimiento · Reportes clave
   (rentabilidad por cliente, por forma de pago, por sesión).

Lo demás (marketing, landings, drive, WhatsApp, insumos, boxes, fichaje) puede venir después:
es valioso pero **no es el corazón operativo**.

## Evidencia

Consolidado de: `01-superficie-publica.md` · `02-inventario.md` · `03-barrido-pantallas.md` ·
`04-admin.md` · `05-ficha-paciente.md` · `06-presupuestos.md` · `07-cadena-comercial.md` ·
`08-roles-permisos.md`.
