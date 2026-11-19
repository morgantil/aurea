# AUREA — Análisis funcional v1.0

| Campo | Valor |
|---|---|
| Versión | 1.0 — borrador para revisión |
| Fecha | Noviembre 2026 |
| Autor | ARBET |
| Reemplaza a | — |
| Documentos relacionados | *Manual de arquitectura v1.0* · *Modelo UX/UI v1.0* · *Flujo de codificación* |

## Propósito y uso

Este documento es la **fuente de verdad funcional** del producto. Define qué hace el sistema,
con qué reglas y cómo se verifica que está hecho.

Los prompts del flujo de codificación lo citan por módulo y por identificador (por ejemplo
`AGE-12`). **Si un requisito no está acá, no se implementa.** Si al construir aparece una
necesidad no listada, se anota en `docs/pendientes.md` y se incorpora en una versión siguiente
de este documento.

## Convenciones

**Identificadores**: `<MÓDULO>-<NN>` con numeración de dos dígitos. No se reutilizan números.

**Prioridad** (MoSCoW):
- **Must** — sin esto la versión no se puede poner en producción.
- **Should** — importante, puede esperar una iteración.
- **Could** — deseable.
- **Won't (v1)** — explícitamente fuera de esta versión.

**Criterio de aceptación**: siempre verificable por una prueba automatizada o por un
procedimiento manual explícito. Los requisitos sin criterio no están terminados.

**Alcance de la v1**: los requisitos marcados *Won't (v1)* existen para dejar constancia de lo
que se decidió no hacer.

## Índice de módulos

| Código | Módulo | Requisitos | Estado |
|---|---|---|---|
| RT | Reglas transversales | 14 | ✅ escrito |
| PLT | Plataforma SaaS | 12 | ✅ escrito |
| IAM | Identidad, acceso y permisos | 14 | ✅ escrito |
| ORG | Organización | 10 | ✅ escrito |
| AUD | Auditoría y cumplimiento | 8 | ✅ escrito |
| CLI | Clientes y personas | 17 | ✅ escrito |
| CAT | Catálogo y precios | 10 | ✅ escrito |
| AGE | Agenda, recursos y atención | 20 | ✅ escrito |
| VTA | Ventas y presupuestos | 15 | ✅ escrito |
| PLN | Planes y derechos de consumo | 10 | ✅ escrito |
| FIN | Finanzas, cuenta corriente y caja | 20 | ✅ escrito |
| COB | Cobros online y fiscal | 10 | ✅ escrito |
| REG | Registros y fichas | 12 | ✅ escrito |
| DOC | Archivos y fotos | 8 | ✅ escrito |
| COM | Comunicación y automatizaciones | 10 | ✅ escrito |
| RET | Retención, CRM y fidelización | 9 | ✅ escrito |
| CMS | Comisiones y honorarios | 7 | ✅ escrito |
| INV | Inventario e insumos | 8 | ✅ escrito |
| RRH | Personal y profesionales | 8 | ✅ escrito |
| REP | Reportes y analítica | 12 | ✅ escrito |
| CPL | Copiloto de IA | 8 | ✅ escrito |
| POR | Portal del cliente y app | 8 | ✅ escrito |
| INT | Integraciones, API y datos | 7 | ✅ escrito |
| | **Total** | **243** | |

---

# RT — Reglas transversales

Aplican a todos los módulos. Un requisito de módulo que las contradiga está mal escrito.

**RT-01 · Aislamiento por negocio** *(Must)*
Toda tabla de negocio lleva `tenant_id` y se protege con RLS forzada. Ninguna consulta puede
devolver datos de otro negocio, ni siquiera ante un error de programación.
→ Aceptación: el verificador `check-rls` falla si una tabla de negocio no cumple; la suite de
aislamiento prueba lectura y escritura cruzadas en cada tabla.

**RT-02 · Pertenencia a sucursal** *(Must)*
Toda operación pertenece a una sucursal y respeta su zona horaria. La vista consolidada de varias
sucursales depende del alcance del permiso del usuario.
→ Aceptación: un turno, un movimiento o un documento no pueden existir sin sucursal; un usuario
sin alcance multi-sucursal recibe solo su sede.

**RT-03 · Dinero exacto** *(Must)*
Los importes se representan en enteros de la unidad menor y moneda ISO. Prohibido el punto
flotante. Existe una única función de redondeo y un único algoritmo de prorrateo.
→ Aceptación: propiedades con `fast-check` — la suma de las partes prorrateadas es exactamente el
total, ninguna parte difiere en más de una unidad y el resultado es determinístico.

**RT-04 · Inmutabilidad de lo económico** *(Must)*
Libro mayor, movimientos de consumo, movimientos de stock y bitácora son de solo inserción. Las
correcciones se hacen con un asiento de reversa que referencia al original.
→ Aceptación: `UPDATE` y `DELETE` sobre esas tablas fallan para el rol de aplicación.

**RT-05 · Versionado de lo que cambia con el tiempo** *(Must)*
Precios, plantillas de formulario, consentimientos, comisiones y cotizaciones de moneda conservan
versión y vigencia. Cambiar el valor actual no altera hechos pasados.
→ Aceptación: modificar el precio de un servicio no modifica ninguna venta anterior; una venta
muestra el precio vigente al momento de la operación.

**RT-06 · Idempotencia** *(Must)*
Toda escritura acepta una clave de idempotencia. La misma clave con la misma huella devuelve la
misma respuesta; la misma clave con huella distinta devuelve `422`.
→ Aceptación: repetir un cobro con la misma clave no genera dos movimientos.

**RT-07 · Eventos de dominio** *(Must)*
Todo cambio relevante publica un evento por el outbox dentro de la misma transacción. Los
consumidores son idempotentes y reintentables.
→ Aceptación: si la transacción falla, el evento no se publica; si el consumidor se reinicia, no
duplica efectos.

**RT-08 · Auditoría** *(Must)*
Todo cambio relevante y todo acceso a datos sensibles deja registro: quién, cuándo, sobre qué
entidad, qué cambió (valor anterior y posterior) y motivo cuando corresponda.
→ Aceptación: se puede reconstruir la historia de un precio, un permiso y un consentimiento.

**RT-09 · Permisos por acción, recurso y alcance** *(Must)*
Un permiso se define por la acción, el recurso y el alcance (propio, cartera, sucursal, varias
sucursales, negocio). Se evalúa en el servidor en cada petición.
→ Aceptación: ocultar un botón no impide la operación; un endpoint sin permiso declarado no pasa
la verificación.

**RT-10 · Listados en servidor** *(Must)*
Todos los listados paginan y filtran en el servidor, por cursor. El cliente no filtra colecciones
completas.
→ Aceptación: con 50.000 clientes cargados, la primera página responde dentro del objetivo de
rendimiento y el navegador no recibe más filas que las de la página.

**RT-11 · Núcleo sin vocabulario de rubro** *(Must)*
El núcleo no contiene palabras del rubro (paciente, tratamiento, sucursal médica). Usa términos
neutros y los traduce por el diccionario de terminología del pack.
→ Aceptación: buscar "paciente" en `packages/modules/*` no devuelve coincidencias en el núcleo.

**RT-12 · La IA asiste, el sistema calcula** *(Must)*
El copiloto elige herramientas y filtros; nunca genera consultas SQL ni calcula cifras. Toda
acción que modifica datos requiere confirmación humana explícita.
→ Aceptación: las cifras del copiloto coinciden con el reporte equivalente; una instrucción
maliciosa embebida en un dato no altera el comportamiento.

**RT-13 · Localización por negocio** *(Should)*
Moneda, idioma, formatos de fecha y reglas impositivas se resuelven por negocio y entidad legal,
con valores por defecto de plataforma.
→ Aceptación: dos negocios con distinta moneda ven importes y fechas en su formato.

**RT-14 · Datos sensibles** *(Must)*
Los datos de salud se cifran a nivel aplicación y su acceso requiere permiso más relación
asistencial. Los accesos excepcionales exigen motivo y quedan auditados.
→ Aceptación: un usuario sin relación asistencial no accede a la ficha aunque tenga el permiso de
módulo; el intento queda registrado.

---

# PLT — Plataforma SaaS

El producto como servicio: negocios, planes, módulos y operación de la plataforma. Es la capa que
AUREA usa para vender y sostener el producto, no la que usa la clínica.

**PLT-01 · Alta de negocio** *(Must)*
Crear un negocio completo en una transacción: registro del negocio, ruta (subdominio), estado
inicial `provisioning` y emisión del evento `TenantProvisioned`. La creación de entidad legal,
sucursal inicial, administrador y datos del pack ocurre en consumidores posteriores.
→ Aceptación: el alta responde en menos de 10 segundos; si un consumidor falla, el negocio queda
en `provisioning` con el error visible y el alta es reintentable.

**PLT-02 · Ruta del negocio** *(Must)*
Cada negocio tiene subdominio único, con lista de reservados y validación de formato. Un negocio
puede tener además dominio propio.
→ Aceptación: un subdominio repetido o reservado se rechaza con error de dominio estable; el
dominio propio se verifica antes de activarse.

**PLT-03 · Resolución por host** *(Must)*
La petición se enruta al negocio según el subdominio o dominio propio, con caché invalidable por
evento.
→ Aceptación: dos negocios en el mismo proceso no comparten contexto; un host desconocido
devuelve error claro sin filtrar la existencia de otros negocios.

**PLT-04 · Estados del negocio** *(Must)*
Estados: `provisioning`, `active`, `read_only`, `suspended`, `closed`. `suspended` y `closed`
rechazan operaciones; `read_only` permite consulta y bloquea escritura.
→ Aceptación: un negocio suspendido no puede iniciar sesión ni escribir; el mensaje explica el
motivo.

**PLT-05 · Planes y límites** *(Must)*
Catálogo de planes con límites (sucursales, usuarios, almacenamiento, envíos, consultas de
copiloto). El plan define el techo; los módulos definen las capacidades.
→ Aceptación: superar un límite devuelve error de dominio con el límite y el consumo actual.

**PLT-06 · Módulos contratados** *(Must)*
Activación de módulos por negocio, con dependencias declaradas. Un módulo activo exige sus
dependencias activas.
→ Aceptación: activar `CPL` sin `REP` falla con error estable; desactivar un módulo con datos
asociados solo lo oculta, no lo destruye.

**PLT-07 · Feature flags** *(Must)*
Interfaz `isEnabled(feature, contexto)` con implementación sobre tablas, compatible con
OpenFeature.
→ Aceptación: activar una bandera no requiere desplegar; el cambio se refleja en la siguiente
petición.

**PLT-08 · Consola de operadores** *(Must)*
Listado y búsqueda de negocios con estado, plan, consumo y salud; ficha de negocio con historial
de cambios de plan y módulos.
→ Aceptación: se puede encontrar un negocio por nombre, subdominio o identificador; la ficha
muestra el historial de altas y bajas de módulos.

**PLT-09 · Uso y métricas por negocio** *(Should)*
Consumo medible por negocio y período: usuarios activos, almacenamiento, envíos, consultas de
copiloto y errores.
→ Aceptación: el reporte de uso coincide con los contadores internos del período.

**PLT-10 · Suspensión y reactivación** *(Must)*
Suspender por falta de pago o decisión operativa, con motivo y auditoría. La reactivación
restituye el estado anterior.
→ Aceptación: suspender y reactivar no pierde configuración ni datos; queda el registro de ambas
acciones con su motivo.

**PLT-11 · Cierre de cuenta y exportación** *(Should)*
Solicitud de exportación completa de los datos del negocio y proceso de cierre con período de
gracia.
→ Aceptación: la exportación incluye todas las entidades del negocio en formato abierto; el cierre
no afecta a otros negocios.

**PLT-12 · Aislamiento de la consola** *(Must)*
La consola de plataforma es una experiencia separada del back-office: otro dominio, otras
credenciales y otra sesión.
→ Aceptación: un operador no puede operar el back-office de un negocio sin una sesión de soporte
autorizada; un usuario de negocio no accede a la consola.

---

# IAM — Identidad, acceso y permisos

**IAM-01 · Usuarios** *(Must)*
Alta, edición y baja lógica de usuarios con estado (`invited`, `active`, `suspended`). Un usuario
pertenece a un negocio; puede tener acceso a una o varias sucursales.
→ Aceptación: un usuario suspendido no inicia sesión; su historial se conserva.

**IAM-02 · Autenticación con contraseña** *(Must)*
Contraseña almacenada con `argon2id`. Política por longitud mínima, no por composición de
caracteres. Bloqueo progresivo por intentos fallidos.
→ Aceptación: cinco intentos fallidos en un minuto activan espera creciente; el hash nunca es
reversible.

**IAM-03 · Segundo factor** *(Must)*
TOTP obligatorio para perfiles administrativos y opcional para el resto.
→ Aceptación: un administrador sin segundo factor configurado no puede completar el ingreso.

**IAM-04 · Passkeys** *(Could)*
Registro de passkey como segundo factor o como método principal.
→ Aceptación: un dispositivo registrado ingresa sin contraseña y puede revocarse individualmente.

**IAM-05 · Sesiones y dispositivos** *(Must)*
Listado de sesiones activas por usuario con dispositivo, IP y último uso; revocación individual y
masiva. La sesión web usa cookie `HttpOnly`, `Secure` y `SameSite`.
→ Aceptación: revocar una sesión expulsa al usuario en la siguiente petición.

**IAM-06 · Roles y permisos** *(Must)*
Permisos compuestos por acción, recurso y alcance, administrables como datos. Roles agrupables y
asignables por sucursal.
→ Aceptación: un mismo usuario puede tener roles distintos en dos sucursales y el sistema aplica
el que corresponde al contexto activo.

**IAM-07 · Asignación por sucursal** *(Must)*
El rol se asigna con alcance: una sucursal, varias o todo el negocio.
→ Aceptación: cambiar el alcance de un usuario modifica sus datos visibles en la siguiente
petición, sin reasignar permisos.

**IAM-08 · Invitaciones** *(Must)*
Alta por invitación con enlace de un solo uso y vencimiento; el usuario define su contraseña.
→ Aceptación: un enlace usado o vencido no permite el alta; reenviar la invitación invalida la
anterior.

**IAM-09 · Recuperación de contraseña** *(Must)*
Circuito por correo con token de un solo uso y vencimiento corto, con auditoría.
→ Aceptación: el token no se puede reutilizar; la recuperación no revela si el correo existe.

**IAM-10 · Política de contraseñas** *(Must)*
Longitud mínima, verificación contra listas de contraseñas comprometidas cuando sea posible, y
duración configurable para perfiles administrativos.
→ Aceptación: una contraseña de la lista negra se rechaza con mensaje claro.

**IAM-11 · Aprobaciones para acciones sensibles** *(Should)*
Acciones como eliminar movimientos, otorgar descuentos sobre el tope o acceder a datos clínicos
sin relación asistencial pueden requerir aprobación de otro usuario.
→ Aceptación: la acción queda pendiente hasta la aprobación y no se ejecuta por vías alternativas.

**IAM-12 · Impersonación de soporte** *(Must)*
El operador puede abrir una sesión de soporte sobre un negocio con consentimiento, motivo
declarado, duración limitada y banner visible.
→ Aceptación: toda acción ejecutada en esa sesión queda atribuida al operador y al negocio; al
vencer, la sesión se cierra.

**IAM-13 · Credenciales de servicio** *(Should)*
Tokens con alcance y vencimiento para integraciones, revocables.
→ Aceptación: un token revocado deja de funcionar de inmediato; el alcance declarado limita los
endpoints accesibles.

**IAM-14 · Registro de accesos** *(Must)*
Ingresos, egresos, intentos fallidos y accesos a datos sensibles quedan registrados con contexto.
→ Aceptación: se puede responder "quién accedió a la ficha de este cliente y cuándo".

---

# ORG — Organización

**ORG-01 · Entidad legal** *(Must)*
Razón social, identificador fiscal, domicilio y condición impositiva. Un negocio puede tener más
de una entidad legal.
→ Aceptación: una sucursal no puede quedar sin entidad legal vigente; el cambio de entidad deja
historial.

**ORG-02 · Sucursal** *(Must)*
Nombre, dirección, contactos, zona horaria IANA, entidad legal y estado. Una sucursal con datos
asociados solo se desactiva.
→ Aceptación: desactivar una sucursal con turnos futuros exige resolverlos antes.

**ORG-03 · Horarios y feriados** *(Must)*
Horario de atención por sucursal, con feriados por país y calendario propio.
→ Aceptación: un turno fuera de horario requiere permiso explícito o se rechaza.

**ORG-04 · Zona horaria** *(Must)*
Cada sucursal declara su zona; toda fecha de negocio se interpreta en esa zona y se almacena en
UTC.
→ Aceptación: dos sucursales en zonas distintas muestran el mismo turno en su hora local
correcta, incluido el cambio de horario estacional.

**ORG-05 · Configuración en cascada** *(Must)*
Configuración por plataforma, negocio y sucursal; gana la más específica. La lectura informa el
valor y su origen.
→ Aceptación: cambiar un valor en el negocio afecta a las sucursales que no lo sobreescribieron.

**ORG-06 · Diccionario de terminología** *(Must)*
Claves de vocabulario (`party.singular`, `appointment.singular`, `resource.singular`…) con valores
por negocio y respaldo al pack.
→ Aceptación: un negocio de otro rubro renombra sus entidades sin cambios de código.

**ORG-07 · Recursos físicos** *(Must)*
Consultorios, cabinas y equipos, con disponibilidad y horario propio cuando corresponda.
→ Aceptación: un recurso desactivado no se ofrece al agendar.

**ORG-08 · Agrupación de sucursales** *(Could)*
Agrupaciones para reportes y permisos por zona o marca.
→ Aceptación: un permiso otorgado sobre un grupo aplica a sus sucursales activas.

**ORG-09 · Numeraciones** *(Must)*
Secuencias por sucursal y entidad legal para comprobantes y documentos, sin huecos ni repeticiones.
→ Aceptación: dos emisiones simultáneas no obtienen el mismo número.

**ORG-10 · Vista consolidada** *(Should)*
Consolidado multi-sucursal de indicadores, con filtro por sucursal y permiso de alcance.
→ Aceptación: un usuario sin alcance multi-sucursal no ve el consolidado ni por URL directa.

---

# AUD — Auditoría y cumplimiento

**AUD-01 · Bitácora de cambios** *(Must)*
Registro inmutable por entidad: actor, fecha, acción, valores anterior y posterior, motivo cuando
corresponda.
→ Aceptación: `UPDATE` y `DELETE` sobre la bitácora fallan; el registro sobrevive al borrado
lógico de la entidad.

**AUD-02 · Consulta de auditoría** *(Must)*
Búsqueda por entidad, actor, fecha, sucursal y tipo de acción, con paginación en servidor.
→ Aceptación: se puede reconstruir la historia completa de una entidad en una sola vista.

**AUD-03 · Detalle de cambios** *(Must)*
Vista de diferencias campo por campo, con valores anteriores y posteriores.
→ Aceptación: un cambio de precio muestra el valor anterior, el nuevo, quién y cuándo.

**AUD-04 · Accesos a datos sensibles** *(Must)*
Registro de cada lectura de ficha clínica, documento o consentimiento, con usuario, relación
asistencial y motivo cuando sea excepcional.
→ Aceptación: se puede responder por qué usuario accedió a la ficha de un cliente.

**AUD-05 · Sesiones de soporte** *(Must)*
Registro de impersonaciones con operador, negocio, motivo, duración y acciones ejecutadas.
→ Aceptación: el reporte de soporte lista todas las sesiones y sus acciones.

**AUD-06 · Integridad de la bitácora** *(Should)*
Verificación periódica de que la bitácora no fue alterada (encadenamiento de huellas).
→ Aceptación: un comando informa si hay filas alteradas o faltantes.

**AUD-07 · Retención** *(Should)*
Plazos de retención por tipo de registro, con purga programada y constancia de la purga.
→ Aceptación: la purga no elimina registros dentro del plazo legal ni deja huecos silenciosos.

**AUD-08 · Exportación de auditoría** *(Should)*
Exportación filtrada de la bitácora para auditorías externas.
→ Aceptación: la exportación coincide con la consulta en pantalla para el mismo filtro.

---

# CLI — Clientes y personas

La persona es la entidad central del sistema: todo cuelga de ella. El núcleo la llama `party`; el
pack de estética la muestra como "paciente" mediante el diccionario de terminología.

**CLI-01 · Alta de cliente** *(Must)*
Alta con nombre, apellido, tipo y número de documento y un canal de contacto; el resto es opcional.
→ Aceptación: el alta se completa en menos de 30 segundos; sin nombre ni apellido se rechaza sin
perder lo cargado.

**CLI-02 · Datos personales y de contacto** *(Must)*
Nombre, apellido, documento, identificador fiscal, fecha de nacimiento (con edad derivada), género,
domicilio, ciudad, barrio, país, teléfonos, correo, ocupación y canal preferido.
→ Aceptación: teléfonos y correos se normalizan; una fecha de nacimiento futura se rechaza.

**CLI-03 · Detección de duplicados** *(Must)*
Al alta y en la edición se comparan documento exacto y coincidencia aproximada de nombre con
teléfono. No bloquea: advierte mostrando las coincidencias.
→ Aceptación: un documento ya existente siempre genera advertencia; se puede continuar dejando
constancia de la revisión.

**CLI-04 · Unificación de duplicados** *(Should)*
Fusiona dos registros conservando historial, turnos, ventas y documentos en el principal; el
secundario queda como alias.
→ Aceptación: no se pierde ninguna referencia; la fusión queda auditada y puede deshacerse por
registro.

**CLI-05 · Etiquetas de cliente** *(Must)*
Etiquetas con color, definidas por el negocio, visibles en ficha y listados, usables como alerta
operativa.
→ Aceptación: una etiqueta marcada como clínica se muestra antes de iniciar una sesión.

**CLI-06 · Tipos de cliente y reglas de contacto** *(Must)*
Estados con regla asociada: normal, baja comercial, disconforme, fallecido, en legales, solicita no
ser contactado.
→ Aceptación: un cliente con "no contactar" no recibe comunicaciones automáticas ni entra en
campañas; el bloqueo es verificable en el envío.

**CLI-07 · Origen del cliente** *(Should)*
Origen configurable, con detalle de campaña o referente cuando corresponda.
→ Aceptación: los reportes agrupan por origen; el campo puede volverse obligatorio por
configuración del negocio.

**CLI-08 · Cartera y responsable** *(Must)*
Asignación de un responsable comercial, con reasignación individual y masiva.
→ Aceptación: un usuario sin el alcance "todas las carteras" solo ve y opera los suyos.

**CLI-09 · Timeline de actividad** *(Should)*
Línea de tiempo unificada del cliente: turnos, ventas, pagos, comunicaciones, documentos y accesos.
→ Aceptación: se muestra ordenada y paginada en servidor; no se carga completa en el navegador.

**CLI-10 · Búsqueda y filtros** *(Must)*
Búsqueda por nombre, documento, teléfono, correo e identificador fiscal; filtros por etiqueta,
tipo, origen, sucursal y responsable.
→ Aceptación: con 50.000 clientes cargados, la primera página responde en menos de 300 ms.

**CLI-11 · Importación** *(Should)*
Importación por archivo con previsualización, validación fila por fila, informe de errores y modo
simulación.
→ Aceptación: una importación con errores no deja datos parciales.

**CLI-12 · Exportación** *(Should)*
Exportación filtrada de los datos del cliente, con control de permiso y registro del acceso.
→ Aceptación: el archivo exportado coincide con el listado en pantalla para el mismo filtro.

**CLI-13 · Estado del cliente** *(Must)*
Activo, inactivo, fallecido o en legales. El estado condiciona las acciones disponibles.
→ Aceptación: un cliente fallecido o en legales no admite turnos nuevos sin confirmación explícita.

**CLI-14 · Grupos familiares** *(Could)*
Vínculo entre clientes con compartición de contacto y facturación.
→ Aceptación: facturar a un miembro y atender a otro queda registrado en ambos historiales.

**CLI-15 · Preferencias y consentimiento de comunicación** *(Must)*
Canal preferido y consentimiento por tipo de mensaje, con fecha y origen del consentimiento.
→ Aceptación: sin consentimiento no se envía comunicación comercial; la transaccional se permite
cuando corresponde a una operación en curso.

**CLI-16 · Puntos de fidelización** *(Should)*
Saldo de puntos derivado de movimientos, con conceptos de crédito y débito.
→ Aceptación: el saldo mostrado es siempre la suma de sus movimientos y no un campo editable.

**CLI-17 · Baja y anonimización** *(Must)*
Baja lógica y, ante pedido de supresión, anonimización de los datos personales conservando la
historia económica.
→ Aceptación: la anonimización no altera saldos, movimientos ni reportes históricos.

---

# CAT — Catálogo y precios

**CAT-01 · Catálogo de servicios** *(Must)*
Servicios con nombre, descripción, duración, categoría, grupo y especialidad.
→ Aceptación: un servicio inactivo no se ofrece al agendar ni al presupuestar.

**CAT-02 · Productos** *(Must)*
Productos vendibles con nombre, categoría, unidad y disponibilidad por sucursal.
→ Aceptación: un producto puede venderse suelto o dentro de un paquete.

**CAT-03 · Paquetes y protocolos** *(Must)*
Paquete cerrado con ítems, precio total y vigencia. Al presupuestarse se inserta completo y no se
edita ítem por ítem.
→ Aceptación: un paquete vencido no se puede presupuestar; sus ítems no se modifican desde el
presupuesto.

**CAT-04 · Precios por sucursal** *(Must)*
Cada oferta puede tener precio propio por sucursal, con respaldo al precio del negocio.
→ Aceptación: dos sucursales muestran precios distintos para el mismo servicio; si una no define
precio, usa el del negocio.

**CAT-05 · Versiones de precio** *(Must)*
Cada precio tiene vigencia desde y hasta. El histórico no se modifica.
→ Aceptación: una venta conserva el precio vigente al momento de la operación; cambiar el precio
actual no altera ventas anteriores.

**CAT-06 · Actualización masiva de precios** *(Should)*
Actualización por porcentaje o monto, con simulación previa, redondeo configurable, programación y
posibilidad de reversión.
→ Aceptación: la simulación informa el impacto antes de aplicar; la aplicación deja versión nueva
sin tocar la anterior.

**CAT-07 · Costos y márgenes** *(Should)*
Costo por oferta y margen calculado, usado en reportes de rentabilidad.
→ Aceptación: el reporte de rentabilidad usa el costo vigente al momento de la venta.

**CAT-08 · Reglas impositivas** *(Should)*
Alícuota por oferta, resuelta según la entidad legal de la sucursal.
→ Aceptación: una misma oferta puede tener tratamiento distinto en dos entidades legales.

**CAT-09 · Disponibilidad por sucursal** *(Must)*
Una oferta puede estar disponible en una sucursal y no en otra.
→ Aceptación: el listado de servicios de una sucursal no muestra ofertas indisponibles.

**CAT-10 · Categorías y grupos** *(Must)*
Agrupaciones para navegación, permisos por grupo y reportes.
→ Aceptación: mover una oferta de grupo no altera su histórico de ventas.

---

# AGE — Agenda, recursos y atención

**AGE-01 · Vista de agenda** *(Must)*
Vistas de día, semana y mes, con navegación temporal y filtros persistentes.
→ Aceptación: la agenda de un día con 300 turnos carga en menos de 800 ms.

**AGE-02 · Vistas por recurso** *(Must)*
La agenda puede verse por sucursal, por profesional y por recurso físico.
→ Aceptación: cambiar de vista conserva el rango temporal y los filtros.

**AGE-03 · Crear turno** *(Must)*
Selección de cliente, oferta, fecha y hora, y los recursos necesarios; el sistema propone horarios
disponibles.
→ Aceptación: el turno creado aparece en la agenda y en la ficha del cliente en la siguiente carga.

**AGE-04 · Reserva atómica de varios recursos** *(Must)*
Si el turno requiere varios recursos, se reservan todos o ninguno.
→ Aceptación: ante un recurso ocupado no se crea el turno ni se reservan los demás.

**AGE-05 · Exclusión de superposición** *(Must)*
La base impide dos turnos superpuestos sobre el mismo recurso, incluso ante peticiones simultáneas.
→ Aceptación: dos confirmaciones concurrentes del mismo recurso y horario dejan una sola reserva.

**AGE-06 · Disponibilidad y huecos** *(Must)*
Cálculo de disponibilidad considerando horarios, bloqueos, feriados, turnos existentes y duración
de la oferta.
→ Aceptación: no se ofrecen huecos que no permitan completar la duración del servicio.

**AGE-07 · Estados del turno** *(Must)*
Programado, confirmado, en sala, atendido, inasistente, cancelado y reprogramado.
→ Aceptación: cada transición válida está definida; una transición inválida se rechaza con mensaje
claro.

**AGE-08 · Historial de estados** *(Should)*
Registro de cada cambio de estado con usuario, fecha y motivo.
→ Aceptación: se puede reconstruir la vida completa de un turno.

**AGE-09 · Sala de espera** *(Must)*
Listado en vivo de los clientes presentes en la sucursal, con el tiempo de espera.
→ Aceptación: un cambio de estado se refleja en la sala de espera sin recargar la página.

**AGE-10 · Check-in** *(Must)*
Marcar la llegada de un cliente, con turno o sin él.
→ Aceptación: un cliente sin turno puede ingresar a la sala y quedar registrado como espontáneo.

**AGE-11 · Pantalla de llamado** *(Must)*
Vista pública en la sucursal que muestra el llamado actual y los siguientes.
→ Aceptación: la pantalla se actualiza en pocos segundos y no requiere sesión.

**AGE-12 · Series y recurrencias** *(Should)*
Generación de varios turnos con un patrón, con opción de editar uno solo o toda la serie.
→ Aceptación: cancelar una ocurrencia no cancela el resto de la serie.

**AGE-13 · Lista de espera** *(Should)*
Clientes que quieren un horario no disponible, con preferencias de día y franja.
→ Aceptación: al liberarse un hueco compatible, el sistema lo sugiere.

**AGE-14 · Oferta de huecos liberados** *(Could)*
Oferta automática del turno liberado al primero de la lista de espera.
→ Aceptación: la oferta respeta la política de comunicación del cliente.

**AGE-15 · Políticas de cancelación** *(Should)*
Plazo mínimo, seña y penalidad configurables por negocio y por oferta.
→ Aceptación: cancelar fuera de plazo aplica la penalidad definida y la deja registrada.

**AGE-16 · Inasistencias** *(Must)*
Registro de la inasistencia y su efecto en el historial del cliente.
→ Aceptación: el reporte de inasistencias se puede filtrar por cliente, profesional y sucursal.

**AGE-17 · Reserva online** *(Must)*
Reserva por el cliente final sobre disponibilidad real, respetando reglas del negocio.
→ Aceptación: dos reservas simultáneas del mismo hueco dejan una sola confirmada.

**AGE-18 · Bloqueos y feriados** *(Must)*
Bloqueos por profesional, recurso o sucursal, y feriados por calendario.
→ Aceptación: un turno no se puede crear sobre un bloqueo sin permiso de sobrecupo.

**AGE-19 · Sobrecupo con permiso** *(Must)*
Permitir agendar sobre un conflicto o fuera de horario a quien tenga el permiso correspondiente.
→ Aceptación: sin permiso se rechaza; con permiso se registra el motivo.

**AGE-20 · Reprogramación** *(Must)*
Mover un turno liberando los recursos anteriores y reservando los nuevos en una sola operación.
→ Aceptación: si la reserva nueva falla, el turno original queda intacto.

---

# VTA — Ventas y presupuestos

El punto donde el negocio gana o pierde plata. Toda regla de dinero de este módulo se apoya en
`RT-03` (exactitud) y `RT-05` (versionado).

**VTA-01 · Crear presupuesto** *(Must)*
Presupuesto con cliente, sucursal, asesor, vigencia y líneas.
→ Aceptación: un presupuesto sin líneas no se puede enviar ni convertir.

**VTA-02 · Líneas del presupuesto** *(Must)*
Cada línea: oferta, descripción, cantidad, precio unitario y total. Procedimientos, productos y
paquetes pueden convivir en el mismo presupuesto.
→ Aceptación: cambiar la cantidad recalcula el total de la línea y el del presupuesto.

**VTA-03 · Descuento como línea** *(Must)*
El descuento se registra como línea negativa con concepto y motivo obligatorio; no como porcentaje
sobre el total.
→ Aceptación: sin motivo no se guarda; el descuento aparece en el detalle impreso.

**VTA-04 · Topes de descuento y aprobación** *(Must)*
Cada rol tiene un tope. Superarlo deja el presupuesto pendiente de autorización.
→ Aceptación: un presupuesto pendiente de autorización no se puede convertir; la aprobación queda
auditada con usuario y fecha.

**VTA-05 · Estados y vigencia** *(Must)*
Borrador, enviado, aceptado, convertido, vencido y anulado. El presupuesto nunca se borra.
→ Aceptación: un presupuesto vencido requiere permiso expreso para convertirse; nunca pasa
automáticamente a otro estado sin registro.

**VTA-06 · Conversión con prorrateo exacto** *(Must)*
La conversión genera los tratamientos o planes correspondientes y reparte el total proporcionalmente
entre ellos.
→ Aceptación: la suma de las partes es exactamente el total, con cualquier combinación de descuentos
y cantidades.

**VTA-07 · Atribución comercial** *(Must)*
Cada venta registra asesor, referente o derivador, y la sucursal vendedora y la ejecutora, que
pueden ser distintas.
→ Aceptación: los reportes de producción por derivador y por sucursal coinciden con la venta.

**VTA-08 · Precio congelado** *(Must)*
El precio y el descuento aplicados se guardan como copia en la línea de venta.
→ Aceptación: modificar el catálogo no altera ninguna venta existente, ni sus reportes.

**VTA-09 · Venta directa** *(Should)*
Venta en mostrador sin presupuesto previo, con las mismas validaciones de precio y tope.
→ Aceptación: la venta directa deja el mismo rastro que la convertida desde presupuesto.

**VTA-10 · Desconversión** *(Must)*
Reverso de una conversión con permiso, motivo y asientos de reversa.
→ Aceptación: si hay pagos aplicados, se rechaza y se explica que primero deben reversarse.

**VTA-11 · Devoluciones y ajustes** *(Should)*
Devolución total o parcial de una venta, con motivo y efecto en la cuenta corriente.
→ Aceptación: la devolución genera movimientos compensatorios; la venta original no se modifica.

**VTA-12 · Duplicar presupuesto** *(Could)*
Copiar un presupuesto como base de uno nuevo, con precios vigentes al momento de duplicar.
→ Aceptación: el duplicado no arrastra el estado ni la conversión del original.

**VTA-13 · Envío al cliente** *(Should)*
Envío del presupuesto por correo o enlace, con vencimiento y registro de apertura cuando el canal lo
permita.
→ Aceptación: el enlace vencido no muestra el detalle; el envío queda en el historial del cliente.

**VTA-14 · Listados y filtros** *(Must)*
Listados de presupuestos y ventas con filtros por estado, fecha, sucursal, asesor y cliente.
→ Aceptación: los totales del listado coinciden con la suma de los documentos filtrados.

**VTA-15 · Ajuste posterior de venta** *(Should)*
Agregar o quitar líneas después de la venta, con permiso y registro del cambio.
→ Aceptación: el ajuste genera movimientos por la diferencia, sin reescribir la venta original.

---

# PLN — Planes y derechos de consumo

Modela el paquete prepago: el cliente compra sesiones y las consume. El saldo nunca es un campo
editable: se deriva de movimientos.

**PLN-01 · Catálogo de planes** *(Must)*
Planes con cantidad de unidades, vigencia, sucursales habilitadas y si permite transferencia.
→ Aceptación: un plan inactivo no se puede vender.

**PLN-02 · Alta de plan a cliente** *(Must)*
Emisión de un plan a un cliente a partir de una venta o de una asignación manual autorizada.
→ Aceptación: el plan emitido aparece en la ficha del cliente con su saldo inicial.

**PLN-03 · Detalle del plan** *(Must)*
Vigencia, unidades otorgadas, consumidas y disponibles, sucursales habilitadas y estado.
→ Aceptación: el saldo mostrado coincide con la suma de los movimientos del plan.

**PLN-04 · Consumo de sesión** *(Must)*
El consumo se vincula al turno y al profesional que atendió.
→ Aceptación: no se puede consumir una sesión de un plan vencido o de otra sucursal no habilitada.

**PLN-05 · Movimientos del plan** *(Must)*
Otorgamiento, consumo, reversa, vencimiento y transferencia, cada uno con fecha, usuario y motivo.
→ Aceptación: el historial permite reconstruir el saldo en cualquier fecha pasada.

**PLN-06 · Saldo derivado** *(Must)*
El saldo se calcula por movimientos y se mantiene consistente ante concurrencia.
→ Aceptación: dos consumos simultáneos sobre la última sesión disponible dejan uno solo exitoso.

**PLN-07 · Vencimiento de unidades** *(Should)*
El plan puede vencer por fecha o por plazo desde la emisión, con aviso previo.
→ Aceptación: al vencer, las unidades no consumidas dejan de estar disponibles y queda el registro.

**PLN-08 · Transferencia** *(Could)*
Transferencia de unidades entre sucursales o entre clientes, si el plan lo permite.
→ Aceptación: la transferencia genera un par de movimientos y conserva la trazabilidad de ambos.

**PLN-09 · Excepción de consumo sin saldo** *(Must)*
Permitir consumir sin saldo solo con permiso explícito, dejando el registro del motivo y generando
la deuda.
→ Aceptación: sin permiso, el consumo se rechaza; con permiso, la cuenta corriente refleja la deuda.

**PLN-10 · Congelamiento** *(Could)*
Pausa del plan por un período, extendiendo la vigencia.
→ Aceptación: la extensión queda como movimiento, no como edición de la fecha original.

---

# FIN — Finanzas, cuenta corriente y caja

El corazón de la confiabilidad. Todo lo de este módulo es inmutable: se corrige con reversas.

**FIN-01 · Cuenta corriente por cliente** *(Must)*
Cada cliente tiene una cuenta con sus cargos y pagos como movimientos.
→ Aceptación: el saldo es la suma de los movimientos y no un campo editable.

**FIN-02 · Partida doble** *(Must)*
Todo hecho económico genera un asiento con débitos y créditos que balancean.
→ Aceptación: un asiento desbalanceado no se puede confirmar; la base lo rechaza.

**FIN-03 · Consulta de saldo y movimientos** *(Must)*
Saldo actual, saldo a una fecha y detalle de movimientos con su origen.
→ Aceptación: el saldo a una fecha pasada es reproducible y no cambia con el tiempo.

**FIN-04 · Cobro con varios medios** *(Must)*
Un cobro puede imputarse a varios medios de pago en la misma operación.
→ Aceptación: la suma de las imputaciones es igual al importe cobrado.

**FIN-05 · Imputación de pagos a cargos** *(Must)*
El pago se aplica a uno o varios cargos, total o parcialmente.
→ Aceptación: un pago parcial deja el saldo restante correcto y visible.

**FIN-06 · Saldo a favor** *(Should)*
Pago que excede la deuda queda como saldo a favor, aplicable a cargos futuros.
→ Aceptación: el saldo a favor se puede usar y se refleja en la cuenta.

**FIN-07 · Medios de pago con costo financiero** *(Must)*
Cada medio define su costo financiero y su disponibilidad por sucursal.
→ Aceptación: el costo se registra como movimiento propio y aparece en el reporte de rentabilidad por
forma de pago.

**FIN-08 · Apertura de caja** *(Must)*
Apertura de un turno de caja por sucursal y usuario, con importe inicial.
→ Aceptación: no puede haber dos cajas abiertas simultáneas en la misma sucursal y moneda.

**FIN-09 · Movimientos de caja** *(Must)*
Cobros, pagos y retiros con concepto, medio y usuario.
→ Aceptación: todo movimiento de caja tiene un documento de origen identificable.

**FIN-10 · Cierre con arqueo** *(Must)*
Cierre con resumen por medio de pago, efectivo contado y diferencia calculada.
→ Aceptación: no se cierra sin confirmar la diferencia de forma explícita.

**FIN-11 · Diferencia y motivo** *(Must)*
La diferencia se registra con signo y, cuando es faltante, exige motivo escrito.
→ Aceptación: el cierre guarda esperado, contado y diferencia; el motivo queda en la auditoría.

**FIN-12 · Reapertura** *(Must)*
Reapertura de una caja cerrada con permiso y motivo.
→ Aceptación: el cierre anterior se conserva íntegro y ambos hechos quedan auditados.

**FIN-13 · Caja cerrada inmutable** *(Must)*
Una caja cerrada no admite movimientos ni ediciones.
→ Aceptación: registrar un cobro en una caja cerrada se rechaza y ofrece la reapertura si hay
permiso.

**FIN-14 · Notas de crédito** *(Should)*
Emisión de nota de crédito que revierte total o parcialmente un cargo.
→ Aceptación: la nota genera su asiento de reversa y queda vinculada al documento original.

**FIN-15 · Reversas** *(Must)*
Reverso de cualquier movimiento económico mediante un asiento contrario, con motivo y permiso.
→ Aceptación: el movimiento original permanece visible e inalterado.

**FIN-16 · Multimoneda y cotización** *(Should)*
Operaciones en moneda distinta a la del negocio, con cotización versionada por fecha.
→ Aceptación: el movimiento guarda la cotización aplicada y los reportes históricos no cambian al
actualizarla.

**FIN-17 · Movimientos compensatorios** *(Must)*
Corrección de diferencias sin editar el pasado: ajuste con concepto y autorización.
→ Aceptación: el ajuste deja rastro y no modifica el asiento corregido.

**FIN-18 · Cierre de período** *(Should)*
Cierre contable por rango de fechas que impide nuevos asientos en ese período.
→ Aceptación: un asiento con fecha en período cerrado se rechaza salvo reapertura autorizada.

**FIN-19 · Conciliación de medios de pago** *(Should)*
Comparación entre lo registrado y lo informado por el proveedor o el banco, con detección de
diferencias.
→ Aceptación: una diferencia no conciliada queda listada hasta que se resuelve.

**FIN-20 · Transferencias entre cajas** *(Should)*
Movimiento entre cajas o sucursales con doble registro y confirmación de recepción.
→ Aceptación: una transferencia sin confirmación de recepción queda en estado pendiente y no altera
el saldo de destino.

---

# COB — Cobros online y fiscal

Integra el dinero con el mundo exterior: pasarela de pagos y organismo fiscal. Ambos son
**proveedores detrás de puertos** (regla de arquitectura): en desarrollo se usan adaptadores
simulados y en producción los reales.

**COB-01 · Configuración de pasarela** *(Must)*
Credenciales por negocio y sucursal, con entorno de prueba y de producción separados.
→ Aceptación: sin credenciales válidas, los cobros online aparecen deshabilitados con un mensaje
claro; nunca se cae a un entorno de prueba silenciosamente.

**COB-02 · Checkout online** *(Must)*
Generación de enlace de pago o código QR para un cargo, con vencimiento y monto fijo.
→ Aceptación: el enlace vencido no permite pagar; un cargo ya pagado no admite un segundo cobro.

**COB-03 · Seña** *(Should)*
Cobro anticipado que confirma la reserva, con política por negocio y por oferta.
→ Aceptación: el turno queda reservado solo cuando la seña se acredita; si expira sin pago, se
libera.

**COB-04 · Estados del pago online** *(Must)*
Pendiente, aprobado, rechazado, reembolsado y expirado, con historial de transiciones.
→ Aceptación: cada transición deja registro con fecha y origen.

**COB-05 · Notificaciones de la pasarela** *(Must)*
Recepción de eventos del proveedor, idempotente, con reintento y registro de cada intento.
→ Aceptación: un evento repetido no genera dos acreditaciones; un evento fuera de orden no deja el
pago en estado incorrecto.

**COB-06 · Reembolsos online** *(Should)*
Devolución total o parcial por la misma vía de cobro, con motivo y trazabilidad.
→ Aceptación: el reembolso genera el movimiento compensatorio y actualiza el estado del pago.

**COB-07 · Conciliación con la pasarela** *(Must)*
Comparación entre las operaciones registradas y las informadas por el proveedor.
→ Aceptación: un pago acreditado en la pasarela y ausente en el sistema se detecta y se lista.

**COB-08 · Configuración fiscal** *(Must)*
Identificador fiscal del emisor, condición impositiva, punto de venta y certificado vigente, por
entidad legal.
→ Aceptación: sin certificado vigente no se emite; el vencimiento se avisa con antelación.

**COB-09 · Emisión de comprobante** *(Must)*
Comprobante electrónico vinculado a la venta o al cobro, con su número y estado.
→ Aceptación: el comprobante emitido queda asociado al cliente y consultable desde su cuenta.

**COB-10 · Reintentos y seguimiento fiscal** *(Should)*
Cola de comprobantes pendientes, con reintentos y estado visible por documento.
→ Aceptación: un comprobante rechazado se puede reintentar sin duplicar el número.

---

# REG — Registros y fichas

El motor de formularios. No es una ficha fija: es una plantilla versionada que cada negocio define y
que el pack de estética llena con su cuestionario.

**REG-01 · Plantillas de formulario** *(Must)*
Plantilla con secciones, orden y campos, creada por el negocio y reutilizable.
→ Aceptación: una plantilla sin campos no se puede publicar.

**REG-02 · Tipos de campo** *(Must)*
Texto corto, texto largo, número, fecha, lista, selección múltiple, sí/no, archivo, imagen, firma y
calculado.
→ Aceptación: cada tipo valida su propio formato y se renderiza consistentemente.

**REG-03 · Validaciones** *(Must)*
Obligatoriedad, rango numérico, longitud, formato y validación condicional por campo.
→ Aceptación: un formulario con campos obligatorios incompletos no se puede cerrar.

**REG-04 · Lógica condicional** *(Should)*
Mostrar u ocultar campos según respuestas anteriores, evaluado en el servidor al guardar.
→ Aceptación: un campo oculto por dependencia no puede quedar con valor inconsistente.

**REG-05 · Versionado de plantillas** *(Must)*
Cada publicación crea una versión inmutable; editar la plantilla no altera registros existentes.
→ Aceptación: una ficha guardada con la versión 2 se sigue leyendo igual después de publicar la 3.

**REG-06 · Completar ficha** *(Must)*
Registro asociado a un cliente y, opcionalmente, a un turno o a una sesión.
→ Aceptación: desde la ficha se puede volver al turno que la originó y viceversa.

**REG-07 · Historial de registros** *(Must)*
Consulta de todas las fichas de un cliente, con fecha, plantilla y profesional.
→ Aceptación: el historial respeta el alcance de permisos del usuario.

**REG-08 · Enmienda de registro cerrado** *(Must)*
Corrección de un registro cerrado mediante enmienda que conserva el original y registra el motivo.
→ Aceptación: el original sigue visible con su versión; la enmienda aparece como un hecho posterior.

**REG-09 · Cierre y firma del registro** *(Must)*
Cierre del registro con responsable, fecha y firma cuando corresponde.
→ Aceptación: un registro cerrado no admite edición directa, solo enmienda.

**REG-10 · Campos calculados** *(Could)*
Valores derivados de otros campos de la misma ficha, definidos en la plantilla.
→ Aceptación: el cálculo se ejecuta en el servidor y es reproducible.

**REG-11 · Alertas por respuesta** *(Should)*
Una respuesta puede disparar un aviso al profesional o una marca de contraindicación en la ficha.
→ Aceptación: la marca es visible antes de iniciar una sesión de ese cliente.

**REG-12 · Consentimientos y firma** *(Must)*
Plantilla de consentimiento versionada, firma del cliente con evidencia y vínculo al registro.
→ Aceptación: se identifica qué versión firmó, cuándo y desde qué dispositivo; una versión nueva no
modifica las firmas anteriores.

---

# DOC — Archivos y fotos

**DOC-01 · Carga de archivos** *(Must)*
Carga con validación de tipo real, límite de tamaño y marcado de estado mientras se procesa.
→ Aceptación: un archivo con extensión falsa se rechaza; el usuario ve el error con el motivo.

**DOC-02 · Organización por cliente** *(Must)*
Los documentos se agrupan por cliente y por tipo, y se listan en su ficha.
→ Aceptación: un documento sin cliente asociado queda en un espacio general del negocio.

**DOC-03 · Galería de fotos** *(Must)*
Fotos con fecha, tipo (evolución, antes, después), profesional y tratamiento asociado.
→ Aceptación: la galería se ordena cronológicamente y respeta permisos.

**DOC-04 · Comparación antes y después** *(Should)*
Vista de dos fotos en paralelo, alineadas y con la misma escala.
→ Aceptación: la comparación no modifica las imágenes originales.

**DOC-05 · Anotaciones y versiones** *(Could)*
Marcas sobre una foto y conservación de la versión original sin alterar.
→ Aceptación: cada versión derivada queda vinculada a la original y a su autor.

**DOC-06 · Acceso seguro** *(Must)*
Descarga y vista previa mediante enlaces firmados de vida corta; el almacenamiento nunca es público.
→ Aceptación: un enlace vencido no permite el acceso; el archivo no se sirve desde el dominio de la
aplicación.

**DOC-07 · Registro de accesos** *(Must)*
Cada acceso a un documento sensible deja registro de usuario, fecha y motivo cuando corresponda.
→ Aceptación: se puede responder quién vio la foto o el documento de un cliente.

**DOC-08 · Retención y borrado** *(Should)*
Política de retención por tipo de documento, con borrado programado y constancia.
→ Aceptación: el borrado respeta los plazos legales de la historia clínica y deja registro.

---

# COM — Comunicación y automatizaciones

Todo mensaje que sale del sistema pasa por acá. La regla que gobierna el módulo: **nunca se envía
a quien pidió no ser contactado**, y eso se verifica en el envío, no en la pantalla.

**COM-01 · Plantillas de mensaje** *(Must)*
Plantillas por canal (correo, WhatsApp, SMS) con asunto, cuerpo y variables.
→ Aceptación: una plantilla sin variables obligatorias definidas no se puede activar.

**COM-02 · Envío transaccional** *(Must)*
Mensajes disparados por un hecho: confirmación de turno, recordatorio, recibo, comprobante.
→ Aceptación: el envío queda asociado al hecho que lo originó y es consultable desde el cliente.

**COM-03 · Automatizaciones por evento** *(Must)*
Regla compuesta por evento, condición y acción, activable por el negocio.
→ Aceptación: una automatización desactivada no envía nada; activarla no dispara retroactivamente.

**COM-04 · Variables y validación** *(Must)*
Las variables de la plantilla se resuelven con datos del dominio y se validan antes de enviar.
→ Aceptación: si falta un dato obligatorio, el mensaje no se envía y queda el error registrado.

**COM-05 · Ventanas de envío** *(Should)*
Horario permitido y zona horaria para cada canal, configurable por negocio.
→ Aceptación: un mensaje fuera de ventana se reprograma, no se descarta.

**COM-06 · Preferencias y bajas** *(Must)*
Se respeta el consentimiento por tipo de mensaje y la baja por canal.
→ Aceptación: un cliente con `Solicita no ser contactada` no recibe comunicaciones comerciales y el
intento queda registrado como bloqueado.

**COM-07 · Reintentos y fallos** *(Must)*
Estado por envío: encolado, enviado, entregado, rebotado, fallido, con reintento acotado.
→ Aceptación: un rebote definitivo no se reintenta indefinidamente y es visible en el listado.

**COM-08 · Bandeja de conversaciones** *(Should)*
Hilo por cliente y canal, con historial y respuesta desde el sistema.
→ Aceptación: el hilo conserva el orden y muestra el estado de cada mensaje.

**COM-09 · Cuotas y límites** *(Must)*
Cupo de envíos por plan y período, con alerta al acercarse al límite.
→ Aceptación: al alcanzar el cupo, los envíos se encolan o se rechazan con aviso previo al usuario.

**COM-10 · Registro de envíos** *(Must)*
Registro de qué se envió, a quién, cuándo, por qué automatización y con qué resultado.
→ Aceptación: se puede auditar la comunicación completa de un cliente en un período.

---

# RET — Retención, CRM y fidelización

**RET-01 · Segmentos dinámicos** *(Must)*
Segmentos definidos por reglas sobre datos del cliente, con conteo y fecha de última actualización.
→ Aceptación: un segmento refleja altas y bajas sin intervención manual; el conteo coincide con el
listado que genera.

**RET-02 · Segmentos predefinidos** *(Should)*
Segmentos listos para usar: sin contacto efectivo, con saldo, sin tratamiento en curso, VIP,
cumpleaños del período, primeras consultas.
→ Aceptación: cada segmento predefinido se puede copiar y modificar sin alterar el original.

**RET-03 · Seguimientos** *(Must)*
Registro de contacto con tipo, resultado, responsable, fecha y próximo paso.
→ Aceptación: un seguimiento sin resultado no se puede cerrar; el historial es consultable por
cliente y por responsable.

**RET-04 · Alertas de seguimiento** *(Should)*
Avisos por inactividad del cliente, presupuesto sin seguimiento o reclamo abierto.
→ Aceptación: la alerta se genera por regla y se cierra al registrarse el contacto.

**RET-05 · Campañas** *(Should)*
Segmento + plantilla + programación, con métricas de envío y respuesta.
→ Aceptación: una campaña respeta bajas y consentimientos; sus métricas coinciden con los envíos
registrados.

**RET-06 · Puntos de fidelización** *(Should)*
Reglas de acumulación y canje por concepto, con vigencia opcional.
→ Aceptación: el saldo de puntos es derivado de movimientos y no editable a mano.

**RET-07 · Membresías** *(Could)*
Niveles con beneficios asociados y condiciones de permanencia.
→ Aceptación: el nivel se recalcula por regla y conserva el historial de cambios.

**RET-08 · Encuestas de satisfacción** *(Could)*
Encuesta posterior a la atención, con envío automático y resultados agregados.
→ Aceptación: se puede vincular la respuesta a la sesión que la originó.

**RET-09 · Tablero de retención** *(Should)*
Recurrencia, frecuencia de visita, cohortes y clientes en riesgo de abandono.
→ Aceptación: las cifras coinciden con los reportes de clientes y ventas del mismo período.

---

# CMS — Comisiones y honorarios

**CMS-01 · Reglas de comisión** *(Must)*
Regla por porcentaje o monto fijo, con base de cálculo definida: venta, cobro efectivo o sesión
realizada.
→ Aceptación: la regla vigente al momento del hecho es la que se aplica; cambiarla no altera
liquidaciones cerradas.

**CMS-02 · Comisión por derivador** *(Must)*
Comisión para quien refirió la venta, distinta de la del vendedor.
→ Aceptación: una misma venta puede generar dos comisiones y ambas quedan trazadas a su
beneficiario.

**CMS-03 · Cálculo por venta y por sesión** *(Must)*
Generación del devengado al ocurrir el hecho, con detalle de la base usada.
→ Aceptación: el devengado se puede recalcular a partir de su base y da el mismo resultado.

**CMS-04 · Ajustes y reversas** *(Must)*
Si la venta se anula o se devuelve, la comisión se revierte con el mismo mecanismo.
→ Aceptación: una comisión revertida no desaparece: queda con su reversa vinculada.

**CMS-05 · Liquidación por período** *(Must)*
Cierre de liquidación con detalle por beneficiario, total a pagar y estado.
→ Aceptación: una liquidación cerrada es inmutable; los errores se corrigen por ajuste posterior.

**CMS-06 · Honorarios profesionales** *(Should)*
Pago por sesión realizada según categoría profesional y tarifa vigente.
→ Aceptación: el honorario usa la tarifa vigente al momento de la sesión.

**CMS-07 · Reporte de comisiones** *(Should)*
Consulta por persona, período, sucursal y concepto.
→ Aceptación: el total del reporte coincide con la suma de los devengados no revertidos.

---

# INV — Inventario e insumos

**INV-01 · Catálogo de insumos** *(Must)*
Insumo con código, nombre, unidad de medida, proveedor habitual y condiciones de conservación.
→ Aceptación: un insumo inactivo no se puede consumir ni comprar.

**INV-02 · Stock por sucursal** *(Must)*
Existencia por sucursal, derivada de los movimientos y no editable directamente.
→ Aceptación: el stock mostrado coincide siempre con la suma de sus movimientos.

**INV-03 · Movimientos de stock** *(Must)*
Ingreso, consumo, ajuste, transferencia entre sucursales y baja por vencimiento, cada uno con motivo
y usuario.
→ Aceptación: un ajuste sin motivo no se puede registrar; el historial permite reconstruir el stock
a una fecha.

**INV-04 · Consumo por sesión** *(Should)*
El procedimiento puede declarar insumos que se descuentan al registrar la sesión.
→ Aceptación: anular la sesión repone el insumo consumido con el movimiento inverso.

**INV-05 · Lotes y vencimientos** *(Must)*
Ingreso por lote con fecha de vencimiento y aviso previo configurable.
→ Aceptación: un insumo vencido no puede consumirse sin una autorización explícita y registrada.

**INV-06 · Requerimientos mínimos** *(Should)*
Nivel mínimo por sucursal, con alerta de reposición al alcanzarlo.
→ Aceptación: la alerta se genera una vez y se cierra al recibir mercadería.

**INV-07 · Compras y recepción** *(Should)*
Orden de compra a proveedor y recepción con lote, cantidad y precio.
→ Aceptación: no se puede recibir más cantidad que la pedida sin registrar la diferencia.

**INV-08 · Inventario valorizado** *(Should)*
Costo del insumo y valor del stock por el método definido (costo promedio ponderado).
→ Aceptación: el valor del stock se calcula con el costo vigente y queda registrado el método.

---

# RRH — Personal y profesionales

**RRH-01 · Legajo del profesional** *(Must)*
Datos personales y laborales, categoría, especialidades y matrícula cuando corresponda.
→ Aceptación: un profesional sin categoría no puede liquidar honorarios.

**RRH-02 · Servicios habilitados** *(Must)*
Cada profesional declara qué servicios puede realizar; solo esos se le ofrecen al agendar.
→ Aceptación: no se puede asignar un turno de un servicio no habilitado, salvo permiso expreso.

**RRH-03 · Horarios y disponibilidad** *(Must)*
Plantilla de horario por profesional y sucursal, con excepciones por fecha.
→ Aceptación: la agenda refleja el horario propio del profesional y no el general de la sucursal.

**RRH-04 · Bloqueos y ausencias** *(Must)*
Vacaciones, licencias y ausencias que bloquean la agenda y notifican a los afectados.
→ Aceptación: cargar una ausencia identifica los turnos en conflicto antes de confirmarla.

**RRH-05 · Fichaje** *(Should)*
Registro de entrada y salida con corrección autorizada.
→ Aceptación: un fichaje corregido conserva el original y el motivo.

**RRH-06 · Objetivos** *(Should)*
Metas por período para roles comerciales, con seguimiento de avance.
→ Aceptación: el avance se calcula desde las ventas atribuidas, no se carga a mano.

**RRH-07 · Evaluación de desempeño** *(Could)*
Registro periódico de evaluación con criterios definidos por el negocio.
→ Aceptación: la evaluación queda asociada al período y al evaluador.

**RRH-08 · Baja y desvinculación** *(Must)*
Proceso de baja que revoca accesos, reasigna cartera y turnos futuros, y conserva el historial.
→ Aceptación: un usuario dado de baja no puede iniciar sesión; sus turnos futuros quedan sin
asignar y se listan para reasignar.

---

# REP — Reportes y analítica

**REP-01 · Catálogo de reportes** *(Must)*
Reportes organizados por área (caja, agenda, ventas, clientes, producción, inventario), con
descripción y permisos propios.
→ Aceptación: cada reporte declara su permiso; sin él no aparece ni responde por URL directa.

**REP-02 · Filtros y parámetros** *(Must)*
Todo reporte acepta período, sucursal y los filtros propios de su área; los filtros se aplican en
el servidor.
→ Aceptación: cambiar un filtro recalcula sin cargar el conjunto completo en el navegador.

**REP-03 · Exportación** *(Must)*
Exportación a planilla y PDF del resultado filtrado, con registro del acceso.
→ Aceptación: el archivo exportado coincide con lo mostrado en pantalla para el mismo filtro.

**REP-04 · Reportes de caja** *(Must)*
Control de caja por período, movimientos por concepto, diferencias de arqueo y medios de pago.
→ Aceptación: los totales coinciden con los cierres de caja del mismo período.

**REP-05 · Reportes de agenda** *(Must)*
Ocupación por recurso y profesional, inasistencias, cancelaciones y tiempos de espera.
→ Aceptación: la ocupación se calcula sobre la capacidad declarada, no sobre turnos cargados.

**REP-06 · Reportes de ventas** *(Must)*
Ventas por período, sucursal, asesor, origen y estado; presupuestos pendientes y convertidos.
→ Aceptación: la suma de ventas coincide con la cuenta corriente del mismo período.

**REP-07 · Producción por profesional** *(Must)*
Sesiones realizadas, servicios prestados y productividad por profesional.
→ Aceptación: una sesión anulada no cuenta como producción.

**REP-08 · Rentabilidad por servicio** *(Must)*
Ingreso, costo y margen por servicio y por sucursal.
→ Aceptación: el margen usa el costo y el precio vigentes al momento de la venta.

**REP-09 · Rentabilidad por forma de pago** *(Must)*
Ingreso y costo financiero por medio de pago.
→ Aceptación: el costo financiero coincide con los movimientos registrados por ese concepto.

**REP-10 · Reportes de clientes** *(Should)*
Altas, recurrencia, cohortes, clientes en riesgo y ranking por facturación y por referidos.
→ Aceptación: la cohorte de un período no cambia al agregar datos posteriores.

**REP-11 · Reportes de inventario** *(Should)*
Consumo por período y sucursal, valorizado actual y movimientos por insumo.
→ Aceptación: el valorizado coincide con la suma de movimientos valuados.

**REP-12 · Constructor de reportes** *(Could)*
Reporte propio a partir de un catálogo de campos y agrupaciones, guardable y compartible.
→ Aceptación: un reporte guardado respeta los permisos de quien lo abre, no los de quien lo creó.

---

# CPL — Copiloto de IA

La regla que gobierna el módulo entero: **el modelo orquesta, el sistema calcula**. Ninguna cifra
sale de un modelo; todas salen de una métrica ejecutada con el permiso del usuario.

**CPL-01 · Catálogo de métricas** *(Must)*
Cada métrica se define con nombre, descripción, parámetros, permiso requerido y la consulta que la
resuelve.
→ Aceptación: una métrica sin permiso declarado no se publica; su resultado coincide con el reporte
equivalente.

**CPL-02 · Herramientas expuestas al modelo** *(Must)*
Las herramientas se generan desde el catálogo. El modelo elige herramienta y filtros; nunca escribe
consultas.
→ Aceptación: no existe camino por el que el modelo envíe SQL; el sistema rechaza cualquier intento.

**CPL-03 · Respuesta trazable** *(Must)*
Toda respuesta incluye la cifra, la consulta ejecutada y el enlace al reporte equivalente.
→ Aceptación: comparar la respuesta con el reporte del mismo período da el mismo número, siempre.

**CPL-04 · Permisos y alcance** *(Must)*
La consulta se ejecuta con la identidad y el alcance del usuario que pregunta.
→ Aceptación: dos usuarios con distinto alcance obtienen cifras distintas para la misma pregunta, y
ninguno ve datos fuera de su alcance.

**CPL-05 · Alertas proactivas** *(Should)*
Reglas por umbral o desvío que generan avisos sin que nadie pregunte.
→ Aceptación: una alerta incluye la métrica que la disparó y el período comparado.

**CPL-06 · Dictado a ficha** *(Should)*
Audio a texto y estructuración contra el esquema del formulario, generando un borrador.
→ Aceptación: el borrador no se guarda sin revisión y confirmación humana explícita.

**CPL-07 · Privacidad y cuotas** *(Must)*
Opt-in por negocio, minimización de datos, registro de cada llamada con su costo, y cupo por plan.
→ Aceptación: sin consentimiento del negocio el copiloto no se activa; al agotar el cupo responde
con aviso en lugar de fallar.

**CPL-08 · Resistencia a inyección** *(Must)*
El contenido recuperado se trata como dato, nunca como instrucción. Ninguna herramienta modifica
datos sin confirmación en la interfaz.
→ Aceptación: un texto malicioso guardado en una ficha no altera el comportamiento; hay un conjunto
de casos de referencia ejecutado en cada corrida.

---

# POR — Portal del cliente y app

**POR-01 · Acceso del cliente** *(Must)*
Alta y acceso del cliente final por invitación o registro, con recuperación de contraseña propia.
→ Aceptación: un cliente no puede ver datos de otro ni acceder al back-office.

**POR-02 · Reserva online** *(Must)*
Reserva sobre disponibilidad real, con servicios, profesional y horario, respetando las reglas del
negocio.
→ Aceptación: dos reservas simultáneas del mismo recurso dejan una sola confirmada.

**POR-03 · Autogestión de turnos** *(Must)*
Ver, reprogramar y cancelar sus turnos, con las políticas de cancelación aplicadas.
→ Aceptación: cancelar fuera de plazo muestra la consecuencia antes de confirmar.

**POR-04 · Pago online** *(Should)*
Pago de la seña o del saldo desde el portal, con el estado reflejado al instante.
→ Aceptación: el pago aprobado actualiza la cuenta corriente sin intervención manual.

**POR-05 · Consentimientos y firma** *(Must)*
Lectura y firma del consentimiento desde el dispositivo, con evidencia de versión, fecha y origen.
→ Aceptación: la firma queda vinculada a la versión exacta del documento.

**POR-06 · Documentos y recetas** *(Should)*
Acceso a sus documentos, recetas e indicaciones, con descarga controlada.
→ Aceptación: cada acceso del cliente queda registrado.

**POR-07 · Historial y evolución** *(Should)*
Historial de sus atenciones y de las fotos que el negocio decida compartir.
→ Aceptación: el negocio controla qué se muestra y el cliente no ve nada no publicado.

**POR-08 · Notificaciones y preferencias** *(Must)*
Preferencias de canal y consentimiento, con baja efectiva.
→ Aceptación: la baja desde el portal se refleja de inmediato en los envíos.

---

# INT — Integraciones, API y datos

**INT-01 · API pública versionada** *(Should)*
API con contrato publicado, versionada y documentada, para integraciones del cliente.
→ Aceptación: una versión publicada no cambia de forma incompatible; los cambios se publican como
versión nueva.

**INT-02 · Webhooks** *(Should)*
Suscripción a eventos del negocio, con firma, reintento y registro de entregas.
→ Aceptación: un webhook fallido se reintenta con retroceso y se puede inspeccionar.

**INT-03 · Credenciales de integración** *(Must)*
Tokens con alcance y vencimiento, revocables, con registro de uso.
→ Aceptación: un token revocado deja de funcionar en la petición siguiente.

**INT-04 · Importación de datos** *(Should)*
Importación desde archivo con previsualización, validación y simulación antes de aplicar.
→ Aceptación: una importación con errores no deja datos parciales.

**INT-05 · Exportación completa** *(Must)*
Exportación íntegra de los datos del negocio en formato abierto, a pedido o al cerrar la cuenta.
→ Aceptación: la exportación incluye todas las entidades del negocio y no de otros.

**INT-06 · Adaptadores de terceros** *(Must)*
Pagos, fiscal, mensajería y proveedor de modelos se consumen a través de puertos propios, con
adaptador simulado para desarrollo.
→ Aceptación: se puede operar todo el sistema en local sin credenciales reales y sin cambiar código.

**INT-07 · Sincronización de calendario** *(Could)*
Publicación y lectura de la agenda del profesional en un calendario externo.
→ Aceptación: un turno creado en el sistema aparece en el calendario y viceversa, sin duplicados.

---

## Cierre de la versión 1.0

**243 requisitos de módulo + 14 reglas transversales = 257 entradas normativas.**

| Bloque | Módulos | Requisitos |
|---|---|---|
| Transversal | RT | 14 |
| Fundación | PLT · IAM · ORG · AUD | 44 |
| Operación | CLI · CAT · AGE | 47 |
| Dinero | VTA · PLN · FIN | 45 |
| Cumplimiento | COB · REG · DOC | 30 |
| Crecimiento | COM · RET · CMS | 26 |
| Operación extendida | INV · RRH · REP | 28 |
| Inteligencia y acceso | CPL · POR · INT | 23 |
| **Subtotal módulos** | **22 módulos** | **243** |
| **Total con reglas transversales** | **22 módulos + RT** | **257** |

Los 49 pasos del flujo de codificación ya tienen requisitos citables de punta a punta.

### Lo que este documento no cubre

- **Arquitectura técnica**: vive en el *Manual de arquitectura v1.0*.
- **Interfaz**: vive en el *Modelo UX/UI v1.0*.
- **Cumplimiento legal**: pendiente, en `docs/cumplimiento.md`.
- **Seguridad**: pendiente, en `docs/seguridad.md`.

### Próxima revisión

Este documento se revisa contra el código al cerrar cada fase. Toda desviación se anota en
`docs/pendientes.md` y, si cambia el alcance, se publica una versión nueva.
