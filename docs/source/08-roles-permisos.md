# Fase 5 — Roles, permisos y alcance de datos

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Ruta | `/admin/index.php?action=perfiles` y `?action=perfiles&id=<id>` |
| Método | Lectura. Sin escrituras |
| Alcance | **161 permisos** disponibles · 15 perfiles · 3 perfiles contrastados |
| Capturas | `capturas/flujos/perfil-89.png` |

## Los 15 perfiles y su peso real

| ID | Perfil | Permisos | Usuarios | Estado |
|---|---|---:|---:|---|
| 89 | Administrador | **158** | 6 | Activo |
| 3 | Supervisor | 143 | 0 | Activo |
| 88 | Sebas Publicidad | 140 | 2 | Activo |
| 86 | Encargada de Sucursal | 144 | 6 | Activo |
| 4 | Recepción | 91 | 16 | Activo |
| 2 | Asesora Comercial | 68 | 10 | Activo |
| 91 | YÉSICA DEVOTO | 45 | 1 | Activo |
| 93 | DANIELA DEVOTO | 44 | 1 | Activo |
| 92 | YÉSICA DEVOTO | 38 | 0 | Inactivo |
| 90 | Medica | 37 | 1 | Activo |
| 87 | Mailen | 36 | 0 | Activo |
| 84 | Marketing | 33 | 11 | Activo |
| 5 | **Profesional** | 32 | **94** | Activo |
| 85 | Operadora | 21 | 0 | Activo |
| 1 | Administrador | 155 | 8 | Inactivo |

**Observaciones de gobierno de datos**:

- Hay **dos "Administrador"** (89 activo, 1 inactivo) y **dos "YÉSICA DEVOTO"** (91 activo, 92
  inactivo). Perfiles duplicados por persona: señal de que los perfiles se crean a mano por
  empleado en lugar de asignarse a roles.
- **`Profesional` tiene 94 de 157 usuarios con 32 permisos.** Es el rol que más gente usa y el más
  restringido: el diseño correcto.
- **`Supervisor` (143 permisos) no tiene ningún usuario**: rol creado y nunca usado.
- Perfiles con nombre de persona (`Mailen`, `Sebas Publicidad`, `DANIELA DEVOTO`) en lugar de rol.

## Estructura de permisos: 161 en 3 pestañas

| Pestaña | Contenido | Cantidad aprox. |
|---|---|---|
| **Accesos** | acciones: ver / cargar / borrar / administrar | ~40 |
| **Módulos** | acceso a pantallas y módulos del sistema | ~21 |
| **Reportes** | cada reporte es un permiso independiente | ~100 |

Que **cada reporte sea un permiso** es una decisión de producto fuerte: el reporte no es
"visible para quien puede ver el módulo", es un permiso propio.

## Accesos (catálogo completo observado)

### Lectura
`Ver agenda y turnos` · `Ver clientes de todas las carteras` · `Ver clientes de todas las
sucursales` · `Ver pagos y saldos` · `Ver plan terapéutico sugerido` · `Ver presupuestos y
procedimientos` · `Ver seguimientos` · `Ver tratamientos y sesiones` · `Ver / enviar mensajes` ·
`Ver y modificar datos de contacto de clientes`

### Escritura operativa
`Cargar turnos` · `Cargar sesiones` · `Cargar pagos` · `Cargar Notas de Crédito` ·
`Cargar seguimiento` · `Cargar/modificar clientes` · `Cambiar estado de clientes` ·
`Editar estados de tratamientos` · `Emitir comprobantes` · `Asignar Puntos` · `Documentos de
clientes` · `Mover pagos` · `Unificador de clientes` · `Reasignar Pacientes` ·
`Reasignar Presupuestos y Derivaciones`

### Peligrosas (permisos separados)
`Borrar Clientes` · `Borrar o editar cualquier sesión` · `Eliminar movimientos de cuenta
corriente` · `Desconvertir` · `Editar todos los Planes Terapéuticos Sugeridos`

### Reglas de negocio embebidas en el nombre del permiso
| Permiso | Regla que revela |
|---|---|
| **`Puede cargar sesiones a tratamientos con saldo`** | Por defecto **no** se puede cargar una sesión si el tratamiento tiene deuda. Es un control de cobranza. |
| **`Recibe seguimientos de reclamos`** | Los reclamos se **enrutan** a determinadas personas, no a un buzón genérico. |
| **`Selección de sucursal de ingreso`** | La sucursal activa es un permiso, no un filtro. |
| **`Puede cambiar cotización de monedas`** | Hay multi-moneda con cotización editable (3 monedas en admin). |
| **`Desconvertir`** | La conversión de presupuesto es **reversible**, con permiso explícito. |
| **`Ver clientes de todas las carteras` / `de todas las sucursales`** | Sin este permiso, el usuario ve **solo su cartera y su sucursal**. Hay *data scoping* por fila. |
| **`Permitir acceso a soporte`** | El personal de Freemind puede entrar a la cuenta del cliente: impersonación con consentimiento. |

> **`Ver clientes de todas las carteras` es la clave del multi-tenant interno**: el
> aislamiento no es solo por clínica (tenant), también por **cartera** y **sucursal** dentro de
> una misma clínica. Es un tercer nivel de scoping que casi ningún SaaS de este rubro tiene.

## Módulos (21 permisos)

`Bases de Clientes` · `Buscador de fotos` · `Caja` · `Caja - Acceso total` · `Comercial - General`
· `Comercial - Objetivos` · `Comercial - Usuario` · `Consentimientos` · `Edición de mails y
newsletters` · `Formularios de Contacto` · `Insumos - Administrador` · `Insumos - Usuario` ·
`Landing Pages Creator` · `Módulo de Gráficos` · `Reasignación de Pendientes` · `Recetas - Crear`
· `Recetas - Edición de templates` · `Recetas - Ver` · `Sala de espera y Caller Screen` ·
`SIAP Drive` · `WhatsApp`

Notar la granularidad interna: `Recetas` se parte en **Crear / Editar templates / Ver**, y
`Caja` tiene un nivel **Acceso total** adicional.

## Reportes (~100 permisos)

Agrupados por prefijo. Grupos observados:

| Grupo | Ejemplos |
|---|---|
| **Pilares** | Control de Caja · Notas de Crédito · Saldos detallados · Sesiones realizadas |
| **Agenda** | Agenda Detallada · Análisis de Agendas · Control de Ingreso · Primeras consultas · Primeros turnos de tratamiento · **Turnos Vs. Sesiones** · **Reporte TQP** |
| **Análisis** | Actividad diaria · Análisis de Equipos · de Grupos · de Personal · de Procedimientos · de Promociones · Circuito de Procedimientos · **Costos de personal** · **Rentabilidad por cliente / por forma de pago / por sesión** · Renovación de tratamientos |
| **Caja** | Balance de conceptos · Boxes · Caja Detallada · Cobranza x Sucursal · Facturas emitidas · Movimientos de caja eliminados · Órdenes Mercado Pago |
| **Clientes** | Cartera pasiva · Carteras de Clientes · Clientes sin ejecutivo · VIP · Cumpleaños · Leads · Listado · Mails para Newsletter · Posibles duplicados · Puntos · **Ranking de Clientes** · **Ranking de Referentes** |
| **Consultoría** | Especialidades - Clientes / Procedimientos / Sesiones |
| **Especiales** | Agenda Detallada Face And Body · Impuestos IVU · Listado de Presupuestos SD · Pagos agrupados por e-mail · Próximos turnos · Producción Detallada Tecnopiel · **Ranking de Clientes Face and Body** |
| **Información Básica** | Fichajes de Personal · Precios de productos · Precios de tratamientos · Protocolos |
| **Insumos** | Insumos Comprados / Detallados / Retirados · Valorizado de Stock |
| **Presupuestos** | Derivaciones · Listado · Procedimientos presupuestados · Productos en presupuestos |
| **Producción** | Orígenes · Producción por derivador · **Producción por referente** |
| **Seguimientos** | Clientes sin contacto efectivo · Detalle de Alertas · Reclamos · Seguimientos Diarios |
| **Tratamientos / Ventas** | Listado de Tratamientos · Procedimientos vendidos · Productos vendidos · Ventas por origen y especialidad |

**Lectura de producto**: este catálogo es el **verdadero módulo de inteligencia de negocio**, y es
la parte que más valor tiene para un dueño de clínica. Hay reportes de:
**rentabilidad** (por cliente, por forma de pago, por sesión), **ranking de referentes**,
**producción por derivador**, **costos de personal** y **circuito de procedimientos**.

## Matriz de roles (contraste real)

| Permiso crítico | Administrador | Recepción | Profesional |
|---|:--:|:--:|:--:|
| Cargar turnos | ✅ | ✅ | ❌ |
| Cargar sesiones | ✅ | ✅ | ✅ |
| Cargar pagos | ✅ | ✅ | ❌ |
| **Ver pagos y saldos** | ✅ | ✅ | **❌** |
| Emitir comprobantes | ✅ | ✅ | ❌ |
| Desconvertir | ✅ | ✅ | ❌ |
| Borrar clientes | ✅ | ❌ | ❌ |
| Eliminar movimientos de CC | ✅ | ❌ | ❌ |
| Asignar puntos | ✅ | ❌ | ❌ |
| Cargar sesiones a tratamientos con saldo | ✅ | ❌ | ❌ |
| Administración de Personal y Permisos | ✅ | ❌ | ❌ |
| Ver clientes de todas las carteras | ✅ | ✅ | ✅ |
| Módulo Caja | ✅ | ✅ | ❌ |
| Recetas - Crear | ✅ | ✅ | ❌ |
| Reportes habilitados | ~100 | ~70 | **7** |

### Lo que el contraste enseña

1. **El profesional no ve dinero.** No tiene `Ver pagos y saldos` ni `Caja`. Ve pacientes,
   sesiones, tratamientos y agenda — nada financiero. Es privacidad deliberada.
2. **Recepción es el rol más operativo y más expuesto**: maneja caja, pagos, comprobantes y
   puede desconvertir. Pero no borra ni edita movimientos.
3. **El profesional ve clientes de todas las carteras y sucursales** — al contrario de lo
   esperable: necesita ver al paciente en cualquier sede. El scoping por cartera aplica a
   comerciales, no a clínicos.
4. **Solo 7 reportes para el profesional**, todos operativos. Ninguno de rentabilidad.
5. Hay **dos niveles de "Caja"**: `Caja` y `Caja - Acceso total`. El acceso total es un permiso
   aparte, probablemente para ver cierres de todas las sucursales.

## Implicancias para nuestro producto

| Aprendizaje | Consecuencia |
|---|---|
| 161 permisos atómicos, cada reporte es uno | RBAC con permisos como datos, no como código. La UI debe agruparlos igual (Accesos / Módulos / Reportes) |
| **Tres niveles de scoping**: tenant → sucursal → cartera | El aislamiento de datos no es solo multi-tenant; hay que modelar sucursal y cartera por fila |
| `Puede cargar sesiones a tratamientos con saldo` | Las reglas de negocio sensibles son **permisos**, no configuraciones: se pueden habilitar por persona |
| Roles con nombre de persona | Oportunidad de mejora: nuestro clon debe separar **rol** de **usuario** |
| Perfiles duplicados e inactivos acumulados | Oportunidad: gestión de perfiles con historial y sin duplicados |
| Reportes = permisos | El catálogo de reportes es el producto de datos; hay que diseñarlo antes de construir |

## Pendiente

- [ ] Los ~100 reportes, uno por uno (parámetros y columnas) — es una fase propia
- [ ] Cómo se asigna perfil a usuario (pantalla `personal`)
- [ ] Impersonación de soporte (`Permitir acceso a soporte`): cómo opera Freemind
- [ ] Alcance real del scoping por cartera (¿solo lectura o también escritura?)
