# Fase 3 — `/admin` en profundidad (capa SaaS)

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Ruta | `/admin/index.php?action=<accion>` |
| Método | Navegación `GET`, **solo lectura** |
| Alcance | 51 configuraciones catalogadas · 16 abiertas en detalle |
| Capturas | `capturas/admin/` (10 pantallas) |

## Cómo está armado

`/admin` es un **manager de configuración** aparte del circuito operativo. 51 configuraciones en
8 grupos. Las tarjetas no son links: son `article` con `onclick`, y las acciones se truncan a
12 caracteres (`mi_siap_settings` se ve como `mi_siap_set`). Rareza del original; no se replica.

| Grupo | Configuraciones | Registros destacados |
|---|---:|---|
| Mi SIAP | 6 | suscripción, tienda, ARCA, importación, Mercado Pago, configuración |
| Operación | 4 | 24 eventos automáticos · 28 campos de ficha médica · 11 consentimientos |
| Agenda y turnos | 5 | 27 equipos · 4 sucursales · Smart Booking · Service Hours |
| WhatsApp | 2 | 4 instancias conectadas |
| Personal | 4 | 157 usuarios · 15 perfiles · 3 categorías profesionales |
| Caja | 6 | 44 boxes · 44 conceptos de boxes · 27 medios de pago · 3 monedas |
| Clientes | 15 | 363 ciudades · 182 zonas · 70 barrios · 18 ocupaciones · 17 orígenes |
| Procedimientos y Productos | 9 | 469 procedimientos · 513 productos · 57 protocolos · 182 zonas de tratamiento |

---

## 1. Mi Subscripción — el modelo de negocio

| Dato | Valor |
|---|---|
| Estado | `ACTIVE` |
| Período | 06/10/2026 12:13 → 06/11/2026 12:13 (**mensual**) |
| Client ID | `cus_Qc3AfZ1YCnPO17` (formato Stripe) |
| E-mail de la cuenta | `mbcaballito@gmail.com` |
| Acción | `Administrar subscripción` |

### Módulos instalados — el producto es modular

`Alta Online` · `Autogestión` · `Body Mapping` · `Caller Screen` · `Comercial` · `DB Creator` ·
`Drive` · `Fidelización` · `Insumos` · `Landing pages` · `Mercado Pago` · `Recetas` ·
`SmartBooking` · `WhatsApp`

> El contador dice **16 módulos** y se listan **14**. Dos quedaron fuera de la vista (¿paginado,
> ¿ocultos por plan?). No inventar: hay que capturarlo en la próxima pasada.

**Implicancia comercial**: el producto no se vende entero, se vende **por módulos**. Nuestro clon
necesita feature flags por tenant desde el día uno, no como refactor posterior.

### Cuota de email — hay medición de uso

`E-Mails disponibles: 98 % — 98.460 de 100.000 disponibles`

O sea: **100.000 emails por período, 1.540 consumidos**. Es un modelo de **metered billing**
sobre el envío. Sin eso, el marketing masivo (newsletters + eventos automáticos) se vuelve un
costo sin control.

## 2. Tienda SIAP

Página comercial sin catálogo cargado: ofrece "servicios adicionales, entrenamiento oficial y
soporte prioritario" provistos por personal certificado de Freemind. Existe la estructura, no
hay productos. Es un **upsell manual**, no un marketplace transaccional.

## 3. Eventos automáticos — el motor de fidelización

**24 eventos, 10 activos y 13 inactivos.** Cada uno: descripción, variables disponibles,
plantilla de email asociada y switch de activación (94 inputs en la pantalla).

### Catálogo completo observado

| # | Evento | Variables (muestra) | Template |
|---|---|---|---|
| 1 | Alerta de seguimiento (interno) | `$cliente $fecha_alerta $usuario $mensaje $link_cliente` | — |
| 2 | Alta de Cliente | `$nombre $apellido $dni $email $telefono $fecha_nacimiento $operador` | Mail de Bienvenida |
| 3 | Alta de Cliente (interno) | `$id_cliente $nombre $apellido $consulta $cliente_link` | — |
| 4 | Alta de Usuario | `$usuario_nombre $usuario_email $nickname` | Alta de usuario |
| 5 | Asignación de turno | `$procedimiento $sucursal $direccion $fecha_hora $saldo…` | — |
| 6 | Asignación de turno a profesional | `$cliente_id $profesional_nombre $…` | Carga de turno al profesional |
| 7 | Carga de pago | `$importe $operador $metodo $saldo_total` | Carga de pago |
| 8 | Carga de sesión | `$profesional $tratamiento $fecha $comentarios_medico` | — |
| 9 | Confirmación de turno | `$tratamiento $sucursal $fecha_hora $saldo…` | — |
| 10 | Cumpleaños | `$nombre $apellido` | Cumpleaños |
| 11 | Envío de Receta | `$nombre $apellido` | — |
| 12 | Finalización de tratamiento | `$fecha $stringtratamientos` | — |
| 13 | Información de turnos futuros | `$tabla_turnos $operador` | Turnos futuros del cliente |
| 14 | Link de Pago | `$link` | Link de Pago |
| 15 | Modelo de presupuesto | `$numero_presupuesto $asesora $total_brut…` | Modelo de presupuesto |
| 16 | Nueva venta de tratamiento | `$tratamiento $zona $sesiones $valor` | — |
| 17 | Período sin atención | `$fecha_ultima_sesion $stringtratamientos` | — |
| 18 | Presupuesto pendiente | `$nombre $apellido` | — |
| 19 | Presupuesto sin seguimiento (interno) | `$presupuesto_id $vendedor $ultimo_seguimie…` | — |
| 20 | Recuperación de contraseña | `$nombre $apellido` | Recuperación de contraseña |
| 21 | Recuperación de contraseña Customer Portal | `$cliente_email $cliente_id` | Recuperación… Portal |
| 22 | Vencimiento de insumo (interno) | `$insumo $fecha_vencimiento $proveedor` | — |
| 23 | Vencimiento de presupuesto (interno) | `$presupuesto_id $asesora $nombre_p…` | Vencimiento de Presupuesto |

> Las variables son la **lista de campos del modelo de datos** dicha por el propio sistema.
> `$tratamiento $zona $sesiones $valor`, `$saldo_total`, `$comentarios_medico`, `$numero_presupuesto`.
> Esto vale más que cualquier inferencia nuestra.

**Lectura del negocio**: el motor cubre todo el ciclo — captación (alta), atención (turno,
sesión, receta), cobro (pago, link de pago), retención (cumpleaños, período sin atención,
presupuesto pendiente) y **operación interna** (vencimiento de insumos, seguimiento sin
contactar, presupuesto sin seguimiento). Es un CRM de retención, no solo un gestor.

## 4. Facturación ARCA

Pantalla de **certificados fiscales**. Columnas: Nombre · CUIT · Entorno · CSR · CRT · Estado ·
Vencimiento · Actualizado · Default.

Estado actual: **0 credenciales** ("Todavía no hay credenciales ARCA"). O sea, la clínica **no
está emitiendo factura electrónica desde SIAP**. La funcionalidad existe, el tenant no la usa.

> Para nuestro clon: ARCA es requisito de venta en Argentina, pero no es paridad de uso de este
> cliente. Dato relevante para priorizar.

## 5. Equipos (27)

26 activos, 1 inactivo. Nombres observados:

`Cama Solar` · `Cavix` · `CM SLIM` · `Criolipolisis` · `Dermapen` · `Electrodos` ·
`Emcontouring` · `EMTONE` · `Exilis 360` · `HIFU 14D` · `HIFU 22D` · `Lipolaser` · `Liposonix` ·
`Mio Up/Bio Roll` · `Ondas de choque` · `Presoterapia` · …

Cada equipo tiene **Service Hours** propio (plantilla de horario). Confirma que la agenda
modela **capacidad física por equipamiento**.

## 6. Sucursales y consultorios (4)

| ID | Sucursal | Dirección | Consultorios |
|---|---|---|---|
| 2 | Caballito | Colpayo 52 | 24 |
| 3 | Devoto | Asunción 4157 | 24 |
| 4 | Plaza Canning | Av. Mariano Castex 1277, Local 213/214 | 24 |
| 1 | Puerto Madero | — | 24 |

**96 consultorios en total.** Cada sucursal tiene su propio WhatsApp y email.

## 7. WhatsApp (4 instancias)

| Instancia | Número | ID |
|---|---|---|
| Mb canning | 5491171405131 | `instance93468` |
| MB ESTÉTICA & SALUD | 5491132608220 | `instance93469` |
| Mb Estetica Y Salud Devoto | 5491128251773 | `instance93467` |
| Mbpuertomadero | 5491156624402 | `instance92896` |

El patrón `instanceNNNNN` sugiere una **API de WhatsApp no oficial** (tipo Evolution/Baileys),
no WhatsApp Business API oficial. Decisión de producto importante para nuestro clon: la vía
oficial cuesta y tiene reglas distintas.

## 8. Personal y permisos

**15 perfiles** (13 activos). La columna "Permisos habilitados" cuenta permisos granulares:

| Perfil | Permisos | Usuarios |
|---|---:|---:|
| Administrador | 158 | 6 |
| Encargada de Sucursal | 144 | 6 |
| Recepción | 91 | 16 |
| Asesora Comercial | 68 | 10 |
| Medica | 37 | 1 |
| Marketing | 33 | 11 |
| Profesional | 32 | 94 |
| Operadora | 21 | 0 |

> **158 permisos granulares** en el perfil máximo y **157 usuarios**. El sistema de permisos es
> el activo más caro de replicar: no son roles fijos, son permisos asignables por perfil.

## 9. Caja y medios de pago

**28 medios de pago**, 16 activos. Mezcla del ecosistema argentino:

`Efectivo` · `NOTA DE CRÉDITO` · `Link T.Crédito Banco Galicia: 3 cuotas sin interés` ·
`Mercadopago QR 1 / 3 / 6 cuotas` · `Modo o App Bancaria: QR 1 / 3 cuotas` · …

Cada uno con **costo financiero %**. Más 44 boxes y 44 conceptos de boxes.

## 10. Vocabulario de negocio (lo más valioso del admin)

### Tipos de cliente — reglas duras del negocio

| Tipo | Regla asociada |
|---|---|
| Normal | — |
| **Baja comercial** | "No emitir llamados, no atender" |
| **Disconforme** | "Prestar especial atención al seguimiento" |
| **Falleció** | "Pedir identificación y notificar a sistemas" |
| **Legales** | "No atender, no contactar y remitir al estudio de la empresa" |
| **Solicita no ser contactada** | "Contactar sólo en casos excepcionales" |

> Esto es un CRM de clínica real: contempla fallecimiento, conflicto legal y pedido de no
> contacto. Cualquier clon "lindo" que ignore estas reglas no sirve para vender.

### Orígenes (17)

Instagram por sucursal (`@MBDEVOTO`, `@MB.CANNING`, `@MBPUERTOMADERO`, `@ESTETICAYSALUDMB`,
`@MBESTETICAYSALUD`), Facebook por sucursal, Google, WhatsApp, Referido por paciente, Paso por
la clínica, Canje de Instagram, Empleados de la compañía, Ya era paciente, Otro.

### Tipos de seguimiento (16)

`No contesta` · `Volver a llamar` · `Contacto efectivo` · `Número equivocado` ·
`Atiende contestador` · `Turno confirmado` · `Reclamo` · `Resolución de reclamo` ·
`Historia clínica previa` · `Interconsulta` · `Consulta nutricional` · `Recomendación` ·
`Recontacto` · `Control de calidad` · `No volver a contactar` · `Comentario`

Cada uno con un flag `Sí/No` (probablemente "cuenta como contacto efectivo" o "genera alerta").

### Consentimientos (11)

Informados, versionados, con hasta **34.557 caracteres**:

`HIFU` · `LIPOSONIX 18PRO` · `CM SLIM` · `Cama Solar` · `Faciales` · `Tratamientos médicos` ·
`Tratamientos general` **(una versión por sucursal: Caballito/PM/Canning y otra para Devoto)** ·
**`Consentimiento y autorización para el uso de imagen`** (30.931 caracteres)

> El consentimiento de uso de imagen es lo que habilita el módulo de fotos antes/después.

## Qué significa para nuestro producto

| Aprendizaje | Consecuencia de diseño |
|---|---|
| Licencia **por módulos** + cuota de email | El clon necesita *feature flags* por tenant y **medición de uso** desde el día uno |
| Permisos **granulares** (158) por perfil | RBAC con permisos atómicos, no roles hardcodeados |
| Agenda por **equipamiento** con Service Hours | El recurso agendable es el equipo/cabina, no solo la persona |
| 96 consultorios en 4 sucursales | Multi-sede es requisito, no extra |
| WhatsApp **no oficial**, 4 instancias | Decidir vía oficial vs no oficial es decisión de negocio, no técnica |
| ARCA existe pero **no se usa** | No bloquea la v1; sí bloquea vender a clínicas que facturan |
| Eventos automáticos como **motor de retención** | Es el diferencial del producto, no un extra |

## Pendiente de esta pantalla

- [ ] `hc_campos` (28): la tabla no devolvió filas, la vista usa otro layout. Requiere inspección.
- [ ] Los 2 módulos faltantes del contador (16 vs 14 listados).
- [ ] `mi_siap_settings`: datos de empresa, país, zona horaria.
- [ ] `agenda_settings`: intervalos, avisos, flags.
- [ ] `personal_settings`: política de passwords (clave para seguridad del clon).
- [ ] `mi_siap_import`: importación CSV.
- [ ] `customer_portal`: portal de clientes.
- [ ] `budget_pts_settings`: vencimientos de presupuestos.

## Evidencia

`capturas/admin/` — mi_siap, mi_siap_shop, eventos, arca_invoicing_settings, equipos,
sucursales, whatsapp_instances, perfiles, medios_pago, protocolos.
