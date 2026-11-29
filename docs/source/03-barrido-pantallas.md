# Fase 2 — Barrido de pantallas (27 vistas)

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Método | Navegación `GET` sobre la pantalla principal de cada controller · **solo lectura** |
| Alcance | 27 vistas: 18 controllers, 5 módulos legacy, reportes, newsletters, `/admin` |
| Capturas | `capturas/barrido/01-…` a `27-…` |

## Cómo leer este documento

Cada entrada registra: URL real, título, encabezados, columnas de la tabla principal, cantidad
de formularios/inputs, y botones. Es **superficial a propósito**: el objetivo del barrido es el
mapa, no el detalle. El detalle va en las fichas de Fase 3.

---

## 1. Operación diaria

### Recepción — `HomeCliente.php` (ya en `02-inventario.md`)
Tablero del día: turnos ±2 h con asistencia y saldo, agenda del profesional, menciones.

### `04-cashier` — Caja
`do.php?controller=cashier&screen=main` · "SIAP - Caja"

| Columna | ID · Fecha · Paciente · Concepto · Detalle · Importe · Cambio · `$` · Método · Saldo método |
|---|---|
| Botones | Nuevo movimiento · Balance actual · Reabrir periodo anterior |

Caja con **métodos de pago múltiples** y saldo por método. "Reabrir periodo anterior" implica
**cierre de caja por periodo**.

### `19-agenda` — Agendas
`modulos/agenda/index.php?action=agenda`

Vista por **procedimiento**, no por profesional. Columnas observadas (cabeceras de recursos):

`Depi Definitiva` · `Vivace` · `HIFU 25D - LIPOSONIX PRO MÁX` · `CM SLIM` · `Interconsulta` ·
`Consultorio Médico` · `LIPOSONIX` · `Exilis Doble` · `EMTONE` · `Bio Roll` · `Ultrason`

Vistas: Hoy · Día · Semana · Mes.

**Estados de turno detectados** (botones de acción): `Comentario` · `Sin tratamiento` ·
`Sin confirmar` · `Falta asistido` · `Falta visita` · `Inasistido`

> Esto confirma que la agenda está organizada por **equipamiento/cabina**, no solo por agenda
> profesional. Es un modelo de recursos físicos, no de calendario personal.

### `22-panel_atencion` — Sala de espera
`modulos/panel_atencion/`

Filtros: 1 h · 3 h · 6 h · 12 h · Reset. Acción: **Llamar por Caller Screen** → conecta con la
pantalla física de la sala.

### `18-caller_screen` — Pantalla de llamado
`do.php?controller=caller_screen&action=show` · página mínima (103 caracteres), sin formularios.
Es la vista pública que se proyecta en la sala.

### `21-boxes` — Boxes
`modulos/boxes/index.php`

Columna: Fecha · Box · Concepto · Importe · Usuario · Comentario. Botones: Nuevo movimiento ·
Resumen. Es **uso y facturación de cabinas**.

### `20-insumos` — Insumos de la sucursal
`modulos/insumos/ioinsumos.php`

Columna: Cod. · Insumo · Vencimiento · Cantidad. Acciones: Establecer requerimientos de la
sucursal · Retirar. **Control de stock con vencimientos.**

---

## 2. Pacientes

### `26-client-following` — Seguimientos
`do.php?controller=client&screen=following` — cuerpo casi vacío (150 caracteres): la página
carga por AJAX. Requiere pasada profunda en Fase 3.

### `13-client_databases` — Bases de clientes
`do.php?controller=client_databases&screen=main` · 17 formularios

**Segmentos prearmados de serie** (esto es oro para el modelo de datos y las reglas de negocio):

`Altas del día de hoy` · `Asesoramientos no asistidos` · `Cartera Pasiva` · `Clientes con saldo` ·
`Clientes sin tratamientos en ejecución` · `Clientes VIP` · `Cumpleaños del día` · `Hombres` ·
`Mujeres`

Botón: Crear base.

> Los segmentos revelan conceptos del dominio que no se ven en el menú: *asesoramiento*,
> *cartera pasiva*, *tratamiento en ejecución*, *VIP*. Cada uno implica reglas propias.

### `14-photo` — Búsqueda de fotografías
`do.php?controller=photo&screen=search` · Botones: Buscar · **Comparar**

El botón "Comparar" confirma **comparación antes/después**. Clave en estética.

### `15-drive` — Drive
`do.php?controller=drive&screen=show`

Columnas: Nombre · Tamaño · Usuario · Fecha. Acciones: subir (drag & drop), Eliminar
seleccionados. **Archivos compartidos por usuario**, con borrado.

### `16-prescription` — Biblioteca de recetas
`do.php?controller=prescription&screen=template_list` · Botones: Guardar · Nuevo

---

## 3. Cobros y facturación

### `05-invoice` — Facturación
Encabezados: "Facturación" · "Últimas facturas". Botón: Ver todas.

### `06-mercado_pago` — Mercado Pago
Encabezados: "Mercado Pago" · "Últimas órdenes". Integración de cobro online.

> En `/admin` aparece **"Facturación ARCA"** (ex AFIP): comprobantes fiscales electrónicos.
> Eso convierte a este producto en un sistema fiscalmente habilitado en Argentina.

---

## 4. Comercial

### `27-commercial-user` — Módulo comercial
`do.php?controller=commercial&screen=user`

Encabezados: Actividad de la cartera asignada · Cartera total asignada · **Embudo de
adquisición de clientes** · **Decantación de presupuestos** · Evolución de presupuestos por
cantidad · Evolución de presupuestos por importe · **Mis presupuestos con derivador** · **Mis
derivaciones** · Actividad comercial · Ventas · Producción.

Botones: Actualizar · **Sugerencias para la venta**.

> "Presupuesto", "derivador" y "derivaciones" son piezas de dominio que no aparecían en el
> menú. Un presupuesto puede **derivarse** a otra persona — es un flujo de venta interno.

`. Observación técnica: esta pantalla arrojó 49 errores de consola. JS roto o dependencias
faltantes. Documentar como deuda del original.

### `03-commercial` — sin `screen`
Devuelve 200 con cuerpo vacío: el controller exige `screen`.

### `12-landing_page` — Landing Pages
Botones: Copy · Guardar · Nuevo · 7 inputs. Constructor simple de landings, con código copiable.

### `11-contact_form` — Formularios de contacto
Columnas: Nombre · URL · **QR**. Cada formulario publica una URL y un QR.

### `24-newsletters` — Newsletters
Columnas: ID · Nombre · Modelo de e-mail · **Base** · E-mail de respuesta · Fecha.

Vincula plantilla + segmento de clientes. Botones: Nuevo · Guardar.

### `09-email_library` — Biblioteca de e-mails
Encabezados = **plantillas del sistema**, revelan flujos automatizados existentes:

`Confirmación de turno` · `Recuperación de contraseña` · `¡Bienvenido/a a SIAP!` · `Turnos
futuros` · `Asignación de atención a paciente` · `Alerta de seguimiento` · `Información de turno`

### `08-whatsapp` — WhatsApp
16 inputs, botón **Preparar**. Módulo de envío masivo / preparación de mensajes.

### `10-canned_text` — Textos prearmados
Lista simple (475 caracteres) con botón Nuevo. Respuestas rápidas.

---

## 5. Reportes

### `23-reportes` — Reportes
Agrupados por pilar:

| Grupo | Reportes vistos |
|---|---|
| Caja | Control de Caja · Notas de Crédito · Saldos detallados |
| Agenda | Agenda Detallada · Análisis de Agendas · Control de Ingreso |
| Clientes | Primeras consultas · Primeras consultas resumen · Primeros turnos de tratamiento |
| Otros pilares | Favoritos · Análisis · Información Básica · Insumos · Presupuestos · Producción · Saldos |

### `07-graphic-acquisition` — Adquisición
10 tablas, columnas Nombre · Producción, filtro de fechas. Es un reporte con **tablas cruzadas**,
no un gráfico. Existen también `production`, `activity`, `treatments`.

---

## 6. Administración — `/admin`

`admin/` · "SIAP - Administrador SIAP"

Secciones del menú:

`Mi SIAP` · `Configuración` · **`Facturación ARCA`** · `Importación de datos` ·
`Mercado Pago` · **`Mi Subscripción`** · **`Tienda SIAP`** · `Operación` ·
`BodyMapping templates` · **`Consentimientos`** · `Eventos automáticos`

### Por qué esto es lo más importante del barrido

| Sección | Qué implica |
|---|---|
| **Mi Subscripción** | el tenant gestiona **su propia suscripción al SaaS** → la capa de licencias está acá |
| **Tienda SIAP** | hay un **marketplace/tienda** de módulos o servicios |
| **Facturación ARCA** | comprobantes fiscales argentinos |
| **Consentimientos** | formularios de consentimiento informado versionados |
| **Eventos automáticos** | motor de automatizaciones (reglas → acciones) |
| **BodyMapping templates** | plantillas de mensajes para integraciones (probablemente API/webhooks) |
| **Importación de datos** | migración de datos de otras plataformas |

> **`/admin` es el hallazgo estratégico.** Ahí vive lo que hace que esto sea un SaaS vendible:
> suscripción, tienda, automatizaciones y cumplimiento. Es la primera prioridad de la Fase 5.

---

## Síntesis: lo que el barrido cambió

| Antes pensábamos | Después del barrido |
|---|---|
| Un gestor de turnos con historia clínica | Suite de 13 dominios con CRM, marketing, fiscal, stock y automatizaciones |
| Agenda por profesional | Agenda por **equipamiento/cabina** con estados de asistencia ricos |
| "Clonar la app" | Clonar el **modelo operativo** de una clínica de estética argentina |
| Multi-tenant invisible | **`/admin` lo expone**: suscripción, tienda, ARCA, automatizaciones |

## Pendiente

- [ ] Pass profundo: `client` (ficha del paciente y pestañas)
- [ ] Pass profundo: `agenda` (alta de turno, sin guardar)
- [ ] `/admin` completo: suscripción, tienda, eventos automáticos
- [ ] `following`, `messages`, `unify`, `batch_executive`
- [ ] Enumerar `case=` de `ajaxController.php` con el JS autenticado
- [ ] Reportes: abrir cada uno y registrar parámetros y columnas

## Evidencia

`capturas/barrido/` — 27 capturas full-page, una por vista.
