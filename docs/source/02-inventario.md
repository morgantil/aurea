# Fase 2 — Inventario de módulos

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Sesión | Autenticada · **modo solo lectura** (no se crea, edita ni envía nada) |
| Cuenta | `arbetconsulting.arg@gmail.com` · rol con acceso total (ve Administración) |
| Estado | 🟡 Parcial: menú completo mapeado, pantallas internas pendientes |

## Identidad del producto

| Dato | Valor | Fuente |
|---|---|---|
| Producto | **SIAP** — "Sistema Integral de Administración de Pacientes" | logo y título |
| Vendor | **Freemind** (`freemind.miami`) | pie de página "by Freemind" |
| Licenciado a | Maria Berman | pie de página |
| Client ID | `cus_Qc3AfZ1YCnPO17` | pie de página |
| Sucursales | Caballito · Devoto · Plaza Canning · Puerto Maduro | menú de usuario |

> **El `Client ID` tiene formato de Stripe (`cus_…`).** Es una hipótesis fuerte de que la
> licencia y el cobro del SaaS corren por Stripe. A confirmar en Fase 5 revisando `/admin`.

## Arquitectura de navegación

Conviven **dos routers distintos**, lo que confirma que la app creció por capas:

| Router | Patrón | Ejemplo | Nota |
|---|---|---|---|
| Moderno (relativo) | `/do.php?controller=<C>&screen=<S>` | `do.php?controller=cashier&screen=main` | la mayoría del menú |
| Moderno (acción) | `/do.php?controller=<C>&action=<A>` | `do.php?controller=graphic&action=production` | pantallas de gráficos |
| Legacy | `/modulos/<modulo>/…` | `/modulos/agenda/index.php?action=agenda` | módulos viejos |
| Público | `/`, `/SetSession.php`, `/HomeCliente.php` | — | Fase 1 |
| Admin | `/admin` | — | árbol aparte, sin explorar |

## Menú principal (confirmado, 1.ª sesión)

| Grupo | Ítems |
|---|---|
| **Inicio** | `HomeCliente.php` |
| **Mensajes** | bandeja WhatsApp con no leídos (dropdown con clientes) |
| **Comercial** | `controller=commercial&screen=user&asesora=145` |
| **Sucursal** | Agendas · Insumos · Caja · Sala de espera · Caller Screen |
| **Informes** | Reportes · Adquisición · Producción · Actividad · Tratamientos |
| **Utilidades** | Newsletters · Biblioteca de correos · WhatsApp · Facturación · Mercado Pago · Bases de clientes · Asignación de Cartera · Reasignación de Pendientes · Unificador de Clientes · Buscador de fotos · Boxes · Textos prearmados · Formularios de contacto · Landing Pages Creator · Objetivos de venta · Drive · Biblioteca de recetas · Módulo de Insumos · Módulo de Autogestión |
| **Administración** | `/admin` |
| **Usuario** | Mi Agenda · Cambiar Contraseña · Fichar · Preferencias · [cambio de sucursal] · Ayuda · Salir |

## Controladores descubiertos

Cada `controller` es un dominio funcional. Esta tabla es el mapa para la Fase 3.

| Controller | screens / actions vistas | Dominio |
|---|---|---|
| `client` | `resume`, `following`, `messages`, `unify`, `batch_executive` | pacientes |
| `user` | `myschedule`, `password_change`, `punch`, `pendings_reassignment`, `editPrefs`, `set_session_office` | personal y sesión |
| `commercial` | `user`, `sales_targets` | ventas / asesoras |
| `cashier` | `main` | caja |
| `invoice` | `main` | facturación |
| `mercado_pago` | `main` | cobros online (AR) |
| `graphic` | `acquisition`, `production`, `activity`, `treatments` | reportes gráficos |
| `whatsapp` | `select` | mensajería |
| `email_library` | `list` | plantillas de correo |
| `canned_text` | `list` | textos prearmados |
| `contact_form` | `listForms` | formularios web |
| `landing_page` | `main` | constructor de landings |
| `client_databases` | `main` | segmentos de clientes |
| `photo` | `search` | buscador de fotos clínicas |
| `drive` | `show` | archivos |
| `prescription` | `template_list` | recetas |
| `customer_portal` | `setup` | autogestión del paciente |
| `caller_screen` | `show` | pantalla de llamado en sala |

## Módulos legacy (`/modulos/`)

| Módulo | Entrada | Función |
|---|---|---|
| `agenda` | `index.php?action=agenda` | agenda de turnos |
| `insumos` | `ioinsumos.php`, `index.php` | stock de insumos |
| `boxes` | `index.php` | boxes / cabinas |
| `panel_atencion` | `/` | sala de espera |
| `password_recovery` | `/` | recuperación (otro backend, AWS ALB) |
| `drive` | `files/<hash>` | almacenamiento de archivos |

## Qué muestra el home (pantalla `HomeCliente.php`)

Es un **tablero operativo del día**, no un dashboard de métricas:

1. **Buscador de cliente** (barra principal).
2. **Chips de pacientes recientes** con fecha y color por estado (verde / azul / celeste).
3. **"Turnos +/- 2 horas de las HH:MM"** — tabla con: Hora · Paciente · `?` · Asistido ·
   Inasistido · Cancelado · **Saldo**. Los estados son **radio buttons**: se marca asistencia
   desde acá. El saldo muestra deuda (se vio un caso en rojo).
4. **"Agenda de <profesional>"** — Hora · Paciente · Procedimiento · Consultorio.
5. **"Alertas y menciones de <profesional>"** — hilo de notas internas entre el equipo, con
   `@usuario`, fecha, icono de correo. Contenido clínico real (post-operatorios, indicaciones).
6. Chat de soporte Tawk.to flotante.

**Consecuencia de producto**: el home está diseñado para **recepción**, y la unidad de trabajo
es el turno del día, no el paciente. Eso define la prioridad de información del producto.

## Dominios funcionales detectados

Agrupados para el alcance de la v1:

| # | Dominio | Qué incluye |
|---|---|---|
| 1 | **Pacientes** | ficha, seguimiento, mensajes, unificación de duplicados, base de clientes |
| 2 | **Agenda** | turnos, profesionales, consultorios, 4 sucursales, asistencia |
| 3 | **Atención presencial** | sala de espera, panel de atención, pantalla de llamado |
| 4 | **Cobros** | caja, facturación, Mercado Pago, saldos por paciente |
| 5 | **Comercial** | asesoras, cartera asignada, pendientes, objetivos de venta |
| 6 | **Marketing** | newsletters, biblioteca de correos, WhatsApp, landings, formularios de contacto |
| 7 | **Fotos clínicas** | buscador de fotos, drive (antes/después) |
| 8 | **Clínico** | biblioteca de recetas |
| 9 | **Insumos** | stock, movimientos |
| 10 | **Infraestructura física** | boxes / cabinas |
| 11 | **Personal** | fichaje (entrada/salida), preferencias, agenda propia |
| 12 | **Paciente final** | portal de autogestión |
| 13 | **Reportes** | adquisición, producción, actividad, tratamientos |

## Mapa de indicios de producto

| Indicio | Lectura |
|---|---|
| "Asesora" en lugar de "vendedora", `batch_executive`, `sales_targets` | el producto trata la clínica como **negocio de venta**, no solo de atención |
| `client_databases` + `newsletters` + `landing_page` | suite de captación y fidelización incluida |
| `photo` + `drive` | fotos clínicas con búsqueda — clave en estética |
| `caller_screen` + `panel_atencion` | pantalla física en la sala de espera |
| `punch` (fichar) | control horario del personal |
| `customer_portal` (Autogestión) | el paciente reserva solo |
| `mercado_pago` | cobro online localizado para Argentina |
| `prescription` | recetas médicas/estéticas |

## Riesgos y observaciones

| # | Observación | Implicancia |
|---|---|---|
| 1 | El home muestra **nombres y notas clínicas reales** de pacientes | documentar estructura, nunca contenido; capturas con datos tapados |
| 2 | `Licensed to:` y `Client ID` visibles para el usuario final | el modelo de licencia se puede inferir; útil para nuestro diseño |
| 3 | Dos routers conviviendo | la app tiene deuda estructural; **no replicar** |
| 4 | Acciones peligrosas en el home (marcar asistencia, cambiar sucursal) | toda la sesión de recon va en **solo lectura**; no tocar radios ni toggles |
| 5 | `set_session_office` cambia el contexto de sucursal por GET | riesgo de estado; no ejecutar |

## Pendiente de inventariar (Fase 2, siguiente pasada)

- [ ] Pantallas internas de `client` (ficha del paciente, pestañas)
- [ ] `agenda`: vistas día/semana, alta de turno (sin guardar)
- [ ] `cashier` / `invoice` / `mercado_pago`
- [ ] `commercial` y `sales_targets`
- [ ] `photo` y `drive`
- [ ] `prescription`
- [ ] `customer_portal`
- [ ] `graphic` (4 reportes)
- [ ] `/admin` (probablemente la capa multi-tenant)
- [ ] Enumerar el resto de `case=` de `ajaxController.php` leyendo el JS autenticado

## Evidencia

| Archivo | Contenido |
|---|---|
| `capturas/home-01.png` | home completo, cuenta autenticada |
| `evidencia/session-state.json` | cookies de sesión — **vive en `~/.dsh/profiles/desktop/.playwright-mcp/`, NO en el repo** |

> **Borrar `session-state.json` al terminar el proyecto.** Es equivalente a una credencial.
