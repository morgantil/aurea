# Pendientes

> **Append-only**: se agrega abajo, nunca se reescribe lo que escribió otra persona.
> Lo que se resuelve se marca `✅` con la fecha y el commit, no se borra.
> Lo que aparece fuera del alcance de una historia se anota acá, no se implementa "de paso".

## Cómo se usa

- Cada entrada: fecha, qué falta, por qué importa, qué la destraba.
- Al cerrar una entrada se marca con `✅ <fecha> · <referencia>`.

---

## Bloqueantes para arrancar

**2026-11-19 · Faltan 185 requisitos del análisis funcional**
Escritos `RT`, `PLT`, `IAM`, `ORG` y `AUD` (58 de 243). Los prompts del flujo citan requisitos de
`CLI`, `CAT`, `AGE`, `VTA`, `FIN`, entre otros, que todavía no existen.
→ Lo destraba: escribir los módulos restantes en el orden del flujo.

**2026-11-19 · No existe el repositorio de código**
El plan asume un repo `aurea` con `apps/web`, `apps/api`, `apps/worker` y `packages/*`.
→ Lo destraba: crearlo y ejecutar el paso 0.1 del flujo.

**2026-11-19 · Propiedad intelectual sin definir**
No está acordado de quién es el código: ¿producto de ARBET o encargo de un cliente? Cambia
contratos, licencias y qué se puede vender a terceros.
→ Lo destraba: decisión de ARBET, antes de la primera línea.

## Documentación faltante

**2026-11-19 · Manual de arquitectura v1.0**
Existen las decisiones fundacionales y el índice; falta el documento completo con las 13 secciones
que citan los prompts.

**2026-11-19 · `docs/cumplimiento.md`**
Datos de salud: inscripción de la base en el RNBDP, contrato de encargo de tratamiento, historia
clínica, firma de consentimientos y transferencia internacional de datos hacia el proveedor de IA.

**2026-11-19 · `docs/seguridad.md`**
Modelo de amenazas, checklist por capa, plan de respuesta a incidentes y verificaciones de CI para
autorización, cabeceras y dependencias.

## Decisiones abiertas

**2026-11-19 · Nombre AUREA sin verificar**
Falta comprobar disponibilidad de dominio y registro de marca. Es nombre de trabajo.

**2026-11-19 · Proveedor de IA**
Se necesita un proveedor que acepte cláusulas contractuales de transferencia internacional y
retención cero, o una alternativa que procese en el país.

**2026-11-19 · Precio de venta del producto**
Falta el dato de cuánto paga hoy la clínica de referencia por el sistema actual. Sin eso, cualquier
precio es una hipótesis.

**2026-11-19 · Obra social y prepagas**
El sistema de referencia no las maneja. Definir si el pack estética las incluye o queda fuera.

## Operación

**2026-11-19 · Credenciales reales de ARCA y WhatsApp**
Son trámites con plazos propios, no código. Conviene iniciarlos en paralelo a la construcción.

**2026-11-19 · Plantilla de pull request**
Tres casillas: actualicé historia, actualicé estado, no hizo falta porque… Sin eso, la regla de
"actualizar los documentos antes de pushear" se olvida.

**2026-11-19 · Entorno de producción**
El plan cubre lo local. Falta definir hosting, respaldos con RPO/RTO, monitoreo y residencia de
los datos.

**2026-11-19 · Riesgo de una sola persona**
La arquitectura hoy la entiende una sola persona. Falta un runbook para que la otra pueda operar.

---

## Huecos detectados por el análisis legal y de seguridad

**2026-11-19 · Cuatro requisitos nuevos de cumplimiento**
`PLT-13` declaración de tratamiento exportable · `REG-13` plantilla mínima obligatoria de historia
clínica · `POR-09` descarga completa de la historia por el paciente · `AUD-09` registro de
incidentes de seguridad.
→ Lo destraba: incorporarlos al análisis funcional en la próxima revisión.

**2026-11-19 · Tres requisitos nuevos de seguridad**
`DOC-09` cuarentena y veredicto de malware · `IAM-15` revisión de accesos programada · `AUD-10`
detección de patrones de acceso anómalo.

**2026-11-19 · Firma del consentimiento sin definición legal**
El sistema guarda evidencia (versión, fecha, dispositivo), pero no está definido qué método de firma
es aceptable: trazo en pantalla, firma electrónica o firma digital con certificado.
→ Lo destraba: el abogado; puede cambiar el requisito `REG-12`.

**2026-11-19 · Emisor del comprobante fiscal sin definir**
El diseño asume que cada clínica emite con su propio certificado. Si ARBET emitiera por cuenta de
terceros, cambia el modelo completo de facturación.
→ Lo destraba: definición legal y comercial.

**2026-11-19 · Número de bases a inscribir sin definir**
Si alcanza con la inscripción de cada clínica o ARBET necesita una propia como encargado.

---

## Cierre de la interfaz

**2026-11-27 · Sin íconos**
La navegación y las acciones son solo texto. El diseño cumple contraste y jerarquía, pero un
usuario entrenado reconoce iconos más rápido que palabras.

**2026-11-27 · La enmienda no está cubierta por prueba de extremo a extremo**
Funciona en pantalla y la API la valida, pero el circuito automatizado no la recorre.

**2026-11-27 · Faltan capturas de la enmienda y del portal reservando**
Las capturas existentes muestran el estado inicial de cada pantalla; el envío de mensajes y la
reserva del portal se verificaron en el DOM pero no quedaron fotografiados.

---

**2026-11-27 · Rutas con hash, no con historial del servidor**
La navegación usa #/vista, así que un enlace directo a #/pacientes funciona pero el servidor no
sabe nada de esas rutas. Alcanza para compartir; no para indexar ni para devolver 200 desde el
servidor en un despliegue estático.

---

**2026-11-27 · El consumo por tratamiento no se puede quitar**
Se configura y se lista, pero no hay forma de eliminar un insumo de un tratamiento desde la
pantalla: falta el endpoint de baja. Mientras tanto, corregir la cantidad alcanza.

**2026-11-27 · La comisión sigue siendo general**
Las reglas por servicio existen en la API (serviceId), pero la pantalla solo crea reglas para
"todos los servicios". Un profesional que cobra distinto según el tratamiento todavía necesita la API.

---

**2026-11-27 · \pnpm verify\ falló una vez sin poder identificar la prueba**
Las 458 pruebas pasaron en la misma corrida y las seis puertas dieron verde por separado. Al
repetir \erify\ terminó en verde. Hay que averiguar si es una prueba con estado compartido o
contención de base; mientras tanto, una falla de verify no se puede tomar como definitiva sin
mirar cuál paso falló.

---

**2026-11-28 · El token del superadmin no vence y no se rota solo**
platform.operator guarda el sha256 de un token por operador: hay identidad y se puede revocar,
pero no hay vencimiento, ni rotación, ni segundo factor. Para producción hace falta sesión con
caducidad y registro de revocación.

**2026-11-28 · Falta el alta de superadmin desde la propia consola**
El único camino para crear uno es
ode tools/db/operator-add.mjs. Un operador no puede invitar a
otro sin acceso a la base.

---

**2026-11-28 · Las pruebas de plataforma dejan negocios creados en la base**
Cada corrida de platform.test.ts crea un negocio y no lo borra: la consola del superadmin muestra
en este momento **100 «Clínica Demo»**. Falta limpieza al final de la prueba o un tenant de prueba
reutilizado.

**2026-11-28 · GET /v1/platform/tenants no devuelve plan ni último acceso**
La consola solo puede mostrar nombre, dirección, alta y estado. Para ver plan y consumo hace falta
ampliar la consulta, y de paso paginar: hoy devuelve todos los negocios de una vez.

---

**2026-11-28 · El alta de un centro no crea al administrador del centro**
provisionTenant inserta el negocio y su dirección y emite platform.tenant.provisioned. El
consumidor del módulo de organización crea la entidad legal y la sucursal **si el worker está
corriendo**; **nadie crea el usuario administrador**. Consecuencia: un centro recién dado de alta
queda en «Creando» y nadie puede entrar, ni siquiera después de correr el worker.

**2026-11-28 · El alta queda en «Creando» sin worker**
El estado pasa a «Activo» cuando se consume el evento. Si el worker no corre, la consola muestra
«Creando» para siempre y no hay forma de saber si el alta se completó o se perdió.

**2026-11-28 · La consola no permite reintentar ni cancelar un alta**
Si la preparación falla, el negocio queda a medias y no hay botón para volver a intentar ni para
borrarlo desde la interfaz.

---

**2026-11-28 · Los negocios de prueba purgados dejan datos huérfanos en las tablas de negocio**
purgar-pruebas.mjs borra las filas de platform.*, pero no las de pp, crm, sales, etc.
Resultado: 270 sucursales y 1574 pacientes de negocios que ya no existen. Hay que purgar también por
enant_id huérfano y, mejor, no crear negocios en las pruebas.

**2026-11-28 · instalar.mjs no instala: solo imprime instrucciones**
El script que debería dejar un negocio listo imprime los curl para hacerlo a mano. datos:frescos
tuvo que crear el usuario y las sucursales por su cuenta. Conviene que instalar.mjs haga lo que su
nombre promete.

**2026-11-28 · pnpm datos:frescos deja los datos limpios, pero no reinicia la caja ni las ventas impagas**
Repone sucursales, pacientes, agenda, inventario y plantillas. Las ventas y la caja del día quedan
como estaban; falta que el escenario de caja quede siempre en el mismo estado.

---

**2026-11-28 · El alta de un centro no permite elegir plan**
La consola muestra «Facturación mensual» pero todos los centros quedan sin plan, así que el número
siempre da 0. El formulario de alta no pide plan y la API lo acepta opcional. Mientras tanto la
facturación estimada no sirve como indicador.

**2026-11-28 · La facturación del resumen es estimada, no cobrada**
Suma el precio de lista de los planes de los centros activos. No lee las facturas emitidas ni los
pagos. Un centro que no pagó sigue sumando.

---

**2026-11-28 · [RESUELTO 2026-11-28] La consola no permite asignar plan desde la pantalla**
La API ya expone GET /v1/platform/plans y POST /v1/platform/tenants/:id/plan, y el cliente web
tiene las funciones, pero el detalle del centro todavía no muestra el selector: el parche de la
interfaz no se aplicó. Por eso la facturación mensual sigue en cero.

**2026-11-28 · No hay pantalla de planes**
El catálogo se puede leer por API (3 planes con 5 límites cada uno) pero no crear ni desactivar
desde la consola, que es lo que pide HU-005.5.

---

**2026-11-28 · La sesión de soporte devuelve 500 y el registro no dice por qué**
Los dos endpoints de HU-022 están escritos y ypecheck pasa, pero abrir una sesión falla con 500 y
unos 40 ms. El registro de la API anota el estado y la ruta, **no el mensaje ni la traza**: no se
pudo diagnosticar desde el log. Hay que registrar error.message y error.stack en los 500 antes de
seguir con soporte.

**2026-11-28 · La observabilidad no alcanza para depurar**
Ver arriba: un 500 sin causa obliga a adivinar. Es la segunda vez en la sesión que se pierde tiempo
por esto.

---

**2026-11-28 · El horario de atención no existe como ajuste ni se valida**
HU-024 pide que la agenda deje de ofrecer horarios fuera del horario de la sucursal. Hoy no hay
ajuste de apertura y cierre, y createAppointment no valida franja horaria: solo rechaza el pasado y
el solapamiento. Implementarlo requiere (1) el ajuste por sucursal en pp.setting y (2) la
validación en el dominio de agenda, con su prueba. Sin lo segundo, mostrar el ajuste sería mentir en
la pantalla.

**2026-11-28 · El aviso de "profesional creado" se pierde**
Al completar el último paso, el bloque de primeros pasos desaparece y se lleva su mensaje de
confirmación. Hay que mover el aviso al panel o mostrar un "listo, ya podés dar turnos".

---

**2026-11-28 · datos:frescos no deja la agenda del día armada, y e2e depende de eso**
Después de limpiar y sembrar, el negocio demo queda con pacientes, tratamientos y una ficha firmada,
pero **sin los turnos de hoy**: la prueba de extremo a extremo espera encontrar filas en la agenda y
falla en el primer paso. Las semillas actuales no crean la agenda del día.

Consecuencia: pnpm datos:frescos y pnpm e2e **no se pueden encadenar todavía**. Hay que decidir si
la agenda de demostración se siembra o si la prueba crea sus propios turnos antes de mirar la tabla.
Lo segundo es más robusto: la prueba no debería depender de datos que otro comando puede borrar.

**2026-11-28 · datos:frescos devuelve código 1 aunque termine bien**
El script imprime «datos frescos listos» y sale con código 1: alguna semilla escribe en stderr y el
proceso termina mal. Un comando que _parece_ fallar cuando funcionó es peor que uno que falla: nadie
sabe si puede seguir.

---

## Deuda técnica de la interfaz

**2026-11-27 · Las pantallas no tienen pruebas automatizadas**
Se verificaron a mano en el navegador con capturas en docs/capturas/. Falta Playwright de extremo
a extremo: entrar, cobrar y comprobar el recibo.

**2026-11-27 · La enmienda de una ficha firmada no está en la interfaz**
La API la soporta (POST /v1/records/:id/amend) con motivo obligatorio, pero la pantalla solo
muestra el aviso. Es la única acción clínica que quedó sin botón.

**2026-11-27 · El panel no muestra indicadores**
Hoy solo elige la sucursal. El dueño espera ver algo al entrar: facturación del día, turnos y deuda.

**2026-11-27 · Los importes negativos no se explican**
En la ficha del paciente un saldo negativo aparece como «−\$ 750» sin decir que es a favor suyo.

**2026-11-27 · Sin íconos ni densidad para escritorio**
El diseño cumple contraste y jerarquía, pero no tiene iconografía y desaprovecha el ancho en 1440 px.

**2026-11-27 · El servidor de desarrollo no recarga el backend**
Tres veces una ruta nueva dio 404 porque la API seguía corriendo la versión anterior. Conviene
sx watch en el script dev de la API.

**2026-11-27 · Las pruebas de los scripts de datos no verificaban el estado HTTP**
Los scripts imprimían «creado» aunque la petición fallara, y eso ocultó un bug real de conversión.

---

## Deuda técnica de integraciones (fase 5)

**2026-11-27 · Los cuatro adaptadores reales no existen**
Hay puertos y simulados que funcionan de punta a punta. Conectar Google Calendar, Mercado Pago,
WhatsApp Business y AFIP es escribir un archivo por proveedor y probarlo con credenciales reales.

**2026-11-27 · La firma del webhook usa un único secreto global**
Debe ser por conexión y rotable. Además falta verificar el esquema de firma propio de cada
proveedor (Mercado Pago y Meta no firman igual).

**2026-11-27 · Los webhooks no disparan acciones**
Se registran y validan, pero no actualizan nada: un pago aprobado debería imputarse solo.

**2026-11-27 · Sin reintento automático de sincronización**
isRetryable y ackoffMs están probados, pero no hay cola que los use. Debe engancharse al
trabajador.

**2026-11-27 · La factura fiscal no se guarda**
El número y el CAE se devuelven al llamador y no quedan asociados a la venta.

---

## Deuda técnica del copiloto (fase 5)

**2026-11-27 · El adaptador de modelo real no existe**
DeterministicModel no redacta. El puerto ModelPort está listo para conectar cualquier proveedor,
con la verificación ssertGrounded que descarta respuestas con cifras inventadas.

**2026-11-27 · Solo seis consultas**
El copiloto entiende seis preguntas. Ampliar el catálogo es agregar una intención y su consulta,
no reentrenar nada; pero cualquier intento de texto libre queda fuera a propósito.

**2026-11-27 · El nombre del paciente se extrae con expresiones regulares**
Frágil ante nombres compuestos o preguntas raras. Con las seis intenciones alcanza; si se amplía,
conviene pedir el paciente por identificador en lugar de adivinarlo del texto.

---

## Deuda técnica del portal (fase 5)

**2026-11-27 · El enlace se emite pero no se envía**
issueToken devuelve el token en la respuesta; falta que comunicación lo mande por correo o
WhatsApp automáticamente al paciente.

**2026-11-27 · Sin pago desde el portal**
La tabla y el propósito payment existen, pero no hay cobro con tarjeta desde el portal.

**2026-11-27 · Sin reprogramación**
El paciente puede cancelar; para mover el turno tiene que cancelar y reservar de nuevo, y eso no
está explicado en la interfaz.

**2026-11-27 · Los permisos se otorgan a mano por esquema**
Otra vez un esquema nuevo sin GRANT para urea_platform (migración 0023). Conviene que el
ejecutor de migraciones aplique los permisos base a todo esquema nuevo automáticamente.
**Tercera vez que pasa** (payments/0056, 2026-12-04; comms/0059, 2026-12-04 — este último
encontrado al probar el webhook de `HU-056`): cada vez que un módulo nuevo necesita resolver el
tenant desde un webhook con `withPlatformTx`, aparece el mismo permiso faltante. Ya no es una
casualidad — conviene resolverlo de raíz la próxima vez que se toque el ejecutor de migraciones.

---

## Deuda técnica de inventario (fase 5)

**2026-11-27 · El consumo no se dispara al atender**
consumeForAppointment funciona, pero nadie lo llama al marcar asistencia. Debe consumirlo el
trabajador desde scheduling.appointment.status_changed.

**2026-11-27 · El costo del consumo no se asienta**
No hay asiento de costo de insumos: el margen real sigue sin poder calcularse.

**2026-11-27 · No hay transferencias entre sucursales**
El tipo de movimiento existe ( ransfer_in/ ransfer_out) pero no hay operación que mueva stock
entre sedes de forma atómica.

**2026-11-27 · Sin lotes ni vencimientos**
Para cremas y ampollas hace falta lote y fecha de vencimiento; hoy el stock es un número por
producto.

**2026-11-27 · La compra no genera cuenta por pagar**
Ingresar stock no crea deuda con el proveedor ni asiento en el libro.

---

## Deuda técnica de comisiones (fase 4)

**2026-11-26 · El devengo no lo dispara el evento de asistencia**
staff.commission.accrue existe y es idempotente, pero nadie lo llama al marcar un turno como
atendido. Debe consumirlo el trabajador desde scheduling.appointment.status_changed.

**2026-11-26 · La liquidación no verifica solapamientos entre quincenas**
Si se liquida la primera quincena dos veces con meses distintos no hay conflicto, pero falta la
guarda explícita contra períodos superpuestos.

**2026-11-26 · El pago de la liquidación no genera asiento**
Se marca paid y nada más: no sale del libro mayor ni afecta la caja.

---

## Deuda técnica de retención (fase 4)

**2026-11-26 · La purga efectiva no está implementada**
Hay anonimización y exportación; el borrado físico de documentos y mensajes vencidos no ejecuta
todavía, solo se informa en el reporte de vencimientos.

**2026-11-26 · El trabajo programado de retención no existe**
El informe de vencimientos se pide a mano. Debe correr mensualmente y dejar constancia.

**2026-11-26 · Falta el borrado por pedido del titular con conservación legal**
Si alguien pide borrar sus datos y hay obligación de guarda, hay que anonimizar y explicarlo por
escrito; hoy no hay circuito.

**2026-11-26 · Las políticas por defecto son genéricas**
Los plazos sembrados (120 meses) hay que validarlos con abogado antes del primer cliente real.

---

## Deuda técnica de suscripciones (fase 4)

**2026-11-26 · El catálogo de planes estaba vacío y platform.plan.id sin valor por defecto**
Ningún negocio podía suscribirse. Se sembraron tres planes (esencial, profesional, estudio) en la
migración 0017 y se agregaron los permisos que faltaban en 0018.

**2026-11-26 · Los límites no se aplican al crear recursos**
ssertCanAdd existe y está probado, pero ningún módulo lo llama todavía. Hoy un negocio puede
pasarse del plan sin que nada lo frene. Debe engancharse en iam.createUser, org.createBranch y
crm.createPatient.

**2026-11-26 · La factura del SaaS no se cobra**
Se emite y queda registrada; no hay integración de cobro recurrente ni reintento por pago fallido.

**2026-11-26 · El precio no sale del plan, lo manda el cliente**
subscribe recibe priceMinor en la petición. Debe tomarlo de platform.plan.price_minor y
rechazar cualquier otro valor.

**2026-11-26 · No hay aviso de vencimiento ni de límite alcanzado**
Falta emitir eventos para que comunicación avise al negocio antes de cortar el servicio.

---

## Deuda técnica de reportes (fase 4)

**2026-11-26 · Los reportes consultan la base en vivo**
Con 24.000 clientes y dos años de movimientos, el tablero va a necesitar agregados precalculados
(vistas materializadas o tabla de resumen diario). Hoy mide bien solo con volúmenes chicos.

**2026-11-26 · La ocupación no se calcula desde los horarios de sucursal**
La fórmula existe y está probada, pero no hay consulta que la alimente: falta cruzar turnos con
pp.branch_hours.

**2026-11-26 · No hay comparación interanual ni proyección**
Solo se compara contra el período inmediatamente anterior.

**2026-11-26 · Los reportes no se pueden exportar**
REP-09 pide exportar a PDF y Excel; no existe.

**2026-11-26 · Falta el tablero por profesional y por sucursal**
Todo se agrega a nivel negocio. Un dueño con tres sedes quiere verlas separadas.

**2026-11-26 · Los importes viajan como texto en las respuestas**
Otra vez la conversión manual de BigInt. Es la cuarta vez: conviene un serializador global en la API
en lugar de repetirlo en cada módulo.

---

## Deuda técnica de comunicación (fase 3)

**2026-11-25 · El adaptador real de envío no existe**
Solo hay MemoryAdapter, que no envía nada. El puerto MessagePort está listo para SMTP
(Mailpit en desarrollo), Twilio y WhatsApp Business.

**2026-11-25 · El despacho no corre solo**
dispatchDue existe y funciona, pero no está enganchado al trabajador. Falta que el trabajador lo
llame cada minuto junto con el despachador de eventos.

**✅ 2026-12-04 · No hay webhooks de entrega (parcial: Twilio sí, correo no)**
`HU-056` agrega el webhook de estado de Twilio: un envío llega a "delivered" o "bounced" de
verdad, y un rebote duro suprime la dirección para siempre (`comms.suppression`). Queda sin
resolver la parte de correo: no hay adaptador real de correo todavía (ver `HU-054`), así que no
hay webhook de correo que procesar. Tampoco se distingue el `ErrorCode` real de Twilio — ver
supuestos de `HU-056`.

**2026-11-25 · Los recordatorios no se cancelan al cancelar el turno**
Si el turno se cancela, el mensaje programado sigue en cola. Falta enganchar
scheduling.appointment.status_changed para cancelarlo.

**2026-11-25 · El horario de silencio usa UTC**
Debería usar la zona de la sucursal. Hoy usa getUTCHours, que para Argentina adelanta tres horas.

**2026-11-25 · Sin plantillas por WhatsApp con formato aprobado**
WhatsApp exige plantillas preaprobadas por Meta; el modelo actual no lo contempla.

**2026-12-04 · Reprogramar un turno no cancela el recordatorio del horario viejo**
`HU-055` cerró "los recordatorios no se cancelan al cancelar el turno" (ver "Resueltos"), pero
solo para cancelación. Al investigar encontramos que reprogramar tiene el mismo problema:
`scheduling.appointment.rescheduled` no es el mismo evento que `status_changed`, el trabajador no
lo escucha, y el turno viejo (que queda `rescheduled`) puede tener un recordatorio en cola para un
horario que ya no es el del paciente. No se tocó porque la entrada original (2026-11-25) solo
pedía la cancelación — no inventar alcance, regla 2 de `AGENTS.md`.
→ Lo destraba: escuchar también `scheduling.appointment.rescheduled` en el trabajador y cancelar
los recordatorios del `appointmentId` viejo con la misma `cancelAppointmentReminders` que ya existe.

**✅ 2026-12-04 · Corregido lo de arriba — reprogramar ya cancela el recordatorio viejo**
`apps/worker/src/handlers.ts` ganó `handleAppointmentRescheduled`, enganchado a
`scheduling.appointment.rescheduled` en `index.ts`, que llama a `cancelAppointmentReminders` con
el `from` del evento (el turno viejo) — exactamente lo que la entrada de arriba pedía, sin tocar
nada más: no agenda un recordatorio nuevo para el turno reprogramado (eso sigue siendo manual,
como para cualquier turno nuevo) ni ofrece el hueco a la lista de espera (`AGE-14` solo escucha
`status_changed`; si corresponde extenderlo a reprogramaciones también es una decisión aparte, no
la pidió esta entrada — anotado para no perderlo).

2 pruebas nuevas en `apps/worker/src/handlers.test.ts` (con los módulos simulados, mismo criterio
que el resto del trabajador): cancela el recordatorio del turno viejo y no del nuevo, y no toca
comisión/stock/lista de espera. `pnpm verify` completo en verde salvo lo ya conocido
(`check:boundaries` por versión de Node): 791 de 794.

**2026-12-04 · Falta la bandeja de conversaciones (`COM-08`)**
`HU-056` cerró `COM-07` (estado real de entrega). Queda `COM-08`: mensajes entrantes (WhatsApp/SMS
que contesta el paciente), resolver el paciente por el número de teléfono, un hilo por
cliente/canal y poder responder desde el sistema. Se dejó explícitamente afuera de `HU-056` para
no mezclar dos alcances grandes en una historia (regla 1 de `AGENTS.md`).
→ Lo destraba: una historia propia. Necesita, además del backend, configurar en la consola de
Twilio la URL de "A Message Comes In" (hoy solo se configuró el `StatusCallback`, por mensaje, no
hace falta tocar la consola) y probablemente una pantalla (mismo patrón que `AGE`/`DOC`: API
primero, pantalla después).

**✅ 2026-12-05 · HU-061 (COM-08, Should) — bandeja de conversaciones, la mitad de API**
La mitad de backend de lo de arriba: `POST /v1/comms/webhooks/twilio/inbound` (firma verificada,
mismo esquema que el de estado) resuelve el paciente por teléfono buscando en todos los negocios
—misma causa que `COB-07`: una sola cuenta de Twilio compartida— e inserta en la nueva
`comms.inbound_message` (idempotente por `MessageSid`, `UNIQUE (tenant_id, provider_message_id)`

- `ON CONFLICT DO NOTHING`). `GET /v1/comms/conversations/:patientId/:channel` devuelve el hilo
  (`UNION ALL` entre `comms.inbound_message` y `comms.message`, en orden). `POST
.../reply` responde desde el sistema: `enqueueMessage` ahora acepta `body` en vez de
  `templateCode` para un envío puntual sin plantilla, pasando por el mismo consentimiento,
  supresión y cupo del plan (`COM-09`) que cualquier otro mensaje — no se inventó un camino de
  envío aparte para las respuestas.

**Cuarta vez que aparece el mismo olvido de `GRANT`**: `aurea_platform` nunca tenía acceso al
esquema `crm` (lo necesita para resolver el paciente por teléfono entre negocios, igual patrón
que `portal` 0023, `payments` 0056, `comms` 0059 — y ahora esto, `comms` 0061 otra vez, pero
sobre el esquema `crm`). Van cuatro módulos distintos con el mismo hueco en su migración
original. Sigue siendo deuda del ejecutor de migraciones (debería validar, al crear un esquema,
si algún módulo ya hace `withPlatformTx` contra esquemas ajenos y recordar el `GRANT`), no algo
que se vaya a seguir parchando módulo por módulo cada vez que aparece.

**Bug encontrado en el camino, no de producto**: la ambigüedad documentada en los supuestos de
`HU-061` (dos pacientes de negocios distintos con el mismo teléfono: la búsqueda cruzada toma el
primero que encuentra, sin poder distinguirlos) se manifestó solo escribiendo las pruebas: un
número de teléfono fijo usado en una prueba de aceptación chocaba con pacientes de corridas
anteriores de la misma prueba (la base de desarrollo no se resetea entre corridas). Se corrigió
generando el teléfono de prueba a partir de `Date.now()` — no es un bug de `HU-061`, es el mismo
límite ya conocido, pero vale la nota para quien escriba la próxima prueba que dependa de un
teléfono.

11 pruebas de aceptación nuevas (`apps/api/src/comms.test.ts`): entrante de paciente conocido
queda en el hilo, número desconocido no genera error, el mismo `MessageSid` repetido no duplica,
firma inválida se rechaza, el hilo mezcla entrante/saliente en orden, responder encola sin
plantilla, responder sin cuerpo se rechaza, y responder a quien pidió no ser contactado queda
suprimido. `pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por versión
de Node): 799 de 802.

→ De `COM`, falta el adaptador de correo real y la pantalla de la bandeja (API primero, pantalla
después, mismo patrón que el resto del proyecto).

**✅ 2026-12-05 · HU-062 (COB-01, Must) — credenciales de pasarela por negocio**
Hasta ahora, `MERCADOPAGO_ACCESS_TOKEN` era una sola cuenta para toda la plataforma (la causa
raíz detrás de `HU-059` siendo una operación de operador, no de negocio). Esta historia le da a
cada negocio la opción de guardar su propia credencial, por sucursal si quiere
(`payments.gateway_credential`, 0062). El token se cifra en reposo con AES-256-GCM
(`CREDENTIALS_ENCRYPTION_KEY`, un mecanismo de cifrado de campo que no existía en el proyecto
todavía — se armó chico y específico para esto, no uno genérico).

**Decisión de diseño que evita inventar un segundo concepto**: en vez de "qué entorno está
activo" separado de "qué credenciales existen", cada negocio puede guardar varias (una de
prueba, una de producción) pero como máximo una **activa** a la vez por alcance — la activa es
directamente la que se usa. Guardar una nueva activa desactiva la anterior en la misma
transacción. Así "nunca cae a un entorno de prueba silenciosamente" queda satisfecho sin
necesidad de un `fallback` implícito: o hay una activa, o no hay ninguna (y ahí se rechaza con
mensaje claro), nunca hay ambigüedad entre cuál.

**El problema real sin solución limpia, documentado en la historia**: el aviso de Mercado Pago
no dice de qué negocio es. Con un token por negocio, confirmarlo significa probar el aviso
contra cada credencial activa configurada (y la global, al final) hasta que una lo reconozca —
funciona porque los ids de Mercado Pago son globales, pero no escala sin límite. La solución de
fondo es que Mercado Pago sea una integración OAuth ("Marketplace", con autorización por
negocio), que es una pieza bastante más grande que esta historia y no fue lo que se pidió. Queda
anotado para cuando haya muchos negocios con credencial propia.

**La conciliación (`COB-07`) queda sin tocar a propósito**: sigue mirando solo la cuenta
compartida. Un negocio con token propio no se concilia todavía — hueco conocido, no inventado
como alcance de esta historia.

9 pruebas de aceptación nuevas (`apps/api/src/payments.test.ts`): sin credencial propia sigue
usando la global, el token nunca se devuelve al guardar ni al listar, activar una nueva desactiva
la anterior, con credencial propia la usa, el webhook confirma el pago de un negocio con
credencial propia, sin ninguna activa el cobro se rechaza con 412 y un mensaje claro, y sin el
permiso se rechaza con 403. `pnpm verify` completo en verde salvo lo ya conocido
(`check:boundaries` por versión de Node): 811 de 814.

**✅ 2026-12-05 · HU-063 (COB-03, Should) — seña al reservar un turno**
`HU-053` ya había dejado `payments.payment_intent.purpose = 'deposit'` y `appointment_id`
preparados sin usar, anticipando exactamente esta historia. `payments.deposit_policy` (0063)
guarda el importe de la seña por negocio o por servicio puntual (el puntual gana). Si el
servicio reservado desde el portal tiene una política activa, `portal.book()` crea el intento de
seña (`createDepositPayment`, vence a los 30 minutos) y devuelve el link de pago junto con el
turno. Pagarla pasa por el mismo `handleMercadoPagoWebhook` de siempre — nunca miró `purpose`,
así que no hizo falta tocarlo.

**Decisión para no tocar seis archivos de cinco módulos**: se evaluó agregar un estado de turno
nuevo (`pending_deposit`) para que "el turno queda reservado solo cuando la seña se acredita"
fuera literal. Se encontró que `iam`, `records`, `retention`, `scheduling` y `portal` ya
enumeran a mano los estados "activos" de un turno en consultas sueltas (`status IN
('scheduled','confirmed',...)`) — agregar un estado nuevo obligaba a revisar y decidir en cada
uno de esos seis lugares si correspondía incluirlo. Se optó por lo que ya pedía la historia sin
inventar ese alcance: el turno sigue en `scheduled` (ya ocupa el horario desde que se crea, que
es lo que evita el choque con otra reserva) y el trabajador lo cancela si la seña vence sin
pagarse — mismo efecto práctico ("se libera si no se paga a tiempo"), sin la cirugía de seis
archivos. Anotado por si en el futuro hace falta de verdad distinguir "reservado" de "confirmado
con seña paga" en alguna consulta.

Trabajo programado nuevo en el trabajador (`payments.expire_deposits`, cada minuto): busca
intentos de seña vencidos y cancela el turno con el mismo `scheduling.changeAppointmentStatus`
de siempre — por eso cancelar recordatorios y ofrecer el hueco a la lista de espera (`HU-055`,
`HU-057`) siguen funcionando para una seña vencida sin que nadie tuviera que reconectar nada.

12 pruebas de aceptación nuevas, repartidas entre `apps/api/src/portal.test.ts` (reservar sin
seña no cambia nada, reservar con seña devuelve el link, pagarla acredita la cuenta sin tocar el
turno, no pagarla a tiempo lo libera, sin el permiso no se puede configurar una política) y
`apps/api/src/payments.test.ts` (sin política no hay seña, la general aplica a cualquier
servicio, la puntual le gana a la general, desactivar la puntual vuelve a la general).
`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por versión de Node):
820 de 823.

→ De `COB`, solo queda la factura fiscal (`COB-08`/`09`/`10`), bloqueada por un CUIT y
certificado real de AFIP que todavía no existen.

**Modo de trabajo desde el 2026-12-05 (pedido explícito del usuario)**: "a partir de ahora no me
consultes más... si hay bloqueo anotalo y saltealo, avanza sin consultarme con otra cosa, si
surgen bugs arreglalos. No te quedes esperando mi ok." A partir de esta entrada, las historias
que siguen se encaran sin pedir confirmación de alcance ni de arranque — un bloqueo real
(credencial que solo el usuario puede dar, decisión de negocio que no está en los documentos
fuente) se anota acá y se sigue con la próxima, no se espera respuesta.

**✅ 2026-12-05 · Adaptador real de correo (SendGrid) — completa lo que faltaba de `COM`**
Hasta esta entrada, `comms.getMessagePort()` era un solo adaptador para **todos** los canales:
con Twilio configurado (`HU-054`), un envío por `email` fallaba siempre, porque `TwilioAdapter`
tira un error a propósito para ese canal (nunca fue su proveedor). No era un caso raro: era
imposible mandar un correo real desde el día que se configuró Twilio.

Se agregó `SendGridAdapter` (mismo patrón que `TwilioAdapter`/`MercadoPagoAdapter`: simulado sin
credenciales, real con `SENDGRID_API_KEY`/`SENDGRID_FROM_EMAIL`) y `CompositeAdapter`, que ahora
enruta cada canal a su propio proveedor en vez de elegir uno solo para todos. `whatsapp`/`sms`
siguen yendo a Twilio exactamente igual que antes; `email` ahora tiene su propio camino,
independiente.

**Proveedor elegido sin consultar (a pedido explícito del usuario, ver la entrada de arriba)**:
SendGrid, por ser de Twilio — mismo tipo de cuenta/API key que el resto de `comms`, sin agregar
un proveedor nuevo a evaluar.

**Pendiente del lado del usuario, no del código**: verificar el dominio o el remitente en la
consola de SendGrid antes de poder mandar de verdad — mismo tipo de paso que ya hacía falta para
el número de SMS en Twilio.

13 pruebas de aceptación nuevas: `sendgrid-adapter.test.ts` (4, con `fetch` reemplazado) y
`port.test.ts` reescrito (7, ahora prueba el enrutador por canal en vez de un único adaptador —
cada combinación de credenciales presentes/ausentes se prueba por separado, mismo criterio que
ya usaba para Twilio solo). `pnpm verify` completo en verde salvo lo ya conocido
(`check:boundaries` por versión de Node): 828 de 831.

→ De `COM`, solo queda el número de SMS propio (pendiente del usuario, verificar su teléfono en
Twilio) y la pantalla de la bandeja de conversaciones (`COM-08`, `HU-061`).

**2026-12-04 · El webhook de entrega trata cualquier "undelivered"/"failed" como rebote duro**
Simplificación consciente de `HU-056` (ver sus supuestos): no distingue el `ErrorCode` real de
Twilio, que tiene decenas y está documentado como sujeto a cambio. Una dirección puede quedar
suprimida por un error que en realidad era transitorio.
→ Lo destraba: mirar los `ErrorCode` reales que aparecen en producción y decidir cuáles ameritan
supresión permanente vs. solo reintentar.

---

## Deuda técnica de archivos (fase 3)

**2026-11-25 · El adaptador de producción (S3 o MinIO) no está escrito**
Solo existe LocalStorage, que escribe en disco y firma con HMAC. Sirve para desarrollo y pruebas;
no reparte entre servidores. El puerto StoragePort ya está definido para enchufarlo.

**2026-11-25 · La carga viaja en base64 dentro del JSON**
Simple y suficiente para adjuntos chicos, pero gasta 33 % más de tráfico y no permite subidas
grandes ni reanudables. Debe pasar a carga directa al almacenamiento con URL prefirmada.

**2026-11-25 · No hay análisis antivirus**
El tipo se valida por declaración y extensión, no por contenido real. Un PDF con carga maliciosa
entra igual. Falta un paso de cuarentena y escaneo.

**2026-11-25 · La descarga no verifica la firma del enlace**
/v1/documents/:id/content valida sesión y tenant, no la firma del enlace devuelto por
getDocument. La firma se emite pero no se exige.

**2026-11-25 · No hay cuota de almacenamiento por negocio**
El plan puede definir un límite; hoy nada lo aplica.

---

## Deuda técnica de fichas clínicas (fase 3)

**2026-11-25 · El acceso de emergencia no notifica a nadie**
Queda registrado en la bitácora, pero no dispara aviso al responsable ni aparece en un tablero.
Un acceso de emergencia que nadie mira no sirve.

**2026-11-25 · La plantilla no se versiona**
Si se cambia la definición de campos, las fichas viejas siguen apuntando a la definición nueva y
una validación posterior puede rechazar contenido histórico.

**2026-11-25 · No hay adjuntos ni imágenes en la ficha**
Llegan con el módulo de archivos (DOC).

**2026-11-25 · La firma es un registro de usuario y hora, no una firma digital**
No hay certificado, ni hash encadenado, ni sellado de tiempo. Para validez probatoria fuerte falta
ese paso.

**2026-11-25 · La exportación de la historia clínica no existe**
REG-09 pide exportar para el paciente; hoy no hay forma de entregarle su historia.

---

## Deuda técnica de cobros (fase 2)

**2026-11-25 · El número de recibo se calcula contando filas**

extReceiptNumber usa count(*) + 1. Con dos cajas cobrando a la vez en la misma sucursal
pueden chocar; el índice único lo impide, pero el error llega al operador. Debe usar una secuencia
de base (
extval) por sucursal.

**2026-11-25 · La anulación del cobro no genera asiento de reversa**
Borra las imputaciones y marca el pago, pero el libro sigue con el asiento original. Falta el
asiento inverso.

**2026-11-25 · Sin conciliación de tarjetas ni transferencias**
No hay importación del resumen de la terminal ni matching automático.

**2026-11-25 · Sin mora ni planes de pago**
La antigüedad se informa; no hay recargo por atraso ni acuerdo de cuotas.

**2026-11-25 · Los pagos no se pueden dividir entre medios**
Un cobro tiene un solo medio. Pagar mitad efectivo y mitad tarjeta requiere dos cobros.

---

## Deuda técnica de finanzas (fase 2)

**2026-11-25 · El cargo por venta no lo dispara el evento todavía**
sales.sale.created existe, pero la venta y el cargo se llaman por separado. Si el segundo paso
falla, la venta queda sin cargo. Debe consumirlo el trabajador, en la misma unidad de trabajo.

**2026-11-25 · El costo de venta no se asienta**
No hay asiento de costo ni cuenta de inventario: solo ingreso. El margen real llega con inventario.

**2026-11-25 · El cierre de caja con faltante no genera asiento**
Queda registrado en la sesión de caja y en el evento, pero la diferencia no se contabiliza contra
una cuenta de ajuste.

**2026-11-25 · Falta el arqueo por medio de pago**
El cierre compara solo efectivo; las tarjetas y transferencias se informan pero no se contrastan
contra el resumen de la terminal.

**2026-11-25 · Sin cierre de período ni bloqueo de fechas**
Nada impide asentar en un mes ya cerrado.

**2026-11-25 · El trabajo se hace directamente sobre main**
La regla 1 de AGENTS.md pide una rama por historia. Se trabaja sobre main por pedido explícito
del responsable (velocidad). La excepción queda registrada acá y se revisa antes de incorporar
colaboradores.

---

## Deuda técnica de ventas (fase 2)

**2026-11-25 · La venta no genera todavía el cargo en la cuenta corriente**
Emite sales.sale.created, pero nadie lo consume: el asiento contable llega con el módulo de
finanzas. Hasta entonces una venta no mueve el saldo del cliente.

**2026-11-25 · No hay tope de descuento por rol**
discountPercent calcula el porcentaje, pero no se compara contra el permiso del usuario. La
autorización por tope y la aprobación quedan pendientes.

**2026-11-25 · El descuento se puede cargar como servicio con precio negativo desde la API**
La validación de dominio lo impide, pero la ruta permite kind: "service" con precio negativo
porque convierte el precio con parse. Hay que rechazarlo en la ruta también.

**2026-11-25 · Sin estados de presupuesto más allá de la conversión**
No hay envío, aceptación ni vencimiento automático.

**2026-11-25 · Los importes viajan como texto en las respuestas**
Evita el fallo de serialización de BigInt, pero conviene un serializador único para todos los
módulos en lugar de repetir la conversión.

---

## Deuda técnica de agenda (fase 1)

**2026-11-24 · Los horarios de sucursal no se usan todavía**
La disponibilidad calcula huecos sobre una ventana que pasa el cliente, no sobre pp.branch_hours.
Falta conectarlos.

**2026-11-24 · Sin serie de turnos ni lista de espera**
AGE-12 y AGE-13 quedan pendientes.

**2026-11-24 · El sobrecupo con permiso no existe**
La exclusión de la base rechaza siempre; no hay camino autorizado para forzar un sobrecupo.

**2026-11-24 · El precio del turno se guarda pero no se toma del catálogo**
createAppointment acepta priceMinor opcional y por defecto guarda cero. Debe resolverlo con
catalog.priceFor al crear, y así queda congelado en el turno.

**2026-11-24 · La reprogramación no valida el estado del turno original**
Se puede reprogramar un turno ya atendido. Falta la guarda.

---

## Deuda técnica del catálogo (fase 1)

**2026-11-24 · La actualización masiva de precios no existe**
CAT-06 pide simulación, programación y reversión; hoy se cambia un precio por vez.

**2026-11-24 · Sin costos ni márgenes**
CAT-07 y REP-08 necesitan costo por servicio. No está modelado.

**2026-11-24 · Los paquetes no se pueden editar**
Se crean y quedan. Falta versionar el paquete igual que el precio.

---

## Deuda técnica de clientes (fase 1)

**2026-11-24 · Las rutas de clientes usan el contexto de desarrollo por cabeceras**
x-tenant-id y x-user-id en lugar de la sesión. Es la misma deuda que organización, y ahora está
en dos módulos: conviene unificarla antes de seguir agregando rutas.

**2026-11-24 · check-rls tenía 17 tablas sin verificar**
La lista de esquemas era fija y no incluía iam ni crm. Ahora descubre los esquemas solo; el
número pasó de 16 a 33 tablas. El fallo estaba en el verificador, no en las tablas.

**2026-11-24 · La unificación de duplicados no está implementada**
Se detectan y se advierten, pero no hay forma de fusionar dos fichas conservando el historial.

**2026-11-24 · La importación y exportación de clientes no existe**
Los requisitos CLI-11 y CLI-12 quedan pendientes.

**2026-11-24 · Falta la búsqueda por identificador fiscal y la paginación por cursor**
La búsqueda actual usa LIMIT simple; con 24.000 clientes hay que pasar a cursor.

---

## Deuda técnica del paso 0.11

**2026-11-24 · El trabajador arranca sin cola persistente propia**
El despachador usa el outbox de la base con bloqueo por fila. Alcanza para el volumen actual y evita
sumar un broker. Si el volumen crece, se evalúa una cola dedicada.

**2026-11-24 · Los manejadores de eventos solo registran**
Existen los tres manejadores del alta de negocio, pero todavía no crean datos: el alta de organización
se llama directo desde plataforma. Cuando el despachador esté en marcha (0.13), se cambia a evento.

**2026-11-24 · Sin trazas distribuidas**
Hay identificador de solicitud y métricas, no OpenTelemetry. Se agrega cuando haya más de un servicio
en juego.

---

## Deuda técnica del paso 0.10

**2026-11-24 · La interfaz usa Vite en lugar de Next.js**

`next build` falla de forma reproducible por el sistema de módulos del monorepo. Ver ADR-009. Se
revisa si aparece la necesidad de renderizado en servidor.

**2026-11-24 · El token de sesión vive en sessionStorage**
Un XSS podría leerlo. La cookie HttpOnly ya se emite; falta que la interfaz la use y saque el token
del almacenamiento accesible por JavaScript.

**2026-11-24 · El identificador de negocio se escribe a mano en el login**
Temporal: en producción se resuelve por el dominio (la API ya tiene /v1/tenant/resolve).

**2026-11-24 · No hay pruebas de la interfaz**
No hay pruebas de componente ni de extremo a extremo. Lo que existe es verificación manual y el
build. Entra con Playwright en el paso 1.11.

**2026-11-24 · Falta el service worker para que la PWA sea instalable**
El manifiesto y el ícono están; Chrome exige además un service worker con manejador de etch.
Se completa en el paso 0.13 (distribución local y PWA).

---

## Deuda técnica del paso 0.8

**2026-11-24 · El paso 0.9 (soporte y cuotas) se resolvió junto con 0.8**
Las tres piezas comparten esquema y ruta, así que se implementaron en el mismo lote. Falta la
pantalla de soporte y el banner visible de impersonación, que dependen de la interfaz (0.10).

**2026-11-24 · La impersonación no cambia todavía la identidad efectiva**
udit.support_session registra consentimiento, motivo y vencimiento, y la bitácora guarda quién
impersona. Falta que el middleware de identidad acepte la sesión de soporte y marque cada acción.

**2026-11-24 · Las cuotas no reinician por período**
udit.quota guarda límite y consumo, pero no hay tarea que reinicie el consumo al cambiar el
período. Se resuelve con el trabajador programado (0.11).

---

## Deuda técnica del paso 0.7

**2026-11-24 · El paso pedía aprobación previa y no se pidió**
El flujo marca 0.7 como crítico y exige presentar el plan. Se ejecutó con la autonomía otorgada
por el responsable del proyecto. Queda registrado como decisión, no como omisión.

**2026-11-24 · Faltan passkeys, invitaciones por correo y recuperación de acceso**
El alcance del paso incluye WebAuthn, invitación por email y reset de contraseña. Hoy hay alta
directa con contraseña, TOTP y sesiones. El resto queda para cuando exista el envío de correo
(0.12) y una pantalla donde usarlo (0.10).

**2026-11-24 · El token de sesión viaja también en el cuerpo del login**
El navegador usa la cookie HttpOnly; los clientes de API reciben el token en el JSON. Revisar si
en producción conviene exigir cookie y eliminar el token del cuerpo.

**2026-11-24 · No hay prueba de que los logs no filtren contraseñas**
La redacción existe en el logger, pero falta una prueba que la verifique de punta a punta.

**2026-11-24 · El primer usuario se crea sin sesión (bootstrap)**
Si el negocio no tiene usuarios, el primer alta se acepta y queda administrador. Es necesario para
el arranque, pero conviene limitarlo por ventana de tiempo y registrar el hecho.

---

## Deuda técnica del paso 0.6

**2026-11-23 · El contexto de desarrollo viaja en cabeceras**
`x-tenant-id` y `x-user-id` identifican al llamador en `/v1/org/*`. Es explícito y temporal:
el paso 0.7 lo reemplaza por identidad real. No exponer esta API fuera de la máquina de desarrollo.

**2026-11-23 · provisionOrg se llama directo, no por evento**
El consumidor de platform.tenant.provisioned existe como función, pero el despachador de outbox
llega en el paso 0.11. Hasta entonces el alta de negocio no crea entidad legal automáticamente.

**2026-11-23 · ranch_legal_entity_history solo registra el alta**
Falta registrar los cambios de entidad legal de una sucursal (la tabla existe y está protegida).

**2026-11-23 · countBranchData solo mira horarios**
Cuando existan turnos y ventas, el conteo de "datos asociados" tiene que incluirlos, o se podrá
borrar una sucursal con historia.

---

## Deuda técnica del paso 0.5

**2026-11-23 · La API valida a mano, sin esquemas Zod ni OpenAPI**
Las rutas comprueban los campos con `if` en lugar de esquemas Zod y no publican OpenAPI. Funciona
para 6 rutas; con 60 es insostenible. Se regulariza cuando se agregue el segundo grupo de endpoints
(paso 0.6).

**2026-11-23 · Autenticación de operador por token de desarrollo**
`PLATFORM_DEV_TOKEN` es una comparación de texto plano. Sirve para local; el paso 0.7 la reemplaza
por identidad real con segundo factor. No exponer esta API fuera de la máquina de desarrollo.

**2026-11-23 · El esquema `platform` queda fuera de `check-rls`**
Sus tablas son globales (un negocio no se puede scopear a un negocio) y se protegen por rol, no por
política. Está documentado en `tools/ci/check-rls.mjs`. Si alguna tabla de `platform` guarda datos
de pacientes, debe entrar al verificador.

**2026-11-23 · `platform.tenant.status.changed` no se emite todavía**
`changeTenantStatus` invalida la caché en proceso pero no publica el evento. Se agrega cuando haya
consumidores reales (paso 0.7), para no publicar un contrato que nadie escucha.

**2026-11-23 · Las pruebas de la API necesitan base viva**
`apps/api/src/platform.test.ts` usa `inject` contra PostgreSQL real. Igual que `test:isolation`, no
corre en CI todavía; hay que decidir el servicio de base al armar el pipeline (0.13).

---

## Deuda técnica del paso 0.4

**2026-11-23 · `defineTenantTable` castea el tipo de Drizzle**
La firma de `pgTable` no admite columnas dinámicas con tipos precisos, así que el helper castea.
La forma real no depende de TypeScript: la verifican `check-rls` (catálogo de PostgreSQL) y la suite
de aislamiento. Revisar cuando el primer módulo concreto use el helper (paso 0.5).

**2026-11-23 · El despachador del outbox queda para 0.11**
`publishEvent`, `claimBatch` con `SKIP LOCKED` y `claimInbox` están implementados y probados. El
worker con pg-boss (reintentos, espera exponencial, cola de errores) necesita el worker, que llega en
0.11. Hasta entonces el outbox se llena pero nadie lo vacía: **no usar eventos en producción**.

**2026-11-23 · `test:isolation` no está en CI**
Necesita una base viva y crea un esquema temporal. Se corre a mano con `pnpm test:isolation`. Al
armar el CI (0.13) hay que decidir si se levanta un servicio de Postgres o se usa Testcontainers.

**2026-11-23 · `pnpm db:reset` no implementa `--fresh`**
El script apunta a `node tools/db/migrate.mjs --fresh`, pero el ejecutor todavía no interpreta ese
argumento. Mientras tanto, reiniciar es `pnpm infra:reset && pnpm infra:up && pnpm db:migrate`.

---

## Huecos detectados por las pruebas de concepto (paso 0.2)

**2026-11-22 · La agenda no tiene vista móvil**
A 390 px entran 2,5 de 30 columnas. La grilla de recursos no sirve en un teléfono: hace falta otra
pantalla (agenda del día por profesional, o lista). ADR-005.
→ Lo destraba: diseñar la vista móvil al construir el módulo `AGE`.

**2026-11-22 · La prueba de tiempo real no probó filtrado por sucursal**
La distribución de conexiones colapsó los canales: las 100 conexiones de cada negocio cayeron todas
en la misma sucursal. Midió volumen, no reparto. ADR-008.
→ Lo destraba: repetir con distribución cruzada al construir el módulo de tiempo real.

**2026-11-22 · Sin prueba de caída de instancia en tiempo real**
Falta verificar que los clientes reconectan solos a un nodo sano cuando el suyo se cae. ADR-008.

**2026-11-22 · Fórmulas de formulario limitadas a suma y resta**
No hay IMC ni expresiones arbitrarias. Alcanza para la ficha de ejemplo, no para todo. ADR-007.

**2026-11-22 · Plan B si la grilla propia se desvía**
`ilamy-calendar` (MIT, con vistas por recurso y arrastre) queda como reemplazo concreto. ADR-005.

**2026-11-22 · Las pruebas de fronteras dependen del tiempo**
Analizan el árbol completo y tardan varios segundos; se subió el límite a 30 s para evitar fallos
intermitentes. A vigilar si el repositorio crece.

---

## Resueltos

**✅ 2026-11-22 · Paso 0.2 completo — cuatro pruebas de concepto con mediciones**
ADR-005 agenda (82 kB gzip, 58 fps de arrastre) · ADR-006 RLS con pooler (40/40 sin fuga) ·
ADR-007 formularios (12 pruebas, 2 de propiedades) · ADR-008 tiempo real (p95 17 ms con 2.000
conexiones).

**✅ 2026-11-22 · Infraestructura local funcionando**
Postgres 17 con extensiones y roles sin BYPASSRLS, MinIO con bucket, Mailpit, PgBouncer opcional.

**✅ 2026-11-19 · Análisis funcional completo**
257 entradas: 243 requisitos de módulo y 14 reglas transversales. Commit `78a497f`.

**✅ 2026-11-19 · Manual de arquitectura v1.0**
13 secciones y anexo de convenciones. Commit `c0b702c`. Pendiente revisión de Pablo.

**✅ 2026-11-19 · Documento de cumplimiento**
`docs/cumplimiento.md`, con lo que requiere validación legal marcado punto por punto.

**✅ 2026-11-19 · Modelo de amenazas y plan de incidentes**
`docs/seguridad.md`: siete adversarios, controles por capa y siete verificaciones de CI.

**✅ 2026-11-19 · Decisiones arquitectónicas registradas**
ADR-001 multi-tenencia con RLS · ADR-002 dinero inmutable · ADR-003 IA orquesta.

**✅ 2026-11-29 · `sse-4101.err` y `sse-4102.err` committeados por error**
Dos volcados de crash de Node (conexión de PostgreSQL cortada) de una sesión de desarrollo en
Windows, con ruta local de usuario incluida. No documentaban nada y no debían estar en el repo.
Se borraron.

**✅ 2026-11-29 · El devengo ya lo dispara el evento de asistencia (entrada 2026-11-26, "Deuda
técnica de comisiones")**
`apps/worker/src/index.ts` ahora escucha `scheduling.appointment.status_changed` y llama a
`accrueForAppointment` cuando el turno queda `attended`. Sigue existiendo el endpoint manual
`POST /v1/staff/appointments/:id/accrue` (lo usan las pruebas de aceptación); como el devengo es
idempotente por (turno, profesional), no hay riesgo de pagar dos veces si se dispara por las dos
vías. No se pudo correr `apps/api/src/staff.test.ts` ni `test:isolation` para confirmarlo contra una
base viva: esta máquina no tiene Docker instalado, así que no hay Postgres local. Quedan igual sin
cerrar, y documentadas en su entrada original, las otras dos deudas del módulo: la liquidación no
valida solapamiento entre quincenas y el pago de una liquidación no genera asiento contable.

**✅ 2026-11-29 · La liquidación ya valida el solapamiento entre quincenas (entrada 2026-11-26,
"Deuda técnica de comisiones")**
Nueva guarda de dominio `assertPeriodNotSettled` (con 3 pruebas: período idéntico, período distinto
que no bloquea, y solapamiento parcial). `settle()` consulta las liquidaciones vigentes del
profesional antes de insertar y devuelve `409` con un mensaje claro en vez de depender del índice
único de la base (que igual sigue ahí como última barrera). El caso real que lo justifica: con el
devengo automático de más arriba, un turno corregido después de liquidar un período puede volver a
devengar dentro de ese período ya cerrado; antes eso hubiera intentado crear una segunda
liquidación y roto contra la restricción de Postgres con un error poco claro. Agregada la prueba de
aceptación correspondiente en `apps/api/src/staff.test.ts`, pero **no se pudo correr** por la misma
razón de siempre: no hay Postgres en esta máquina.

**✅ 2026-11-29 · El pago de la liquidación ya genera asiento (entrada 2026-11-26, "Deuda técnica
de comisiones") — y no existía ninguna forma de pagarla, ni siquiera sin asiento**
Al ir a corregir "se marca `paid` y nada más" encontramos que no había ningún código que marcara
`paid`: ni ruta, ni caso de uso, ni botón. La deuda documentada era más optimista que el código.
Además `staff.settlement` es inmutable (`forbid_mutation`), así que no se podía resolver con un
`UPDATE status`. Se agregó:

- Migración `0033-staff-settlement-payment.sql`: tabla `staff.settlement_payment` (insert-only,
  también inmutable, una por liquidación).
- `paySettlement` en el módulo `staff`, que ahora depende de `@aurea/module-finance`: valida que no
  esté pagada, que en efectivo haya caja abierta en la sucursal del profesional, asienta el gasto
  (`kind: "commission"`, ya estaba reservado en el `CHECK` de `finance.account` sin usar) contra
  caja o banco, y deja el comprobante.
- Ruta `POST /v1/staff/settlements/:id/pay` y botón "Pagar" en `#/comisiones` con selector de medio.
- `listSettlements` corregido: el estado "pagada" se calcula del pago, no de la columna de la
  liquidación (que nunca cambia).
- Supuestos de esta decisión, anotados en `docs/historias/HU-013-comisiones.md` por no haber podido
  preguntar antes (regla 2 de `AGENTS.md`).

3 pruebas nuevas de dominio (en verde) y una prueba de aceptación nueva en
`apps/api/src/staff.test.ts` que, otra vez, no se pudo correr: no hay Postgres en esta máquina.
Con esto, comisiones (fase 4) queda funcionalmente completo a falta de esa verificación contra
base viva.

**✅ 2026-12-04 · El consumo no se dispara al atender (entrada 2026-11-27, "Deuda técnica de
inventario")**
`apps/worker/src/handlers.ts` ahora escucha el mismo evento que ya disparaba el devengo de
comisión (`scheduling.appointment.status_changed`, `to: "attended"`) y además llama a
`consumeForAppointment`. Se le agregó una guarda de idempotencia por `(tenant, turno)` —no
existía—, porque antes solo la llamaba la ruta manual y ahora la puede llamar también el
trabajador. Probado en `apps/api/src/inventory.test.ts` (pedirlo dos veces no descuenta el doble)
y, para el enganche en sí, con los puertos simulados en `apps/worker/src/handlers.test.ts` (ver
`HU-055`).

**✅ 2026-12-04 · El despacho no corre solo (entrada 2026-11-25, "Deuda técnica de
comunicación")**
`apps/worker` ahora tiene una tarea programada (`comms.dispatch_due`) que recorre cada negocio
activo y llama `dispatchDue`, cada minuto por defecto (`COMMS_DISPATCH_INTERVAL_MS`). Antes
`schedule()` solo soportaba un intervalo general (una hora); se le agregó intervalo por tarea
porque despachar mensajes una vez por hora no cumplía lo que pedía esta misma entrada. Ver
`HU-055`.

**✅ 2026-12-04 · Los recordatorios no se cancelan al cancelar el turno (entrada 2026-11-25,
"Deuda técnica de comunicación") — y además `portal.cancel()` nunca publicaba el evento**
Al investigar encontramos que la cancelación hecha por el personal (`changeAppointmentStatus`) sí
publicaba `scheduling.appointment.status_changed`, pero la cancelación hecha por el paciente desde
el portal (`portal.cancel()`, `HU-021`) nunca lo publicó — así que, sin corregir eso primero, la
cancelación de recordatorios no se iba a disparar nunca para el camino más común. Se agregó: una
columna `appointment_id` en `comms.message` (migración `0057`), una función
`cancelAppointmentReminders` que el trabajador llama al recibir el evento con `to: "cancelled"`, y
el `publishEvent` que le faltaba a `portal.cancel()`. Probado en `apps/api/src/comms.test.ts`
(cancela el mensaje en cola) y en `apps/api/src/portal.test.ts` (la cancelación desde el portal
ahora deja el evento en `events.outbox_event`). Ver `HU-055`, que documenta como supuesto por qué
la reprogramación queda con el mismo problema (no cancela el recordatorio del turno viejo) y no se
tocó: la entrada original solo pedía la cancelación, no la reprogramación. Queda anotado como
deuda nueva más abajo, en "Deuda técnica de comunicación (fase 3)".

## Operación — entorno local

**2026-11-29 · Node del sistema (20.20.2) con vulnerabilidad alta sin parche (CVE-2026-111497)**
Instalado vía NodeSource (`apt`), afecta a toda la máquina, no solo a este repo. El proyecto exige
`>=22` (`package.json`). Se decide no tocarlo ahora (requiere `sudo` o `nvm` y no es bloqueante para
seguir con Postgres/API locales ya levantados). Subir a 22.23.4, 24.22.1 o 26.12.1 antes de instalar
dependencias nuevas o exponer el entorno a algo que no sea local.
→ Lo destraba: decisión manual del dueño de la máquina (el agente no tiene permiso para instalar
software a nivel de sistema ni scripts de terceros sin supervisión directa).

**2026-11-29 · Esta máquina no tiene Docker**
`pnpm infra:up` no puede levantar Postgres, MinIO ni Mailpit. Sin base viva, no corren
`apps/api/src/*.test.ts` (los que usan `inject` contra PostgreSQL real), `test:isolation`,
`check:rls` ni `pnpm e2e`. Sí corren los tests de dominio puro (Vitest sin DB), el lint y el
typecheck por paquete. `check:boundaries` tampoco corre: `dependency-cruiser` exige Node `^22||^24||>=26`
y acá hay 20.20.2 (ver la entrada de arriba).
→ Lo destraba: instalar Docker (o Docker Desktop/Engine) en esta máquina, decisión del dueño.

**✅ 2026-11-29 · Docker instalado (dueño de la máquina)**
`docker-ce` + `docker-ce-cli` + `containerd.io` + `docker-buildx-plugin` + `docker-compose-plugin`
vía el repo oficial de Docker. Hizo falta primero arreglar `sudo`/`pkexec` (habían perdido el
dueño y el bit `setuid`, arreglado en modo recovery) y después corregir el nombre de distro en el
repo de Docker: la máquina es **Linux Mint 22.3 "zena"**, no Ubuntu puro, y el repo de Docker
necesita el nombre de Ubuntu de base (`noble`, vía `UBUNTU_CODENAME`), no el de Mint (`zena`, vía
`VERSION_CODENAME`). Sigue pendiente Node (20.20.2, ver la entrada de arriba): no se tocó todavía.

**🔴 2026-11-29 · Auditoría PO+QA: no había autenticación real en 17 de 20 módulos de negocio**
`x-tenant-id`/`x-user-id` se leían como hecho dado, sin sesión, en todos los módulos salvo `iam`,
`platform` y el portal del paciente. Cualquier cliente HTTP operaba como cualquier usuario de
cualquier negocio. `tools/check-authz.mjs` (el control que `docs/seguridad.md` describe como
garantía de esto) es un _stub_ que siempre pasa — no detectaba nada. Era más grave que cualquier
deuda de producto documentada hasta acá.

**✅ 2026-11-29 · Guardián de sesión global (cierra la anterior, y las entradas de
"Deuda técnica de organización" y "Deuda técnica de clientes" sobre cabeceras sin sesión)**
`ADR-011-guardian-de-sesion.md`. Un `preHandler` en `apps/api/src/server.ts` exige sesión real
(`sessionUser`, ya existía en `iam`, ya probada) para todo lo que no sea login, bootstrap del
primer usuario, plataforma (token de operador propio) o el portal del paciente (token propio,
salvo `/v1/portal/tokens`, que es acción del consultorio). Las 21 pruebas de aceptación que
mandaban headers sin sesión ahora hacen un login real primero
(`apps/api/src/test-helpers.ts::crearSesionDePrueba`).

**Verificado contra base real el mismo día**, apenas se instaló Docker: `pnpm db:migrate` (33
migraciones, incluida la propia), `vitest run` completo (461 de 464 en verde — las 3 que faltan
son de `check:boundaries`, por la versión de Node, no del producto), `check-rls` (80 tablas),
`test:isolation` (16 verificaciones) y una prueba manual con `curl` contra el servidor real:
sin token → 401; con token inventado → 401; con sesión real en su propio negocio → 200; la misma
sesión real mintiendo que es otro negocio → 401 (no puede reusar su token para suplantar otro
tenant). Aparecieron y se corrigieron 3 pruebas que asumían el viejo esquema sin sesión
(`billing.test.ts`, `staff.test.ts`, `documents.test.ts`): usaban un tenant inventado sin sesión
para probar aislamiento, o (en `staff.test.ts`) esperaban el código de error viejo (412) de antes
de la guarda de solapamiento del commit anterior.
→ Lo que sigue, y es más difícil: no hay permiso fino por acción todavía (`requirePermission` por
endpoint), salvo en `iam`. Cualquier usuario autenticado de un negocio puede llamar cualquier ruta
de ese negocio. Falta diseñar el permiso de cada acción sensible (anulaciones, bajas, pagos) y
hacer que `check-authz` deje de ser un _stub_.

**✅ 2026-11-29 · Revisados los 6 reportes esenciales que pide `docs/source/02-alcance-v1.md`
(auditoría del mismo día): 2 de 6 faltaban de verdad, no 4**
Al revisar con más cuidado, **Saldos** no faltaba: ya existe como la antigüedad de deuda de
`#/cobros` (`/v1/collections/aging`), solo vive en otra pantalla que no es "Reportes". El hallazgo
original fue impreciso por no revisar el módulo `finance` antes de concluir.

Se construyó **Control de caja** (`GET /v1/reports/cash-control`, sección nueva en `#/reportes`):
los cierres del período con su diferencia y el acumulado, filtrando por `closed_at`. Ver
`docs/historias/HU-015-reportes.md`. 2 pruebas de aceptación nuevas, verificadas contra Postgres
real (461 → 463 de 466 en verde; las 3 que faltan siguen siendo `check:boundaries` por Node).

Quedan sin construir, de los 6: **Primeras consultas** y **Rentabilidad por sesión y forma de
pago** — este último exige diseñar cómo se cruza costo (insumos consumidos + comisión del
profesional) contra el ingreso de la sesión, no es una consulta más sobre datos que ya estén
juntos en una tabla.

**✅ 2026-11-29 · Primeras consultas construido (misma entrada de arriba)**
`GET /v1/reports/first-visits`: primera atención real (`status = 'attended'`) por paciente, que
caiga en el período. 2 pruebas nuevas, verificadas contra Postgres real (463 → 465 de 468 en
verde). De los 6 reportes esenciales, queda sin construir solo **Rentabilidad por sesión y forma
de pago**.

**✅ 2026-11-29 · Rentabilidad por sesión construido — cierra los 6 reportes esenciales**
`GET /v1/reports/profitability`. Costo confirmado con el dueño del producto: solo insumos
consumidos (`inventory.movement` referenciado al turno), **no** la comisión del profesional — fue
una decisión explícita, no un recorte de alcance mío. "Por forma de pago" se resolvió mostrando
este reporte al lado de `paymentsByMethod` (que ya existía), no cruzado: un cobro se imputa FIFO
contra ventas, no contra un turno puntual, y forzar ese cruce hubiera significado inventar una
regla de prorrateo sin base. 2 pruebas nuevas, verificadas contra Postgres real (465 → 467 de 470
en verde).

Con esto, **los 6 reportes esenciales de `docs/source/02-alcance-v1.md` ya existen**: Control de
caja, Saldos (ya existía, en `#/cobros`), Agenda detallada (resumen por estado, no un listado),
Primeras consultas, Ventas por procedimiento (ya existía) y Rentabilidad por sesión.

**✅ 2026-11-29 · Portal: reprogramar un turno (`POR-03`, faltaba la mitad de "ver, reprogramar y
cancelar")**
`POST /v1/portal/appointments/:id/reschedule`: mismo turno, horario nuevo (no cancela uno y crea
otro). Misma ventana de 24 h que cancelar, mismo mínimo de 2 h que reservar, mismo chequeo de
superposición del profesional. Solo se puede reprogramar un turno `scheduled`/`confirmed`.
Migración `0034`: `portal.activity` no admitía la acción `reschedule` en su `CHECK`. Botón
"Reprogramar" en el portal. 5 pruebas nuevas, verificadas contra Postgres real (467 → 470 de 473
en verde).

`POR-04` (pago online) queda correctamente pospuesto: depende del módulo `payments`
(`packages/modules/payments`), hoy un esqueleto vacío, y en el análisis funcional es `Should`, no
`Must`.

**✅ 2026-11-29 · Permiso fino por acción (cierra "lo que sigue, y es más difícil" de ADR-011)**
`ADR-012-permiso-fino-por-accion.md`. 40 permisos nuevos en el catálogo de `iam`, conectados con
`requirePermission(...)` a los 69 endpoints mutantes de 16 módulos (los 66 del barrido original
más 2 de `portal/tokens` y 1 de `copilot/ask`, que no estaban en la lista inicial y los encontró
`check-authz`). `tools/check-authz.mjs` dejó de ser el _stub_ del paso 0.1: ahora falla de verdad
si una ruta mutante no declara su permiso, o declara uno que no existe en el catálogo.

`apps/api/src/authz.test.ts` (nuevo): un usuario sin rol asignado prueba las 69 rutas y espera 403
en todas, contra Postgres real. Las 470 pruebas previas no se tocaron y siguen en verde (todas
corren con sesión de administrador, que por diseño de `bootstrapAdmin` ya tenía el catálogo
completo). Total: 539 de 542 en verde (las 3 de siempre son de `check:boundaries`, por Node).

→ Lo que sigue, y es lo próximo más difícil: permiso fino en los endpoints de **lectura** (hoy
cualquier sesión válida lee cualquier cosa de su negocio), y roles predefinidos más acotados que
"admin con todo" (recepción, profesional) para que un negocio no tenga que armarlos a mano desde
cero.

**✅ 2026-11-30 · Agenda detallada construida — último de los "huecos chicos" mencionados**
`GET /v1/reports/agenda-detail`: un turno por fila, de cualquier estado (a diferencia de
rentabilidad, que solo mira `attended`), filtrable por sucursal. Sección nueva en `#/reportes`. 2
pruebas de aceptación, verificadas contra Postgres real (539 → 540 de 543 en verde).

**✅ 2026-11-30 · Roles predefinidos (`recepción`, `profesional`) — cierra ese pendiente de
ADR-012**
`DEFAULT_ROLES` en `packages/modules/iam/src/domain/iam.ts`, sembrados por `seedDefaultRoles` en
la misma transacción que `bootstrapAdmin` al dar de alta el primer usuario del negocio. A
diferencia de `admin` (todo el catálogo en alcance `tenant`), estos dos usan el alcance que cada
permiso ya declaraba (`cartera`/`branch`): recepción cubre pacientes, agenda, ventas, cobros, caja,
mensajería y el enlace del portal; profesional cubre agenda, ficha clínica y consumo de insumos.
Ninguno de los dos toca comisiones, planes, retención, integraciones, auditoría ni configuración
del negocio. Detalle completo en `ADR-012-permiso-fino-por-accion.md` (sección "Actualización
2026-11-30"). 2 pruebas nuevas en `iam.test.ts`, verificadas contra Postgres real (540 → 542 de
545 en verde).
→ Sigue sin existir una pantalla en `#/ajustes` para editar qué permisos tiene cada rol
predefinido; se edita por API (`POST /v1/iam/roles`).

**✅ 2026-11-30 · Permiso fino en lectura, acotado a lo sensible (cierra el último pendiente de
ADR-012)**
10 permisos nuevos, conectados a las 26 lecturas que exponen datos de salud, archivos, dinero,
auditoría, retención o facturación (`crm.patient.read`, `records.record.read`,
`documents.document.read`, `finance.account.read`, `finance.cash.read`,
`finance.invariants.read`, `audit.read`, `retention.read`, `retention.export`,
`billing.subscription.read`). El resto de las lecturas del negocio queda abierto a propósito: no
todo necesita su propio permiso, y los roles predefinidos quedarían inservibles si no pudieran leer
lo que ya pueden escribir. `tools/check-authz.mjs` ahora también verifica esta lista explícita de
lecturas sensibles, además de las mutaciones.

Apareció y se corrigió un bug real del commit anterior: `finance.cash.close` (alcance `branch`)
nunca podía resolver la sucursal del recurso porque la ruta identifica la caja por su `id` de
sesión, no por sucursal — un rol de alcance `branch` nunca iba a poder cerrar una caja por esa vía.
Se arregló resolviendo la sucursal desde `finance.cash_session` antes de llamar a
`requirePermission`, y se probó de punta a punta (no solo contra `/v1/iam/can`, que no lo hubiera
detectado): un usuario con rol `recepción` asignado a una sucursal abre, ve y cierra su propia
caja, y se lo rechaza en otra.

95 pruebas de denegación (69 de escritura + 26 de lectura) más 3 en `iam.test.ts`, todas
verificadas contra Postgres real (542 → 569 de 572 en verde). Detalle completo en
`ADR-012-permiso-fino-por-accion.md`.

**Con esto se cerraron los cuatro pendientes de la auditoría PO+QA del 2026-11-29**: autenticación
real, permiso fino de escritura, permiso fino de lectura (acotado) y roles predefinidos. Queda
`check:boundaries` sin poder correr por la versión de Node (ver arriba), y CI/GitOps
explícitamente pospuesto hasta tener cuenta de Vercel/Render.

**✅ 2026-11-30 · HU-026 — comisión al derivador, honorario por categoría y reversa (cierra CMS-02,
CMS-04, CMS-06, CMS-07)**
Se había etiquetado por error una fila "CMS — contenido" como no construida en
`docs/cobertura-requisitos.md`; en el análisis funcional real `CMS` es **comisiones y honorarios**,
no un gestor de contenido (que no es parte del alcance de AUREA). Sobre lo ya construido en
`HU-013`, había dos huecos **Must** genuinos: la comisión al derivador (CMS-02) nunca existió, y la
reversa (CMS-04) tenía su `CHECK` de estado admitiendo `'reversed'` desde `0019-staff.sql` sin que
ningún código la usara jamás. Se cerraron junto con dos `Should`: honorario fijo por categoría
profesional (CMS-06) y el reporte de comisiones (CMS-07).

Todo quedó dentro del esquema `staff` (`staff.appointment_referral`, `staff.professional_category`,
`staff.fee_rate`), sin tocar el esquema de `scheduling`: el derivador y la categoría son datos de
cómo se paga, no de la agenda. 5 permisos nuevos (`staff.referral.write`, `staff.category.write`,
`staff.fee_rate.write`, `staff.commission.reverse`, `staff.commission.read` como lectura sensible).
4 pruebas de dominio más 6 de aceptación contra Postgres real, y `check-authz`/`check-rls`
actualizados (69→73 escrituras, 26→27 lecturas sensibles, 80→83 tablas aisladas).
584 de 587 en verde (las 3 de siempre son `check:boundaries`, por Node).

→ La reversa es una acción explícita (`POST /v1/staff/commissions/:id/reverse`), no automática al
anular una venta o cancelar un turno: no existe hoy un evento que conecte `sales.sale.cancelled`
con el turno que la originó. Conectarlo es trabajo nuevo, no de esta historia.
→ Sin pantalla en `#/comisiones` para asignar derivador, fijar categoría/tarifa o ver el reporte:
por ahora es API only (ver "Fuera de alcance" de `HU-026-comisiones-derivador-honorarios-y-reversa.md`).

**✅ 2026-11-30 · Pantalla de `#/comisiones` para HU-026, y un bug real encontrado en el camino**
Se agregaron las cuatro secciones que faltaban: derivador de un turno, categoría y honorario,
comisiones pendientes con botón de reversa (con motivo), y reporte del mes. Probado en el
navegador contra el tenant demo real, sin errores en consola.

**Bug real encontrado y corregido**: el usuario administrador del tenant demo (dado de alta hace
tiempo, antes de `HU-026`) recibió `403` al usar `staff.category.write` — un permiso que no existía
cuando se lo bootstrapeó. Causa: `bootstrapAdmin` copia el catálogo de permisos a
`iam.role_permission` **una sola vez**, al alta del primer usuario. Cualquier negocio dado de alta
antes de agregar un permiso nuevo al catálogo queda **para siempre** sin poder usarlo, porque nada
lo vuelve a conceder — no es un problema solo de este tenant de prueba, es un defecto de diseño que
iba a repetirse cada vez que se agregue una función nueva a cualquier negocio real ya existente.

Corregido en la raíz: `getGrants` (`packages/modules/iam/src/application/iam.ts`) ahora detecta si
el usuario tiene el rol `admin` y, en ese caso, devuelve **todo el catálogo vigente** calculado en
el momento, sin pasar por `iam.role_permission`. El rol admin deja de depender de una foto
congelada. Prueba de regresión en `apps/api/src/iam.test.ts`: borra a mano la fila de un permiso
del admin (simulando que se agregó después de su alta) y confirma que igual puede usarlo.
585 de 588 en verde (sin cambios en el recuento de los 3 de siempre).

**✅ 2026-11-30 · PLN — el cupo del plan bloquea de verdad, no solo avisa**
`billing.assertCanAdd` ya existía ("Control de límite para usar desde otros módulos", con su propio
comentario explícito) pero **nadie lo llamaba**: mismo patrón que el `status='reversed'` de
`CMS-04` y la foto congelada del admin — la pieza se construye y nunca se conecta. Se conectó en
los cuatro puntos de alta reales: `crm.createPatient` (métrica `patients`), `org.createBranch`
(`branches`), `comms.enqueueMessage` (`messages_month`) y `documents.uploadDocument`
(`storage_mb`, calculado del tamaño real del archivo). Un negocio sin suscripción activa sigue sin
tope, a propósito (`assertCanAdd` no hace nada si no hay plan).

Las cuatro llamadas agregan `@aurea/module-billing` como dependencia nueva de `crm`, `org`, `comms`
y `documents` — seguro porque `billing` no depende de ninguno de los cuatro (solo de `iam`), así
que no se cierra ningún ciclo.

**Queda pendiente, documentado para no repetir el mismo olvido**: la métrica `seats` (usuarios) no
se conectó. Haría falta que `iam` llamara a `billing` para frenar una invitación de usuario, pero
`billing` ya depende de `iam` (para `requirePermission`) — conectarlo así cerraría un ciclo.
Conectarlo bien requiere un hook a nivel de `apps/api` (como el guardián de sesión de ADR-011), no
un import directo entre módulos. Tampoco se conectó la métrica `documents` (cantidad de archivos,
distinta de `storage_mb`): `usage()` nunca la calculó, por lo que su límite nunca tuvo un número
real con el que compararse.

5 pruebas nuevas en `apps/api/src/billing.test.ts` contra Postgres real: tope de pacientes
(permite hasta el límite, bloquea el siguiente con `412` y el motivo), sucursales, mensajes,
archivos, y un negocio sin plan sin tope. 590 de 593 en verde.

**Bug de test encontrado y corregido en el camino, sin relación con lo anterior**:
`apps/api/src/reports.test.ts` ("primeras consultas") fallaba de forma determinística al correrlo
después de las 15:00 UTC, porque agendaba un turno de prueba a una hora fija (`15:00:00.000Z`) y
`scheduling` rechaza agendar más de una hora en el pasado. No era un bug del producto — era la
prueba la que asumía que siempre se la iba a correr antes de esa hora. Se cambió a `new
Date().toISOString()` (ahora mismo), que nunca está en el pasado.

**✅ 2026-12-04 · HU-058 (COM-09, Must) — alerta al acercarse al cupo de mensajes**
`COM-09` pide dos cosas: "cupo de envíos por plan y período" y "alerta al acercarse al límite".
La primera mitad era justo esto que está arriba (`assertCanAdd` conectado a `messages_month`
desde el 2026-11-30) — no hacía falta nada nuevo, solo encontrarla al revisar qué quedaba del
análisis funcional. La segunda mitad faltaba de verdad: `checkLimit` solo distinguía "permitido" /
"bloqueado", nada entre medio. Se agregó `nearLimit` (umbral fijo del 80 %, constante
`UMBRAL_ALERTA_CUPO` en `billing/src/domain/subscription.ts`) a `LimitCheck`, que `GET
/v1/billing/usage` ya devolvía por métrica — sin ruta nueva. La pantalla "Plan y consumo"
(`apps/web/src/paginas/Suscripcion.tsx`) ahora pinta la barra en el color `--aviso` y agrega el
texto "cerca del límite" cuando corresponde, además del rojo que ya tenía para el bloqueo.

**Por qué es genérico y no solo de mensajes**: `checkLimit` es una sola función que usan las seis
métricas del plan — separar un camino aparte solo para `messages_month` hubiera sido una rama de
código artificial. El efecto es que la misma alerta temprana ya funciona para `patients`,
`branches`, `storage_mb` y el resto, gratis, por cómo ya estaba construido el mecanismo.

**Hallazgo documentado, no corregido en esta historia** (ver supuestos de `HU-058`): la ruta de
uso llama `checkLimit(fila, 0)` (muestra el estado actual, sin simular un alta más), así que
`allowed` en la pantalla solo pasa a `false` cuando `used` **supera** el tope, no al llegar justo
a él. Para `messages_month` nunca se nota en la práctica (`assertCanAdd` ya bloquea el envío antes
de que `used` llegue a superarlo), pero significa que la barra roja de "Plan y consumo" no se
activa nunca para una métrica bien protegida — queda siempre en el color de "cerca del límite" al
tope exacto. Es un detalle visual preexistente a esta historia (mismo `checkLimit(fila, 0)` de
antes), no algo que `HU-058` haya roto ni que le toque arreglar.

8 pruebas nuevas: 5 de dominio (`subscription.test.ts`, los límites del umbral) y 3 de aceptación
contra Postgres real (`billing.test.ts`, un plan con cupo de 5 mensajes al 80 % de uso avisa, y
una métrica lejos de su cupo no avisa). `pnpm verify` completo en verde salvo lo ya conocido
(`check:boundaries` por versión de Node): 778 de 781.

**✅ 2026-11-30 · HU-027 — horarios de atención, bloqueos, feriados y sobrecupo (AGE-06, AGE-18,
AGE-19)**
Sin horario configurado la sucursal estaba abierta siempre: ni un horario de atención por
sucursal, ni bloqueos (por profesional, recurso o sucursal), ni feriados, existían como concepto.
`scheduling.business_hours` (por sucursal y día de semana), `scheduling.holiday` y
`scheduling.block` (flexible: con `professional_id` bloquea solo a esa persona, con `resource_id`
solo ese recurso, sin ninguno de los dos bloquea toda la sucursal). `createAppointment` y
`availability` ahora rechazan un turno fuera de horario, sobre un feriado o sobre un bloqueo —
salvo que quien agenda tenga el permiso nuevo `scheduling.overbook` (`sensitive: true`) y declare
un motivo, igual que ya exige `billing.assertCanAdd` para otros límites.

Dos permisos más: `scheduling.hours.write` (configurar el horario) y `scheduling.block.write`
(crear bloqueos y feriados) — antes cualquier usuario con `scheduling.professional.write` podía
tocar esto sin que existiera un permiso propio.

**✅ 2026-11-30 · REP-01/REP-03 y DOC-07 — permiso en reportes, exportación a CSV y registro de
acceso**
Los nueve reportes (`dashboard`, `revenue`, `appointments`, `top-services`, `retention`,
`payments`, `cash-control`, `first-visits`, `profitability`, `agenda-detail`) no pedían ningún
permiso: cualquier usuario autenticado, sin importar su rol, podía leer ingresos y agenda completa
del negocio. Se agregó `reports.read` a los nueve, más al reporte de comisiones de `staff`
(`staff.commission.read`, que tampoco lo pedía).

`REP-03` (exportar a CSV): `toCsv()` en `packages/modules/reports/src/domain/export.ts`, sin
dependencias externas — la cabecera sale de las claves de la primera fila. `?format=csv` en
cualquiera de los reportes devuelve el archivo con `content-disposition: attachment` en vez del
JSON de siempre, y deja un registro en `audit.log` (`reports.export`, primer uso real de
`recordAccess` en todo el código: existía desde `HU-017` pero nada lo llamaba todavía).

`check-authz` gana "staff"/"reports" en `GETS_SENSIBLES`. `reports` pasa a depender de `iam`
(para `requirePermission`) y de `audit` (para `recordAccess`).

**✅ 2026-11-30 · Bug de interfaz encontrado por `pnpm e2e`: hora sin cero a la izquierda rompía
el alta de turno con un error críptico**
`new Date(\`${dia}T${hora}:00\`)`revienta en silencio cuando`hora`llega mal formada (el campo
nativo de hora puede devolver algo sin cero a la izquierda ante ciertas interacciones), y`.toISOString()`sobre un`Date`inválido tira un`RangeError: Invalid time value`que no dice
nada útil a quien está agendando.`instanteDesde(dia, horaDelDia)`en`apps/web/src/api.ts`valida antes de convertir y tira un mensaje entendible ("Elegí una fecha y una hora válidas.").
Usado en`NuevoTurno.tsx`(alta de turno) y`Portal.tsx` (reserva y reprogramación del paciente),
los tres lugares que armaban el instante a mano.

**✅ 2026-11-30 · PLN — cerrado el cupo de usuarios (`seats`), el único que había quedado afuera**
Quedaba documentado como pendiente: `iam` no puede importar `billing` sin cerrar un ciclo
(`billing` ya depende de `iam` para `requirePermission`). Se resolvió donde ya conviven las dos
dependencias sin ese problema: un `preHandler` más en `apps/api/src/server.ts`, igual que el
guardián de sesión. No se aplica al primer usuario del negocio (`isFirst`, vía `countUsers`): ese
alta es el arranque, no una invitación de más que pueda exceder el cupo.

**Tres pruebas de `apps/api/src/reports.test.ts` encontradas rotas por el mismo motivo que la de
`scheduling`**: fechas fijas de un día concreto, que quedan en el pasado apenas pasa esa fecha.
Corregidas con el mismo criterio: relativas a "ahora", no a un día fijo.

**El mismo bug, una cuarta vez, bloqueando `pnpm e2e` directamente**: `scripts/datos-demo.mjs`
armaba los cuatro turnos de la demo con una hora fija del día (`10:00`, `12:00`, ...). Corrido de
noche, esas horas ya pasaron y el alta se rechaza en silencio (`turno.ok` queda `false`, nadie se
entera). Igual que las pruebas: ahora es relativo a "ahora" (`Date.now() + offset`). También se
ajustó `tools/e2e/circuito.mjs` para que la hora armada siempre tenga el cero a la izquierda
(`09:00`, no `9:00`) — el mismo problema que el bug de interfaz de más arriba, pero en la prueba.

**✅ 2026-11-30 · HU-030 — servicios habilitados por profesional (RRH-02)**
Mismo criterio que `business_hours`: sin ninguna fila declarada en
`scheduling.professional_service`, el profesional puede hacer cualquier servicio — declarar el
primero activa la restricción para esa persona. `POST`/`DELETE
/v1/scheduling/professionals/:id/services` y `GET` para listar. El permiso nuevo
`scheduling.service_override` habilita agendar un servicio no declarado, igual que
`scheduling.overbook` para horario/bloqueos: se verifica como un hecho dentro de
`createAppointment`, no como un gate de toda la ruta.

→ Nota de proceso: las pruebas de aceptación de `HU-027` (`apps/api/src/scheduling.test.ts`) se
habían quedado afuera de ese commit por un olvido al reconstruir el historial de esta sesión;
quedaron en este mismo commit junto con las de `HU-030`, en el mismo archivo.

**✅ 2026-11-30 · HU-031 — baja y desvinculación (RRH-08), con un bug de seguridad real
encontrado al escribir la prueba**
`POST /v1/iam/users/:id/offboard`, con `reason` obligatorio. No se puede dar de baja al último
administrador (reusa `assertNotLastAdmin`, ya existía para otro caso).

**Bug real**: `sessionUser` (la función que valida el token de cada request) nunca miraba el
`status` del usuario — solo si la sesión no estaba revocada y no había expirado. Dar de baja a
alguien no cortaba la sesión que ya tenía abierta: seguía pudiendo operar hasta 12 horas más, la
duración de la sesión. Corregido agregando `AND u.status = 'active'` al `JOIN` con
`iam.app_user`. Probado explícitamente: la prueba abre sesión, da de baja, y confirma que esa
misma sesión ya no sirve (401) y que un login nuevo se rechaza (403).

**Cambio de esquema con efecto en cascada**: un profesional no siempre tiene una cuenta de
ingreso propia (`iam.offboardUser` no alcanza para todos los casos reales), así que la baja
también tiene su propio camino del lado de `scheduling`: `PATCH /v1/scheduling/professionals/:id`
con `active: false` ahora libera (`professional_id = NULL`) los turnos futuros y abiertos de esa
persona en vez de dejarlos apuntando a alguien que ya no está. Esto exigió que
`scheduling.appointment.professional_id` dejara de ser `NOT NULL` — un cambio de esquema que
nunca había hecho falta porque antes no existía ningún camino para que un turno quedara sin
profesional. Nuevo endpoint `GET /v1/scheduling/appointments/unassigned?branchId=` para que
mostrador pueda reasignarlos a mano. `reports.agendaDetail` también pasó su `JOIN` con
`scheduling.professional` a `LEFT JOIN`: con la columna ahora nullable, un turno sin profesional
desaparecía del reporte en vez de aparecer con el campo vacío.

**Supuesto explícito, no resuelto**: "reasigna cartera" (la otra mitad de RRH-08: mover los
pacientes habituales de ese profesional a otro) queda afuera — ninguna parte del análisis
funcional define a qué profesional reasignar ni con qué criterio, y no es dato que se pueda
adivinar.

**✅ 2026-11-30 · HU-025 — legajo del profesional: documento, matrícula y fecha de alta (RRH-01)**
Completa lo que la propia `HU-025` había puesto "fuera de alcance". Se agregaron `document`,
`license_number` y `hire_date` a `scheduling.professional` (la categoría ya estaba en `staff`
desde `HU-026`). `PATCH /v1/scheduling/professionals/:id` ahora edita legajo completo, no solo
`active` — el contrato original de la historia ya prometía editar `fullName` por esta vía y nunca
se había implementado.

**Deuda de pruebas encontrada y pagada en el camino**: no existía `apps/api/src/professionals.test.ts`
ni ningún otro archivo que probara el alta o la edición de profesionales, a pesar de que `HU-025`
estaba marcada "lista" desde antes de este proceso. Se escribió ahora, al tocar el código (regla 3
de `AGENTS.md`: pruebas primero).

**✅ 2026-11-30 · HU-032 — horario propio del profesional, con excepciones por fecha (RRH-03)**
`HU-027` había resuelto el horario por sucursal; no había forma de que un profesional tuviera el
suyo. Orden de resolución, de más específico a más general: excepción de fecha puntual → plantilla
propia del profesional → plantilla de la sucursal → sin restricción (mismo criterio que ya usa
`AGE-18` para bloqueos). `scheduling.business_hours` ganó una columna `professional_id` opcional
(con sus propios índices únicos parciales, uno para las filas de sucursal y otro para las propias
de cada profesional) y se agregó `scheduling.schedule_exception` para el caso puntual.

3 endpoints nuevos (`POST`/`GET /v1/scheduling/schedule-exceptions`, y `GET
/v1/scheduling/business-hours?professionalId=` para ver la plantilla propia).

**Con esto, los cinco requisitos _Must_ de `RRH` (personal) están completos.** Quedan sus tres
_Should_/_Could_ (fichaje, objetivos, evaluación de desempeño) sin tocar — no se marcó el módulo
como terminado en `cobertura-requisitos.md` por esto, para no sobre-reportar.

→ Sin pantalla propia para cargar horario propio o excepciones: por ahora es API only.

**✅ 2026-11-30 · AGE-17 — la reserva online no respetaba las reglas del negocio, y un bug de
`rescheduleAppointment` encontrado en el camino**
Hallazgo serio: `portal.book()` insertaba el turno directo contra la base, **sin pasar por
`scheduling.createAppointment`**. Un paciente podía reservar fuera de horario, sobre un bloqueo o
un feriado, o para un servicio que el profesional no tiene habilitado — ninguna de las reglas de
`HU-027`/`HU-030`/`HU-032` lo frenaba, aunque el lado del negocio sí las exige. `portal.book()`
ahora delega en `createAppointment` (sin `allowOverbook` ni `allowServiceOverride`: un paciente
nunca tiene esos permisos). `portal.reschedule()` tenía el mismo problema; se agregó
`scheduling.assertAppointmentBookable` (exportado desde la puerta pública del módulo) para que
reusara la misma validación sin heredar el cambio de `id` que tiene `rescheduleAppointment`.

**Bug más viejo, sin relación con el portal, encontrado al escribir la prueba de lo anterior**:
`scheduling.rescheduleAppointment` nunca atrapaba la superposición de horario al insertar el
turno nuevo — a diferencia de `createAppointment`, que sí lo hace desde el principio. Reprogramar
el lado del negocio a un horario ya ocupado por el mismo profesional tiraba un error crudo de
Postgres (500), no un `409` entendible. Corregido con el mismo `try/catch` que ya usa
`createAppointment`.

3 pruebas de aceptación nuevas contra Postgres real (2 en `apps/api/src/portal.test.ts`, 1 en
`apps/api/src/scheduling.test.ts` — la de "con permiso y motivo, el sobrecupo se acepta" ya
cubría el camino feliz de `rescheduleAppointment`; la nueva prueba este `try/catch`).

**✅ 2026-11-30 · AGE-16 — reporte de inasistencias, filtrable por cliente, profesional y sucursal**
El registro ya existía (`status = 'no_show'`); faltaba la consulta con los tres filtros que pide
el requisito. `GET /v1/reports/no-shows`, con exportación a CSV igual que el resto de los
reportes. 1 prueba de aceptación nueva.

**✅ 2026-11-30 · HU-034 — el botón de descargar un archivo estaba roto, y un bug de la agenda
encontrado al verificarlo con el navegador real**
Hallazgo serio: `GET /v1/documents/:id` siempre devolvía un `url` firmada (`signedUrl()`,
`DOC-06`) apuntando a `/v1/documents/content/<clave>?exp=...&sig=...`, pero **esa ruta nunca
existió** — nada en el servidor la servía. El botón "Descargar" de `Archivos.tsx` llevaba meses
abriendo una pestaña que tiraba 404. Se agregó la ruta (sin sesión: la firma vencida es la única
credencial, por diseño de `DOC-06`), se formalizó `verify()` en `StoragePort`, se borró
`readDocumentContent` (el acceso directo autenticado que contradecía el propio `DOC-06` y que
nadie más llamaba) y se movió el registro de auditoría (`DOC-07`) al momento de emitir el enlace.
Al ponerlo a andar, `maxParamLength` por defecto de Fastify (100) rechazaba la clave firmada
codificada en la URL por ser muy larga: se subió a 300 en `apps/api/src/server.ts`.

**Bug más viejo, sin relación con archivos, encontrado al correr `pnpm e2e` para verificar lo
anterior**: `scheduling.agendaForDay` comparaba `starts_at` (una marca de tiempo) contra
`$2::date`, y Postgres resuelve ese casteo con el huso horario de la _sesión_ (UTC), no con el de
la sucursal. Desde las 21:00 hora de Buenos Aires en adelante, un turno de "hoy" ya cae en el
"mañana" en UTC, y la agenda de "hoy" se veía vacía — justo lo que pasó al correr el circuito de
noche. Corregido comparando con la zona horaria de la sucursal (`app.branch.time_zone`, con
`America/Argentina/Buenos_Aires` como resguardo si la sucursal no la tiene cargada). De paso, su
`JOIN` con `scheduling.professional` pasó a `LEFT JOIN` por el mismo motivo que ya se corrigió en
`reports.agendaDetail`, `portal.appointments` e `integrations.syncAppointment`: desde `HU-031`,
`professional_id` puede ser `NULL`.

4 pruebas de aceptación nuevas contra Postgres real (2 en `documents.test.ts`, 1 de regresión en
`scheduling.test.ts`, más la cobertura existente de `authz.test.ts` ajustada a la ruta nueva).

→ Deuda de documentación `DOC` pendiente: todavía falta versionado de archivo (ver
`cobertura-requisitos.md`).

**✅ 2026-12-01 · AGE-04/HU-002 — reserva atómica de varios recursos**
Un turno podía ocupar un solo `resource_id`. Se agregó `scheduling.appointment_resource` (una fila
por recurso ocupado, con su propia restricción de exclusión `EXCLUDE USING gist`) y
`createAppointment`/`rescheduleAppointment` ahora reciben `resourceIds?: string[]` (además del
`resourceId` singular existente, que sigue andando igual). La atomicidad es la de la transacción:
si cualquier recurso choca, se deshace el turno entero, nunca queda reservado "a medias". Antes de
escribir nada, una consulta nombra el recurso ocupado en el mensaje de error (en vez del 409
genérico que da la restricción de la base sola). Un trigger mantiene sincronizados horario y
estado de `appointment_resource` con el turno (cancelar, por ejemplo, libera todos sus recursos
sin que cada caso de uso tenga que acordarse de hacerlo).

**Supuesto tomado sin esperar confirmación (regla 2 de AGENTS.md):** el criterio CA-02 de HU-002
pide, además de nombrar el recurso en conflicto, "sugerir dos horarios alternativos". Eso es un
algoritmo distinto (buscar el próximo hueco libre simultáneo en N recursos a la vez) y no se
implementó — bloquear toda la historia por esa única cláusula, cuando el resto es verificable y
útil ahora, no compensaba la demora de preguntar y esperar. Queda como mejora aparte.

**Lo que no se tocó:** la interfaz web no tiene (y nunca tuvo) selector de recursos al crear un
turno — ni siquiera uno solo. La API ya soporta varios; falta la pantalla.

5 pruebas de aceptación nuevas en `apps/api/src/scheduling.test.ts` (describe "reserva con varios
recursos"), incluida una que escribe directo en `appointment_resource` sin pasar por
`createAppointment`, para probar que la garantía es de la base y no solo de la aplicación.

**Hallazgo al verificar, sin relación con esta historia:** `apps/api/src/reports.test.ts` tiene
cuatro pruebas que agendan un turno a una hora fija del día de hoy (`${hoy}T16:00`, `T17:00`,
`T19:00`, `T21:00`, todas en UTC) para después cobrarlo/atenderlo. Si la corrida de pruebas pasa
de esa hora en UTC, `assertAppointmentInput` las rechaza por "no se puede agendar en el pasado" (la
tolerancia es de una hora) y las tres primeras fallan — no es un bug de esta historia ni de
ninguna reciente, es que la fecha de prueba nunca contempló correr después de esas horas. No se
corrigió acá por no ser parte de AGE-04; queda anotado para quien lo tome.

**✅ 2026-12-02 · HU-035 (DOC-02/DOC-03) — galería de fotos y organización por tipo**
`documents.document` no tenía ni tipo, ni profesional, ni tratamiento asociado. Se agregan las
tres columnas (`doc_type`, `professional_id`, `treatment_id`), `GET /v1/documents` filtra por
`docType`, y `GET /v1/documents/gallery?patientId=...` devuelve las fotos de un paciente
(`doc_type LIKE 'foto_%'`) ordenadas cronológicamente, con el nombre del profesional y del
tratamiento (`catalog.service`) ya resueltos.

**Supuesto tomado (regla 2 de AGENTS.md)**: `professionalId`/`treatmentId` son metadatos libres,
sin relación impuesta por la base — una foto vieja sigue siendo válida si el profesional se
desvincula o el tratamiento se da de baja después. Y `docType` queda como texto libre, no una
taxonomía cerrada: DOC-02 pide agrupar por tipo, no inventar una lista fija que después haya que
migrar.

5 pruebas de aceptación nuevas en `apps/api/src/documents.test.ts`.

→ Sigue pendiente, sin tocar en esta historia: versionado de archivo (DOC) y comparación
antes/después en una sola vista (DOC-04, Should).

**✅ 2026-12-02 · HU-036 (DOC-05, Could) — versionado de archivos**
Cada versión es su propia fila en `documents.document` (mismo patrón que
`records.record`/`amendRecord`): la original nunca se toca. `root_document_id` es un campo plano
—no una cadena de `supersedes` a recorrer— así que cualquier versión resuelve todas las demás con
una sola consulta. `POST /v1/documents/:id/versions` sube una versión nueva heredando dueño, tipo,
profesional y tratamiento del original; `GET /v1/documents/:id/versions` las lista en orden.

Se refactorizó `uploadDocument` para compartir la validación/subida al almacenamiento
(`prepareUpload`) con `createDocumentVersion` — versionar pasa por los mismos controles que subir
por primera vez (tipo de archivo permitido, cupo de almacenamiento del plan).

6 pruebas de aceptación nuevas. Nota de prioridad: DOC-05 es _Could_ (no _Must_), y solo se
implementó la mitad de versionado — la otra mitad (anotaciones/marcas sobre una foto) es edición
de imagen en la interfaz, no de este backend, y queda fuera de alcance.

**✅ 2026-12-02 · HU-037 (PLT-11, Should) — cierre de cuenta con período de gracia y exportación**
Cerrar un negocio (`POST .../status` con `closed`) era inmediato e irreversible. Ahora pasa
primero por `closing` (nuevo estado, con `closes_at`): `POST .../request-closure` fija el plazo
(30 días por defecto), `POST .../cancel-closure` vuelve a `active` antes de que se cumpla. Lo que
cierra de verdad es `finalizeClosures`, pensado para un trabajo programado — se agregó un
runner de tareas por tiempo en el worker (`apps/worker/src/scheduled.ts`), que no existía: el
worker solo despachaba eventos del outbox. `GET .../export` devuelve todas las tablas de negocio
con filas de ese tenant, descubiertas por catálogo (misma introspección que
`tools/ci/check-rls.mjs`), no una lista a mano.

**Supuesto tomado (regla 2 de AGENTS.md)**: ambas acciones quedaron operador-only, siguiendo la
convención ya existente de todo `/v1/platform/tenants/:id/*` — no hay (ni se agregó) una vía de
autoservicio para que el propio negocio se cierre o se exporte a sí mismo.

**Cambio de comportamiento**: `active`/`read_only`/`suspended` ya no transicionan directo a
`closed` — ahora tienen que pasar por `closing`. No había ningún test ni código que dependiera
del cierre directo.

7 pruebas de aceptación nuevas (6 en `platform.test.ts`, 1 en `tenant.test.ts`).

→ El runner de tareas programadas del worker queda listo para la próxima: la ejecución
programada de políticas de retención (RET) solo necesita agregar su propia tarea ahí, no
construir el mecanismo de nuevo.

**✅ 2026-12-02 · HU-038 (RET, Should) — ejecución programada de retención**
`anonymizePatientData` ya existía, pero dependía de que alguien entrara a apretar el botón. Se
agregó `sweepRetention` (orquesta `expiryReport` + `anonymizePatientData`) y una segunda tarea en
el runner del worker (el mismo de `HU-037`): recorre cada negocio activo (`listActiveTenantIds`,
de `platform`) y aplica sus políticas vencidas, cada hora.

**Bug real encontrado y corregido**: `upsertPolicy` nunca había funcionado — `ON CONFLICT ... DO
UPDATE SET ... version = version + 1` es ambiguo para Postgres (`EXCLUDED` también tiene
`version`), y falla incluso sin conflicto previo porque la cláusula se valida al planear. Ninguna
prueba anterior llegaba a esa línea con una política válida. Corregido con alias de tabla.

**Segundo hallazgo, de diseño**: sin excluir lo ya tratado, cada corrida volvía a encontrar
elegible a quien ya se había anonimizado (`status = 'inactive'` no distingue "ya anonimizado" de
"inactivo por otra razón"). Se agregó la exclusión correcta contra `retention.action_log`.

**Nota de nombres, no se corrigió acá**: el análisis funcional usa `RET` para "Retención y CRM"
(segmentos, campañas predefinidas, fidelización, tablero) — un backlog de 9 requisitos _distinto_
del código de `packages/modules/retention/`, que es retención de datos legal. `cobertura-
requisitos.md` describía el código real bajo la sigla del backlog equivocado; quedó anotado en la
fila, no renombrado (eso es una decisión de quien ordene el análisis funcional, no de esta
historia).

**Deuda ya existente, tampoco de esta historia**: `expiryReport` solo implementa la entidad
`patients`. Una política para `records`/`documents`/`sales`/`messages`/`audit` se puede cargar
pero nunca encuentra candidatos — el tipo las declara, la consulta no las resuelve.

2 pruebas de aceptación nuevas (más la corrección destapó y dejó pasar la prueba de la política,
que antes nunca se había ejercitado con éxito).

→ El runner de tareas programadas del worker (`apps/worker/src/scheduled.ts`) ya tiene dos tareas
(cierre de cuenta, retención) — queda listo para lo que necesite correr por reloj en adelante.

**✅ 2026-12-02 · HU-039 (IAM-04, Could) — passkeys: login sin contraseña**
Se agrega `@simplewebauthn/server` (backend) y `@simplewebauthn/browser` (frontend). Tabla nueva
`iam.passkey_credential` (no reutiliza `mfa_factor`: la forma de una credencial WebAuthn no tiene
nada que ver con un secreto TOTP) y `iam.webauthn_challenge` (desafío de la ceremonia, TTL de 5
minutos, se borra al usarse — nunca se reutiliza). Rutas: registrar/listar/revocar passkeys (con
sesión) y login sin contraseña por correo (`/v1/auth/passkey/options` + `/verify`, sin sesión).

**Dos bugs reales encontrados y corregidos al escribir las pruebas**:

1. Las rutas nuevas de login por passkey quedaban bloqueadas por el guardián global de sesión de
   `server.ts` (exige `Authorization: Bearer` para todo lo que no esté en el allowlist) — se
   agregaron a `RUTAS_SIN_GUARDIAN`, igual que `/v1/auth/login`.
2. (De diseño, no de código ajeno) la variable `CHALLENGE_TTL_MS` se declaró y nunca se usó —
   biome lo marcó; se corrigió para que el vencimiento sea configurable desde un solo lugar en
   vez de un literal SQL.

**Las pruebas no usan navegador, pero sí criptografía real**: `webauthn-test-helpers.ts`
construye la ceremonia completa a mano (clave EC P-256, `authenticatorData`, CBOR con
`isoCBOR`/`isoBase64URL` de la propia librería, firma ECDSA) y esa construcción pasa por la
verificación real de `@simplewebauthn/server` — nada mockeado. Además se probó a mano en un
navegador real (Chromium vía Playwright): el botón nuevo "Entrar con un passkey" de `Login.tsx`
llega hasta el pedido de opciones y muestra el error correcto sin un passkey registrado. No se
pudo completar la ceremonia real en el navegador porque este entorno no permite abrir una sesión
CDP para un autenticador virtual.

**Hallazgo de documentación, no de esta historia**: la fila de IAM en `cobertura-requisitos.md`
decía que lo único que faltaba era `passkeys` — pero `IAM-05` (listado de sesiones por
dispositivo, con IP y último uso, revocación individual) tampoco existe, y la fila no lo decía.
Quedó corregida, pero `IAM-05` sigue sin hacer.

**Fuera de alcance, a propósito**: no hay pantalla para _registrar_ un passkey (se hace por API
directa, igual que TOTP, que tampoco tiene pantalla todavía); se agregó solo el botón de
**entrar**, que es la mitad de la experiencia que de verdad cambia algo para quien lo usa.

6 pruebas de aceptación nuevas.

→ Con esto se cierran las cinco historias sin dependencia externa identificadas el 2026-12-01
(DOC-02/03, DOC-05, PLT-11, RET, IAM-04). Lo que sigue en el backlog necesita, en todos los casos,
una decisión del usuario: qué proveedor de pagos/mensajería/facturación usar, o cómo encarar la
primera funcionalidad en tiempo real del sistema (sala de espera).

**✅ 2026-12-02 · HU-040 (IAM-05, Must) — sesiones y dispositivos**
`iam.session` ya guardaba `ip`, `user_agent` y `last_seen_at` desde que existe, pero no había
ninguna ruta que los mostrara ni forma de revocar una sesión elegida de una lista — solo
`/v1/auth/logout`, que revoca el token propio. Se agregan `GET /v1/iam/sessions` (listado, marca
cuál es la actual), `DELETE /v1/iam/sessions/:id` (revocación individual, scopeada al propio
usuario — la de otro da 404, no 403, para no confirmar que existe) y
`POST /v1/iam/sessions/revoke-all` (revocación masiva que nunca incluye la sesión que hizo el
pedido). La cookie de sesión suma `Secure` en producción (antes nunca la llevaba).

**Supuesto tomado (regla 2 de AGENTS.md)**: no se usó `iam.device` (existe desde el `0004-iam.sql`
original, nunca conectada a nada) — el `user_agent` que la sesión ya guarda cumple con el "con
dispositivo" que pide IAM-05, sin inventar un sistema de nombres de dispositivo que nadie pidió.

**De paso**: `SESSION_TTL_MS` estaba declarada y nunca usada (biome lo marcó al tocar el archivo);
el intervalo de 12 horas vivía duplicado como literal SQL en `sessionUser` y como `43200` en la
cookie. Ahora las dos leen de la misma constante.

4 pruebas de aceptación nuevas. Con esto, `IAM` queda completo (14 de 14).

**✅ 2026-12-02 · HU-041 (AGE-12, Should) — series y recurrencias de turnos**
`POST /v1/scheduling/appointments/series` genera varias ocurrencias con un patrón semanal
(`intervalWeeks`/`occurrences`), cada una pasando por las mismas reglas que un turno suelto
(horario, bloqueos, feriados, sobrecupo). No es todo-o-nada: una fecha en conflicto queda en
`skipped` con el motivo, el resto se crea igual. `GET .../series/:id` lista las ocurrencias;
`POST .../series/:id/cancel` cancela las futuras y no canceladas, sin tocar las pasadas ni las
ya cerradas. Editar o cancelar **una sola** ocurrencia sigue siendo la ruta existente de siempre
(`/:id/status`, `/:id/reschedule`) — la serie es solo el vínculo (`series_id`) entre varias filas
de `scheduling.appointment`, no un objeto separado con su propia lógica de edición.

**Supuesto tomado (regla 2 de AGENTS.md)**: la creación "mejor esfuerzo" (no todo-o-nada) no está
escrita en AGE-12 — es la lectura más razonable de "generación de varios turnos": frenar 8
ocurrencias semanales porque una sola, dentro de dos meses, choca contra algo, sería peor que
avisar cuál quedó afuera. Reprogramar una ocurrencia conserva su `series_id` (igual que ya
conserva recurso y profesional).

**Bug de prueba, no de producto**: la primera versión de la prueba de aceptación fallaba al
correr el archivo completo (no en aislamiento) porque una prueba anterior del mismo archivo
(`HU-027`) deja cargado un horario general de la sucursal que no cubre la hora elegida para la
serie — el profesional nuevo de la prueba no tenía su propio horario, así que heredaba esa
restricción. Se le cargó un horario propio bien amplio en el `beforeAll` de la serie; no fue
necesario tocar el código de producto.

5 pruebas de aceptación nuevas.

→ Queda `AGE-13` (lista de espera) de la misma pareja Should — no depende de nada externo. `AGE-14`
(oferta automática del hueco liberado) sí depende de mensajería, todavía sin definir proveedor.

**✅ 2026-12-02 · HU-042 (AGE-13, Should) — lista de espera**
`POST /v1/scheduling/waitlist` anota a un cliente con sus preferencias de día de semana y
franja horaria, profesional opcional. `GET /v1/scheduling/waitlist/matches` consulta qué
anotados encajan con un hueco puntual (mismo día de semana, dentro de su franja, profesional
coincidente si lo pidieron puntual). `POST .../:id/cancel` lo saca de la lista.

**Supuesto tomado (regla 2 de AGENTS.md), el mismo recorte que ya quedó anotado en la historia**:
"lo sugiere" (AGE-13) se implementó como una **consulta** que el consultorio hace cuando quiere,
no como un aviso automático al cliente — eso es AGE-14, que requiere mensajería y queda
explícitamente bloqueada hasta que se defina un proveedor.

4 pruebas de aceptación nuevas.

→ Con esto se cierran las dos piezas de agenda que no dependían de nada externo. Lo que queda de
AGE (sala de espera/check-in/pantalla de llamado, y AGE-14) necesita una decisión de arquitectura
(tiempo real) o un proveedor de mensajería, respectivamente.

**✅ 2026-12-04 · HU-057 (AGE-14, Could) — oferta automática de hueco liberado a la lista de
espera**
El bloqueo de arriba ("proveedor de mensajería sin definir") ya no existe desde `HU-054`
(adaptador real de Twilio), `HU-055` (despacho automático) y `HU-056` (webhook de entrega). Al
cancelarse un turno, el manejador del trabajador (`scheduling.appointment.status_changed`, el
mismo que ya usa `HU-055`) busca ahora quién coincide en `scheduling.waitlist_entry` y le encola
un mensaje de whatsapp al primero por antigüedad de anotación, con la plantilla
`oferta-hueco-liberado` (que el negocio tiene que crear, igual que `recordatorio-turno`).

**Corrección necesaria a `waitlistMatches` (no era de `HU-057`, pero sin ella la automatización
mandaría ofertas erróneas)**: la consulta de `HU-042` nunca filtraba por `serviceId` — a propósito,
porque era una pantalla manual donde el consultorio revisa antes de avisar. Automatizar el aviso
sin ese filtro le ofrecería a alguien anotado para "Botox" un hueco liberado de "Limpieza facial".
Se agregó `serviceId` como filtro **opcional** a `waitlistMatches`: la consulta manual
(`GET /v1/scheduling/waitlist/matches`) no lo manda y sigue exactamente igual; la oferta
automática sí lo manda.

**Supuestos (regla 2 de AGENTS.md)**: se avisa, no se reserva (confirmar sigue siendo manual,
responder solo por WhatsApp es `COM-08`); solo al primero, nunca a todos los compatibles; el
anotado no sale de la lista después de una oferta (no hay forma de saber si la tomó sin `COM-08`);
un turno cancelado después de su hora no genera oferta; si la plantilla no existe, no es un error
del evento — se captura puntualmente y el resto del manejo (cancelar recordatorios) sigue
funcionando.

8 pruebas de aceptación nuevas (5 del manejador en `apps/worker`, con los módulos simulados, y 3
contra base real en `apps/api/src/scheduling.test.ts` para `getAppointmentSlot` y el filtro por
servicio). `pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por versión de
Node).

→ Con esto se cierran las 20 historias de `AGE`. De `COM` solo sigue faltando el adaptador de
correo real y `COM-08` (bandeja de conversaciones), ambos ya documentados arriba.

**✅ 2026-12-02 · HU-043 (RRH-04, Must) — bloqueos y ausencias del personal**
`createBlock` ya existía desde `HU-027`, pero insertaba el bloqueo a ciegas: no miraba si había
turnos ya confirmados en esa ventana. `POST /v1/scheduling/blocks` (misma ruta de siempre) ahora
devuelve también `conflicts`, los turnos no cancelados que se superponen con la ventana del
bloqueo para ese profesional o recurso — sin cancelarlos ni reasignarlos, es información para que
el consultorio decida.

**Hallazgo de documentación, no de esta historia**: la fila de RRH en `cobertura-requisitos.md`
decía "los cinco requisitos Must completos" pero listaba comisiones y liquidación (que es de
`CMS`, no de `RRH`) en vez de `RRH-04`, que directamente no estaba hecho. Quedó corregida.

**Recorte deliberado, mismo patrón que `AGE-13`/`AGE-14`**: "notifica a los afectados" (parte de
RRH-04) depende de mensajería, sin definir — queda fuera, documentado.

3 pruebas de aceptación nuevas.

→ De las cinco historias RRH, los cinco _Must_ quedan completos de verdad. Lo que sigue
(`RRH-05` fichaje, `RRH-06` objetivos, `RRH-07` evaluación) es _Should_/_Could_, sin dependencia
externa.

**✅ 2026-12-02 · HU-044 (RRH-05, Should) — fichaje del personal**
Primera historia real del módulo `hr`: hasta ahora era un scaffold vacío (`MODULE_NAME = "hr"`,
sin tabla ni caso de uso, generado por `tools/gen-module.mjs` y nunca completado). `POST
/v1/hr/time-entries` ficha entrada o salida; `GET` lista los fichajes de un profesional;
`POST .../:id/correct` corrige uno — el original queda (`status: "superseded"`, con su hora tal
cual se cargó) y la corrección es una fila nueva enlazada por `corrects_id`, igual que
`records.record` (enmiendas) y `documents.document` (versiones).

**Supuesto tomado (regla 2 de AGENTS.md)**: corregir necesita un permiso distinto de fichar
(`hr.time_entry.correct`, separado de `hr.time_entry.write`) — "corrección autorizada" implica
que no cualquiera que puede fichar puede reescribir el historial de otro. Ninguno de los roles
predefinidos (`recepción`, `profesional`) lo tiene; solo el admin, que ya recibe todo el catálogo.

6 pruebas de aceptación nuevas.

**De paso, no es un bug**: al correr la verificación completa a las 22:02 UTC, se sumó una cuarta
víctima al flake ya conocido de `reports.test.ts` (horas fijas del día, documentado el
2026-12-01) — la prueba de `AGE-16` usa `${hoy}T21:00`, que a esa hora ya quedó fuera de la
tolerancia de una hora. Mismo flake, no uno nuevo.

→ De las tres Should/Could de RRH, quedan `RRH-06` (objetivos) y `RRH-07` (evaluación de
desempeño) — ninguna depende de algo externo.

**✅ 2026-12-02 · HU-045 (RRH-06, Should) — objetivos comerciales**
`POST /v1/staff/targets` fija un objetivo (monto en centavos) para un profesional en un período
(`periodStart`/`periodEnd`). `GET /v1/staff/targets?professionalId=...` lista sus objetivos con
`achieved_minor` y `percentage` **calculados en la consulta**, nunca guardados: es la suma de
`base_minor` (la venta atribuida, no la comisión) de `staff.commission_entry` con `status <>
'reversed'` y `earned_on` dentro del período. Una venta revertida o fuera del período no cuenta,
sin excepción — está probado con los tres casos.

**Supuesto tomado (regla 2 de AGENTS.md)**: "roles comerciales" (texto del análisis funcional) se
interpretó como cualquier profesional con filas en `staff.commission_entry` — no se inventó un
concepto de rol nuevo. El objetivo no bloquea ni alerta nada al cumplirse (fuera de alcance,
explícito en la historia); los períodos pueden superponerse sin validación, porque nada en el
análisis pide impedirlo.

Dos permisos nuevos (`staff.target.write`, `staff.target.read`), ninguno en los roles por
defecto — mismo criterio que `staff.commission.read`: el objetivo es dinero, lectura sensible,
solo admin la tiene por el catálogo dinámico.

5 pruebas de aceptación nuevas.

→ De las tres Should/Could de RRH, queda solo `RRH-07` (evaluación de desempeño) sin hacer —
tampoco depende de nada externo.

**✅ 2026-12-02 · HU-046 (RRH-07, Could) — evaluación de desempeño**
`POST /v1/hr/performance-reviews` registra una evaluación de un profesional, asociada siempre a
un período (`periodStart`/`periodEnd`) y al evaluador (`evaluatorId`, siempre el usuario
autenticado — no se puede asignar a otra persona). `GET .../performance-reviews?professionalId=`
lista las evaluaciones, la más reciente primero.

**Supuesto tomado (regla 2 de AGENTS.md)**: "criterios definidos por el negocio" no tiene, en el
análisis funcional, una historia de catálogo administrable — se interpretó como que cada
evaluación lleva los criterios que el evaluador decide usar esa vez (`{name, score, comment?}`
libre, puntaje de 1 a 5), en vez de inventar una entidad de catálogo que nadie pidió. No se
construyó corrección ni borrado de una evaluación ya registrada (no está en el alcance, a
diferencia del fichaje).

Dos permisos nuevos (`hr.performance_review.write`, `hr.performance_review.read`), ninguno en
los roles por defecto — la evaluación de personal es información sensible, igual que
`staff.commission.read` y `staff.target.read`. De paso quedó corregido que esos dos últimos
permisos (`staff.target.*`, de `HU-045`) no estaban en la lista `GETS_SENSIBLES` de
`check-authz.mjs` — no hacía fallar la verificación, pero el script no los contaba; ahora sí.

11 pruebas de aceptación nuevas.

→ Con esta historia, las ocho historias de `RRH` quedan completas. El módulo `hr` pasa de
scaffold vacío a dos flujos reales (fichaje y evaluación) en un mismo arco de trabajo.

**✅ 2026-12-03 · HU-047 (deuda técnica, sin requisito numerado) — retención: documentos y mensajes también vencen**
`expiryReport`/`sweepRetention` (`HU-038`) solo trataba `patients`, aunque `retention.policy` ya
venía con plazos de fábrica sembrados en `0020-retention.sql` para `records`/`documents`/`sales`/
`messages` (con su fundamento legal citado ahí mismo, nunca inventado acá). Ahora también trata
`documents` (cargados directo a un paciente, `owner_type = 'patient'`): se purgan con el mismo
borrado lógico que ya existía (`deleteDocument` de `HU-029` — marca, borra el binario, conserva la
fila), y `messages` (con `patient_id` directo): se eliminan de verdad, fila y bitácora, porque a
diferencia de un documento no tienen obligación de guarda detrás.

**Bug encontrado y corregido, no de esta historia pero recién visible con ella**: la política de
fábrica (negocio cero) y una política propia del negocio para la misma entidad convivían como dos
filas distintas en `retention.policy` (conflicto por `(tenant_id, entity)`, no por `entity` sola).
`expiryReport` las recorría a las dos, generando una fila por candidato _por cada política_, y
`sweepRetention` tomaba la primera que encontraba — podía ser la de fábrica (sin vencer todavía)
tapando la del negocio (sí vencida). Nunca se notó porque `patients` nunca tuvo fila de fábrica.
Quedó corregido: la consulta ahora toma, por entidad, la política propia del negocio si existe, y
si no la de fábrica (`DISTINCT ON (entity) ... ORDER BY entity, tenant_id <> '0000...' DESC`).

**Supuesto tomado (regla 2 de AGENTS.md), con su razón**: `sales` (archivar), `records`
(anonimizar) y `audit` quedan sin tratar — no por tiempo, sino porque cada una necesita una
decisión que no es técnica (ver el detalle completo en `HU-047`): archivar una venta sin saber qué
reportes deben seguir contándola, anonimizar texto libre clínico sin garantía de no dejar datos
sueltos, y la bitácora de auditoría ni siquiera es por paciente (el modelo entero de este barrido
lo es). Ninguna de las tres se inventó una respuesta.

3 pruebas de aceptación nuevas.

→ De las cinco entidades que `RetentionEntity` siempre prometió, quedan tres sin tratar, cada una
con su razón documentada — no es deuda oculta, es deuda explícita con el motivo de por qué sigue
ahí.

**✅ 2026-12-03 · HU-048 (DOC-04 Should / DOC-05 Could, mitad de interfaz) — comparación antes/después y anotaciones**
Primera pantalla real de `apps/web` para archivos más allá de la lista genérica
(`componentes/Archivos.tsx`): una `Galería` por paciente, con comparación de dos fotos lado a
lado (`DOC-04`) y anotado a mano alzada sobre una foto (`DOC-05`), probado de punta a punta en el
navegador (login, carga de dos fotos de prueba, selección y comparación, dibujo sobre el canvas,
guardado, verificación de que la original quedó intacta como versión 1 y la anotada como
versión 2 — ver `GET /v1/documents/:id/versions`).

**Bug encontrado y corregido, no de esta historia pero recién visible con ella**: `photoGallery`
(`HU-035`) nunca filtraba por versión — anotar una foto (`createDocumentVersion`, `HU-036`) la
hacía aparecer dos veces en la galería (la original y la anotada), porque cada versión es su
propia fila. Nunca se notó porque hasta ahora no existía ninguna pantalla que llamara a
`photoGallery` después de versionar algo. Quedó corregido: la consulta ahora deja una sola fila
por foto (la versión más reciente, aún guardada), ordenada por la fecha de la versión original
para que anotar no la haga "saltar" en la línea de tiempo. Un documento sin versiones no cambia
de comportamiento.

**Supuesto tomado (regla 2 de AGENTS.md)**: "anotar" se construyó como una sola herramienta
(línea a mano alzada, color y grosor fijos, sin deshacer) — el análisis funcional solo pide
"marcas sobre una foto", no un editor de imágenes. El guardado reutiliza el mecanismo de
versionado que ya existía (`POST /v1/documents/:id/versions`, de `HU-036`): no se construyó
backend nuevo para "conservar la original sin alterar", esa garantía ya la daba esa ruta.

1 prueba de aceptación nueva en el backend (gallería no duplica tras versionar); el resto de la
historia se verificó manualmente en el navegador, como corresponde a una pantalla.

→ Con esta historia, las ocho historias de `DOC` quedan completas.

**✅ 2026-12-03 · fix de despliegue (sin historia, infraestructura) — faltaba el fallback de SPA en Vercel**
Al armar accesos de demo para probar el sistema ya desplegado, `https://aurea-web-mocha.vercel.app/admin`
(la consola de superadmin) devolvía 404 directo del hosting, antes de que React llegara a
decidir qué pantalla mostrar. Causa: `apps/web/vercel.json` tenía un `rewrite` propio para
`/api/:path*`, y declarar `rewrites` a mano **reemplaza** el fallback automático de SPA que Vercel
pone para proyectos Vite — cualquier ruta que no fuera exactamente `/` quedaba sin servir.
Corregido agregando un `rewrite` catch-all a `index.html` después del de `/api`. Verificado en
producción: `/admin` carga, el token de superadmin autentica y la consola lista los negocios.

**✅ 2026-12-03 · HU-049 (AGE-04 Must / AGE-12 y AGE-13 Should, interfaz) — agenda avanzada: recursos, series y lista de espera**
`AGE-04`, `AGE-12` y `AGE-13` ya tenían API y base construidas (`HU-002`, `HU-041`, `HU-042`),
pero ninguna tenía pantalla. Se agregaron las tres a `apps/web`: un selector de recursos opcional
en el alta de turno (oculto si la sucursal no tiene ninguno cargado), una pantalla de serie de
turnos con el resumen de creados/omitidos y botón para cancelar la serie completa, y una pantalla
de lista de espera con alta, listado, baja y consulta manual de coincidencias para un hueco.
Probado de punta a punta en el navegador (alta de recurso → turno con dos recursos → serie de 4
turnos → cancelación de la serie → anotación en espera → coincidencia encontrada → baja).

**Hueco de backend cerrado de paso, no pedido por ninguna historia previa**: `scheduling.resource`
(la tabla de salas/camillas/equipos) existía desde el principio y ya se podía _referenciar_ al
agendar, pero no había ninguna ruta para darlos de alta ni listarlos — el mismo hueco que ya se
había encontrado y cerrado para profesionales en `HU-025`. Se agregó `POST`/`GET
/v1/scheduling/resources` con su propio permiso (`scheduling.resource.write`, no asignado a los
roles por defecto, mismo criterio que el resto de la configuración de agenda).

**Supuesto tomado (regla 2 de AGENTS.md)**: se extrajo `BuscadorPaciente.tsx` (antes solo vivía
adentro de `NuevoTurno.tsx`) porque esta historia lo necesitaba en dos pantallas más — recién con
un tercer uso real se justifica sacarlo, no antes.

3 pruebas de aceptación nuevas en el backend (alta/listado de recursos, incluida la de permiso);
el resto de la historia (las tres pantallas) se verificó manualmente en el navegador.

→ De `AGE`, solo queda sin resolver lo que depende de una decisión ajena a esta sesión: sala de
espera/check-in/pantalla de llamado (arquitectura en tiempo real) y el aviso automático de
`AGE-14` (mensajería sin definir).

**✅ 2026-12-03 · HU-050 (Should, sin requisito numerado propio) — copiloto: cuatro intenciones más**
Se sumaron cuatro consultas al clasificador por palabras clave del copiloto (`agenda de mañana`,
`inasistencias del mes`, `stock bajo`, `comisiones pendientes de liquidar`), mismo mecanismo que
ya existía: sin modelo real, sin camino para que se invente una cifra (`assertGrounded` sigue
cubriendo también estos cuatro). Cada una reutiliza un dato que ya respondía otro reporte o caso
de uso propio (inasistencias de `AGE-16`, stock mínimo de inventario, comisiones devengadas de
`staff.commission_entry`) — no se calculó nada nuevo.

**Honestidad de documentación, no bug**: al escribir esta historia releí el análisis funcional
completo de `CPL` (ocho requisitos, `CPL-01` a `CPL-08`) y encontré que la nota de cobertura
anterior ("falta modelo real, más intenciones") quedaba corta: lo construido es un MVP de
palabras clave sin catálogo de métricas con permiso declarado (`CPL-01`), sin que el modelo elija
herramienta (`CPL-02`), sin trazabilidad formal con la consulta ejecutada (`CPL-03`), sin
permisos por alcance — hoy cualquiera con `copilot.ask` puede preguntar el saldo de cualquier
paciente, no solo los de su cartera (`CPL-04`), y sin alertas, dictado ni cuotas (`CPL-05`/`06`/
`07`). Quedó corregido en `cobertura-requisitos.md`, nombrando cada uno. No se intentó cerrar
ninguno de esos huecos en esta historia — son un rediseño de arquitectura, no una ampliación de
alcance, y exceden lo que se pidió ("más intenciones, sin tocar proveedores externos").

4 pruebas de aceptación nuevas.

→ El copiloto sigue siendo, deliberadamente, un MVP de palabras clave — ampliarlo a lo que
describe `CPL-01`..`CPL-04` es una decisión de diseño que no corresponde tomar sola.

**✅ 2026-12-03 · HU-051 (AGE-10/AGE-11, Must) — check-in y pantalla de llamado**
**Solo en local — commit sin `push`, migración sin aplicar a la Neon de producción, a pedido
explícito del usuario.** Estas dos habían quedado descartadas en `HU-049` por una lectura
apresurada ("necesitan arquitectura en tiempo real"); al releer el criterio de aceptación real de
`AGE-11` ("se actualiza en pocos segundos") quedó claro que alcanza con una pantalla pública que
se refresca sola por _polling_ cada 4 segundos, sin socket ni proveedor nuevo. Se construyeron
las dos: `POST /v1/scheduling/checkins` registra la llegada (con turno, reutilizando la
transición a "en sala" que ya existía, o espontánea); `scheduling.checkin` es la cola unificada;
`GET /v1/scheduling/checkins/public` es la única ruta nueva sin sesión del proyecto fuera de
`/v1/documents/content/` — sin headers de autenticación, solo con `x-tenant-id`, igual que ya
hace el portal del paciente.

**Supuesto tomado (regla 2 de AGENTS.md)**: la pantalla pública nunca devuelve el nombre del
paciente, solo un número de turno correlativo por sucursal y por día — el análisis funcional no
lo pide explícitamente, pero es una pantalla sin sesión visible por cualquiera en la sala de
espera, y mostrar ahí la identidad de alguien sería exponer un dato de salud sin necesidad.

**Bug encontrado y corregido durante la prueba en el navegador, no de esta historia**: al
registrar la llegada desde el botón "Llegó" de la tabla de turnos, la sección "Sala de espera" no
se actualizaba sola — cada una tenía su propio disparador de refresco, sin conectar entre sí.
Corregido agregándole su propio _polling_ cada 5 segundos a la sala de espera (además de
reaccionar a sus propias acciones), consistente con el mismo criterio de "pocos segundos" que ya
se usó para la pantalla pública.

8 pruebas de aceptación nuevas en el backend; la pantalla completa (check-in con turno, check-in
espontáneo, llamar, completar, pantalla pública sin nombre) se verificó de punta a punta en el
navegador, en local.

→ De `AGE`, solo queda `AGE-14` (oferta automática de huecos, _Could_, bloqueada por mensajería
sin definir). El resto de las veinte historias de `AGE` está completo.

**✅ 2026-12-03 · HU-052 (POR-05/POR-08 Must, POR-06/POR-07 Should) — portal: consentimientos, documentos, fotos, preferencias**
**Solo en local — commit sin `push`, migraciones sin aplicar a la Neon de producción, a pedido
explícito del usuario.** Cuatro autogestiones del portal sin depender de ningún proveedor externo
(a diferencia de `POR-04`, pago online, que sigue bloqueado): `crm.consent_document` +
`crm.consent_signature` dan consentimientos versionados con firma trazable (mismo patrón de
corrección-por-reemplazo que `documents.document`/`records.record`, firma de solo inserción como
`audit.log`); el portal ya puede listar y descargar los documentos propios del paciente, nunca los
de otro (verificado con 403 real); `documents.document.shared_with_patient` deja que el negocio
decida qué foto de evolución se ve desde el portal; y `/v1/portal/consents` reusa el
`crm.consent`/`setConsent` que ya existía desde antes de esta sesión, para preferencias de
contacto con baja efectiva.

**Bug de datos encontrado y corregido, no de esta historia**: `portal.activity` tiene un `CHECK`
cerrado sobre los valores de `action` (ya se había ampliado una vez, en `HU-021`, para sumar
"reschedule"). Firmar un consentimiento o cambiar una preferencia rompía con un 500 porque
"sign_consent"/"update_consent" no estaban en la lista. Se agregó una migración puntual
(`0054-portal-activity-consentimientos.sql`) que amplía el mismo `CHECK`, igual que la vez
anterior.

**Supuesto tomado (regla 2 de AGENTS.md)**: el `kind` de un consentimiento es texto libre que
define el negocio (ej. `tratamiento_laser`), sin un catálogo cerrado — el análisis funcional no lo
define. Compartir una foto es una acción explícita del staff, nunca automática al subirla,
coherente con "el negocio controla qué se muestra" de `POR-07`. No se construyó pantalla de alta
de consentimientos en `apps/web`: publicar uno es por API, a propósito, porque ninguna historia la
pidió.

8 pruebas de aceptación nuevas (`portal.test.ts`); las cuatro autogestiones se verificaron también
de punta a punta en el navegador, en local: firmar un consentimiento, abrir un documento propio
(enlace firmado real, con contenido verificado), ver una foto compartida (y no verla cuando se
deja de compartir), y retirar una preferencia de contacto con efecto inmediato.

→ De `POR`, solo queda `POR-04` (pago online), bloqueado por no tener un medio de pago definido.

**✅ 2026-12-04 · HU-053 (POR-04, Should) — pago de saldo con Mercado Pago**
**Solo en local — commit sin `push`, migraciones sin aplicar a la Neon de producción, a pedido
explícito del usuario.** `POR-04` ya no está bloqueado: se consiguió una cuenta real de Mercado
Pago y se creó una app dedicada ("AUREA Estetica", Checkout Pro) con credenciales de prueba en
`.env` (nunca en el repo). Módulo nuevo `payments` (primera historia real, antes un scaffold
vacío, mismo caso que `hr` en `HU-044`): `PaymentPort` detrás de un adaptador simulado en las
pruebas y uno real de Mercado Pago por `MERCADOPAGO_ACCESS_TOKEN`, mismo criterio que `comms` y
`billing`. El pago aprobado reutiliza `finance.registerPayment` con un método nuevo (`'online'`),
nunca contabilidad nueva; el webhook (sin sesión, lo llama Mercado Pago) resuelve el `tenant_id`
con el mismo patrón de `portal.authenticate` (`withPlatformTx` buscando por `external_id`), y
nunca confía en el cuerpo del aviso sin confirmarlo antes contra la API del proveedor.

**Dos migraciones**: `0055-payment-intent.sql` (la tabla, con `purpose`/`appointment_id` ya
anticipando la seña al reservar, sin usarlos todavía) y `0056-payments-grants.sql` — un `GRANT` a
una tabla nueva no alcanza sin el `GRANT USAGE` del esquema que la contiene; faltó en la primera
migración y se corrigió con una segunda, nunca editando la ya aplicada (regla 11 de `AGENTS.md`).

**Pendiente del lado del usuario, no del código** (con lo que avisó: _"no puedo hacer lo de
twilio ahora"_, de paso, no de esta historia — queda anotado para `HU-054`):

- Verificar un número de teléfono propio en `console.twilio.com/us1/develop/phone-numbers/verified-caller-ids`
  — sin eso, Twilio no deja comprar un número ni en SMS ni en voz en una cuenta de prueba (error
  21404). El sandbox de WhatsApp no lo necesita: no depende de comprar nada.
- Hacer el `join <código>` del sandbox de WhatsApp desde su WhatsApp real, para poder probar un
  envío real en `HU-054`.
- Borrar `/home/leonardo/Escritorio/AUREA/TWILIO.TXT` (fuera del repo, pero con las mismas
  credenciales que ya están a salvo en `.env`) — no se pudo borrar automáticamente, el permiso de
  la herramienta lo bloqueó por ser una acción destructiva.

**Supuesto tomado (regla 2 de AGENTS.md)**: alcance de saldo total, no seña por turno — el
análisis funcional dice "la seña o el saldo", y esta historia resuelve la mitad más simple,
dejando el modelo de datos abierto para la otra sin una migración nueva (ver supuestos completos
en `HU-053`). Sucursal del pago: la primera activa del negocio, mismo criterio que ya usa el
portal para reservar.

5 pruebas de aceptación nuevas (`payments.test.ts`): sin saldo no se puede iniciar un pago, el
pago aprobado por webhook acredita la cuenta, el webhook es idempotente (avisar dos veces no
acredita dos veces), un pago rechazado no toca la cuenta, y un aviso que no corresponde a ningún
intento conocido igual responde 200 (así no reintenta para siempre algo que nunca va a coincidir).
`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por versión de Node).

→ `HU-054` (adaptador real de Twilio para `comms`, mensajería real) sigue sin empezar — bloqueada
en parte por lo de arriba, aunque no del todo: el sandbox de WhatsApp no depende de comprar un
número.

**✅ 2026-12-04 · HU-059 (COB-07, Must) — conciliación con Mercado Pago**
`COB-07` pide comparar lo registrado contra lo que informa el proveedor. Se agregó
`listApprovedPayments` al `PaymentPort` (el adaptador real pide hasta 100 pagos aprobados del
rango a `GET /v1/payments/search` de Mercado Pago, sin paginar) y `reconcilePayments`, que para
cada uno busca su `payment_intent` por `provider_payment_id` o `external_id` en una transacción de
plataforma — mismo patrón que ya usa el webhook para resolver el negocio sin sesión.

**Por qué es una operación de operador y no de un negocio**: hoy hay una sola cuenta de Mercado
Pago compartida por `MERCADOPAGO_ACCESS_TOKEN` (ver arriba, "la firma del webhook usa un único
secreto global") — ningún negocio tiene su propia credencial todavía (`COB-01` no está
construido). Un pago "ausente en el sistema" no tiene, por definición, un negocio al que
atribuirlo hasta que se lo encuentra. Por eso `GET /v1/payments/reconcile` vive detrás de
`requireOperator` (el mismo esquema que `/v1/platform/*`), devolviendo `tenantId: null` cuando el
hueco no tiene ningún `payment_intent` que lo explique, y el `tenantId` real cuando sí hay un
intento pero quedó en un estado distinto de `paid` (el caso real que esto existe para encontrar:
el webhook nunca llegó o falló al procesarse).

**Simplificaciones tomadas (regla 2 de AGENTS.md)**: solo se compara contra pagos `approved` del
proveedor (un rechazado ausente no le cuesta plata a nadie); no se compara el monto, solo la
presencia y el estado; es de solo lectura, no reintenta ni acredita nada por su cuenta.

9 pruebas de aceptación nuevas (`apps/api/src/payments.test.ts`): sin token de operador se
rechaza con 401, un pago bien reflejado no es un hueco, uno sin ningún `payment_intent` aparece
con `tenantId: null`, y uno cuyo intento quedó `pending` (el webhook nunca llegó) aparece con el
negocio correcto. `pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por
versión de Node): 782 de 785.

**✅ 2026-12-04 · HU-060 (COB-06, Should) — reembolsos online**
`COB-06` pide devolver total o parcialmente un pago, con el movimiento compensatorio y
trazabilidad. Se agregó `refundPayment` al `PaymentPort` (la API de reembolsos de Mercado Pago es
síncrona — no hizo falta ningún webhook nuevo), `finance.refundPayment` (espejo exacto de
`registerPayment`: debita la contrapartida, acredita de vuelta al paciente) y la tabla
`payments.refund` (0060-payments-refunds.sql) que registra cada reembolso con su motivo —
de solo lectura una vez insertado, sin `UPDATE`/`DELETE` otorgado.

Lo disponible para reembolsar se calcula sumando `payments.refund` existentes contra
`amount_minor` del intento, en vez de guardar un contador aparte — una sola fuente de verdad. El
`payment_intent` pasa a `'refunded'` solo cuando lo reembolsado llega al total; un reembolso
parcial lo deja en `'paid'`, con el resto todavía disponible.

Permiso nuevo: `payments.refund.write` (alcance sucursal, `sensitive: true`, solo `admin` por
defecto) — mismo criterio que ya tiene `finance.payment.reverse` para anular un cobro en efectivo.

**Hallazgo de seguridad, no corregido en esta historia**: al buscar cómo estaba protegida
`finance.payment.reverse` para copiar el mismo criterio, se encontró que
`packages/modules/finance/src/interface/collections-routes.ts` (4 rutas: aplicar un cobro,
anularlo, ver el detalle de un pago y la antigüedad de deuda) **no llama a `requirePermission` en
ninguna de las cuatro** — cualquier usuario autenticado del negocio, sin importar su rol, puede
anular un cobro o ver el detalle de un pago de otro. Esto es invisible para `check-authz.mjs`
porque el script solo escanea `src/interface/routes.ts` de cada módulo (la convención de nombre
de archivo de todos los demás módulos) y `finance` es el único que reparte sus rutas en un
segundo archivo (`collections-routes.ts`) que el escáner nunca mira — ni un error falso positivo
ni un hueco en la lista de exentos, un punto ciego real de la herramienta. No se corrigió acá
porque es `finance`, no `payments`, y tocarlo sin que sea el foco de la historia se sale de la
regla 1 de `AGENTS.md` — queda para la próxima historia que se dedique a esto, con la decisión de
qué permiso le corresponde a cada una de las cuatro rutas.

9 pruebas de aceptación nuevas (`apps/api/src/payments.test.ts`): reembolso total, reembolso
parcial que deja el resto disponible y luego bloquea un tercer intento, sin motivo, sobre un pago
nunca acreditado, el proveedor lo rechaza, y sin el permiso. `pnpm verify` completo en verde salvo
lo ya conocido (`check:boundaries` por versión de Node): 788 de 791.

**✅ 2026-12-04 · Corregido el hallazgo de seguridad de arriba (`collections-routes.ts` sin
permiso)**
A pedido explícito del usuario, corregido en la misma sesión en vez de quedar en espera. Las
cuatro rutas de `collections-routes.ts` ahora declaran permiso: `apply` y `reverse` usan
`finance.payment.write`/`finance.payment.reverse` (ya existían, mismo criterio que
`financeRoutes`); las dos lecturas (`GET .../:id` y `GET .../aging`) usan `finance.account.read`
(alcance `cartera`, sin resolución de sucursal) y se agregaron a `GETS_SENSIBLES`. `reverse`
necesitó resolver la sucursal del pago antes de `requirePermission` (su cuerpo solo manda
`reason`), con el mismo helper que ya usa `financeRoutes` para la caja.

**El punto ciego de la herramienta también se corrigió, no solo el síntoma**:
`check-authz.mjs` escaneaba un único archivo por módulo (`src/interface/routes.ts`); ahora
escanea todos los archivos que terminan en `routes.ts` dentro de `src/interface/` de cada
módulo. Es el mismo criterio ya aplicado dos veces antes en esta sesión para otros puntos
ciegos (el `GRANT` de esquema que faltaba tres veces distintas, la falta de filtro por servicio
en la lista de espera): no alcanza con arreglar el caso encontrado si la causa puede repetirse en
otro lado sin que nada lo note.

1 prueba de aceptación nueva (`apps/api/src/collections.test.ts`): un usuario sin permiso se
rechaza con 403 en las cuatro rutas. `check-authz` pasó de 95 a 97 rutas mutantes y de 41 a 43
lecturas sensibles con permiso declarado. `pnpm verify` completo en verde salvo lo ya conocido:
789 de 792.

**✅ 2026-12-04 · HU-054 (COM, Should) — adaptador real de Twilio (WhatsApp y SMS)**
**Solo en local — commit sin `push`, migraciones sin aplicar a la Neon de producción** (esta
historia no agrega ninguna, pero sigue bajo la misma pausa de despliegue). `comms.getMessagePort()`
ahora elige `TwilioAdapter` en vez de `MemoryAdapter` cuando están las tres variables de Twilio
completas (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`), mismo criterio que
`payments` con Mercado Pago. Sin ruta nueva: el cambio es interno, detrás del mismo `MessagePort`
que ya usan `enqueueMessage`/`dispatchDue` desde `HU-014`.

**Por qué quedó sin bloquear del todo**: el sandbox de WhatsApp usa un número compartido por
Twilio para toda cuenta de prueba (`whatsapp:+14155238886`, público, no es un secreto) — no
depende de comprar nada, así que WhatsApp quedó completo. El SMS comparte el mismo código
(la API de Twilio es la misma, "Messages"), pero necesita un número propio que la cuenta de prueba
no deja comprar sin verificar antes un teléfono personal (error 21404 de Twilio, pendiente de
abajo) — sin `TWILIO_SMS_FROM`, un SMS falla limpio con un motivo claro, sin romper nada más.

**Supuesto tomado (regla 2 de AGENTS.md)**: correo real queda fuera de esta historia — Twilio no
es su proveedor natural (sería otro servicio, como SendGrid), y no se definió ni se consiguió esa
cuenta en esta sesión. Un mensaje de canal `email`/`internal` con Twilio real configurado nunca le
pide nada a la API de Twilio: el adaptador lo rechaza antes, con un error que `shouldRetry` ya
trata como no reintentable (mismo mecanismo que un email inválido, nada nuevo en `dispatchDue`).

10 pruebas de aceptación nuevas: 6 del adaptador (`twilio-adapter.test.ts`, con `fetch`
reemplazado — nunca le pegan a la API real), 3 de la selección del puerto por variable de entorno
(`port.test.ts`) y 1 en `comms.test.ts` que prueba, de punta a punta por la API, que un envío
rechazado por el proveedor no rompe el despacho de los demás mensajes de la cola.

**Pendientes del lado del usuario, sin cambios desde `HU-053`** (siguen abiertos, no se resolvieron
en esta historia):

- Verificar un número de teléfono propio en Twilio para poder comprar un número de SMS
  (`TWILIO_SMS_FROM`) — sin eso, el envío de SMS real sigue sin poder probarse en vivo, aunque el
  código ya está listo.
- Hacer el `join <código>` del sandbox de WhatsApp desde un WhatsApp real, para probar un envío
  real de punta a punta (el código y las pruebas con proveedor simulado ya están listos sin eso).
- Borrar `/home/leonardo/Escritorio/AUREA/TWILIO.TXT`, si todavía no se hizo.

→ De `COM`, solo falta un adaptador real de correo (otro proveedor, no Twilio) — fuera de alcance
de esta sesión, sin una cuenta definida todavía.

---

## Bloqueos encontrados al avanzar en modo autónomo (2026-12-05)

Esta sección agrupa lo que se investigó y se decidió **no** construir ahora, con el motivo
concreto — ver `feedback_modo_autonomo` en la memoria del agente: "si hay bloqueo, anotalo y
saltealo, avanza sin consultar".

**🔴 `RET` — `audit` no se puede purgar ni con un mecanismo distinto al de `HU-047`**
`HU-047` ya había dejado anotado que `audit` necesita "un diseño distinto (purga por antigüedad
a nivel tenant)" en vez del mecanismo por paciente. Al investigarlo para intentar construirlo:
`audit.log` tiene un trigger `audit_log_immutable` que ejecuta `forbid_mutation()` — la MISMA
función que usan otras 15 tablas de solo inserción en todo el proyecto (`events.outbox_event`,
`finance.journal_entry`, `records.record_version`, etc.) — y esa función no tiene ninguna
excepción: rechaza cualquier `UPDATE`/`DELETE` siempre, sin importar el rol. Purgar filas de
`audit.log` de verdad exigiría tocar esa función compartida (riesgo alto: afecta la inmutabilidad
de otras 15 tablas que si tienen que seguir así) o darle a `audit.log` su propio trigger distinto
— y esa es exactamente la clase de decisión que no corresponde tomar sola: si un registro de
auditoría puede llegar a borrarse alguna vez, aunque sea por antigüedad, es una pregunta de
cumplimiento/legal, no de ingeniería. Queda bloqueada, igual que `sales` y `records`, las otras
dos entidades que `HU-047` ya había dejado afuera por el mismo tipo de motivo.

**🔴 `COB-08`/`09`/`10` — facturación fiscal real (AFIP)**
Se evaluó construir el adaptador real, con el mismo criterio que ya se usó para Mercado Pago y
Twilio (real si hay credenciales, simulado si no). La diferencia con esos dos: Mercado Pago y
Twilio dan credenciales de prueba con solo crear una cuenta gratuita, así que se pudo escribir y
probar el adaptador real de punta a punta (contra `fetch`, nunca contra la API real, pero
replicando su contrato exacto) sin pedirle nada al usuario. AFIP no: para tener algo que probar
— aunque sea en el ambiente de homologación (pruebas) — hace falta un CUIT real dado de alta,
más un certificado X.509 propio generado desde la aplicación del contribuyente. Sin eso, ni
siquiera se puede armar el ticket de acceso de WSAA (el primer paso, antes de poder facturar:
WSAA pide un `LoginTicketRequest` firmado en CMS/PKCS7 con ese certificado). Escribir el
adaptador real sin poder probarlo contra nada — ni siquiera un simulador fiel, porque el
protocolo entero depende de la firma criptográfica del certificado real — tiene un riesgo alto
de quedar con un bug que nadie va a notar hasta el primer intento de facturar de verdad.
→ Lo destraba: que el usuario (o el negocio) tenga un CUIT con clave fiscal y genere el
certificado para el servicio de "Facturación Electrónica" en el sitio de AFIP. Con eso en mano,
es una historia de API real como las demás (`COB-01` ya dejó el patrón de credenciales cifradas
por negocio listo para reusar).

- El puerto `FiscalPort`/`FakeFiscal` ya existe, hoy dentro del scaffold genérico de
  `integrations` (`issueFiscal`, `packages/modules/integrations/src/application/integration.ts`)
  — no se tocó ese módulo a propósito: el usuario pidió dejar `INT` para el final, y mezclar la
  decisión de "qué hacer con el scaffold genérico" dentro de una historia de `COB` hubiera sido
  invertir ese orden sin que nadie lo pidiera. Cuando se pueda construir de verdad, el patrón ya
  usado en `payments`/`comms` (un módulo propio, no el scaffold genérico) es el que corresponde
  seguir, no extender `integrations`.

**🟡 Deuda de bookkeeping encontrada: `HU-001`, `HU-003`, `HU-004`, `HU-005` quedaron en
`borrador` desde el origen del proyecto, con el módulo ya marcado ✅ o casi en
`cobertura-requisitos.md`**
Al buscar el próximo trabajo sin bloqueos después de `HU-065`, el índice (`docs/historias/indice.md`)
tenía estas cuatro historias muy viejas sin cerrar nunca, aunque la funcionalidad equivalente (o
casi toda) se construyó después bajo otros números. Se están revisando una por una, criterio por
criterio, contra el código real — ver cada historia para el detalle:

- `HU-004` (cierre de caja): **cerrada** (ver su propia sección "Cierre de esta historia"), le
  faltaba de verdad la reapertura (`finance.cash.reopen` sin implementación) y la auditoría del
  cierre/reapertura — ambas agregadas.
- `HU-001` (alta de paciente): **cerrada** (2026-12-05) — se corrigió el texto de CA-03
  (documento idéntico es conflicto 409, no advertencia) y se agregó la auditoría del alta que
  faltaba de verdad (`crm.patient.created`, mismo patrón que `finance` en `HU-004`).
- `HU-003` (presupuesto y conversión): **cerrada** (2026-12-05) — se agregó el tope de descuento
  por negocio (`sales.discount_policy`, 10 % por defecto), el permiso de excepción
  `sales.discount.override` y el estado `pending_authorization`. El código ya tenía
  `discountPercent()` escrito con un comentario que anticipaba esto, pero nunca se usaba en
  ningún lado — quedó como código muerto hasta ahora.
- `HU-005` (consola de AUREA / superadmin, 6 partes): la más grande de las cuatro. Se avanzó
  bastante (ver sección nueva más abajo, "Avance sobre las entradas del 2026-11-28") pero
  **sigue sin cerrarse**: quedan piezas genuinas (consumo del mes en el listado, centros en
  riesgo en el resumen, prorrateo al cambiar de plan, impersonación real en soporte). Ver
  "Progreso" en `docs/historias/HU-005-panel-del-operador.md`.

**🟢 `HU-065` — bug encontrado y corregido al construir la pantalla de la bandeja (`COM-08`)**
Al verificar en el navegador contra la base real: la sección "Mensajes de {paciente}" de
`Comunicacion.tsx` (el historial general, todos los canales mezclados, ya existía desde antes de
esta historia) no se actualizaba después de responder desde el hilo nuevo de conversación — solo
se refrescaba cuando se enviaba por la vía vieja de plantillas. Se corrigió: `responder()` ahora
también refresca `mensajesDelPaciente`, igual que ya hacía `enviar()`. No quedó nada pendiente de
este hallazgo, se arregló en el mismo commit.

---

**2026-12-05 · Avance sobre las entradas del 2026-11-28 (consola de AUREA, `HU-005`)**
Sin reescribir esas entradas (regla 8 de `AGENTS.md`: no se reordena ni se reescribe lo que
escribió otra sesión) — este bloque dice, para cada una, en qué quedó al día de hoy:

- _"El alta de un centro no crea al administrador del centro"_ y _"El alta queda en «Creando»
  sin worker"_ — la causa que describían (dependía de un worker consumiendo un evento) ya no
  existe: `provisionTenantComplete` hace todo sincrónico desde hace rato. Pero al revisarlo hoy
  se encontró un bug **distinto, real y activo**: ese alta síncrona nunca llamaba a
  `bootstrapAdmin`/`seedDefaultRoles`, así que el administrador creado por la consola podía
  entrar pero no tenía ningún permiso (403 en todo). **Corregido.** Ver "Progreso" en la
  historia.
- _"La consola no permite reintentar ni cancelar un alta"_ — **corregido, solo la mitad**: se
  agregó cancelar (borra lo parcial, libera el subdominio). Deliberadamente no hay "reintentar en
  el lugar" — ver la justificación en la historia. Y de paso se encontró que un alta fallida
  nunca llegaba a quedar en `failed` de verdad (el `CHECK` de la columna nunca permitió ese
  valor) — **corregido** con una migración.
- _"GET /v1/platform/tenants no devuelve plan ni último acceso"_ — **corregido**, con paginado.
- _"El alta de un centro no permite elegir plan"_ — **corregido**: el formulario ahora pide plan.
- _"No hay pantalla de planes"_ — **corregido a medias**: ahora se puede crear un plan (antes
  solo activar/desactivar uno existente). Sigue sin verse el prorrateo de HU-005.3.
- _"La sesión de soporte devuelve 500 y el registro no dice por qué"_ — probado hoy de punta a
  punta (nunca había tenido una prueba automatizada): **no reproduce, ya no da 500**. Alguien ya
  había agregado los `GRANT` que faltaban (`0029`/`0030`) y el log de `error.message`/`error.stack`
  antes de esta sesión, sin cerrar la nota. Se agregó la prueba que faltaba.
- _"Las pruebas de plataforma dejan negocios creados en la base"_ — confirmado que ya no pasa:
  `platform.test.ts` tiene `afterAll` que limpia. La nota quedó desactualizada, no el código.
- _"La facturación del resumen es estimada, no cobrada"_ — no es un bug: "facturación mensual
  recurrente" (MRR) es por definición el precio de lista de lo activo, no lo efectivamente
  cobrado — son dos métricas distintas a propósito, y la pantalla ya lo etiqueta así
  ("precio de lista de los centros activos"). No se tocó.
- _"Falta el alta de superadmin desde la consola"_ y _"El token del superadmin no vence y no se
  rota solo"_ — confirmado que sigue así. No estaba en el criterio de aceptación escrito de
  `HU-005.0`, así que no se tocó esta vez.
- Sin tocar (fuera del alcance de esta sesión en consola, son de otras áreas):
  _"Los negocios de prueba purgados dejan datos huérfanos"_, _"instalar.mjs no instala"_,
  _"pnpm datos:frescos..."_ (×3), _"El horario de atención..."_, _"El aviso de 'profesional
  creado'..."_ — todas de infraestructura de pruebas o de otra historia (`HU-024`), no de la
  consola.

**Hallazgo nuevo, no en las notas del 2026-11-28**: cada corrida de la prueba de planes deja un
plan nuevo en el catálogo para siempre (no hay "borrar un plan", a propósito — solo desactivar).
Mismo problema que ya se había encontrado y resuelto para negocios de prueba, pero para planes
nunca se resolvió. No se implementó un borrado (sería inventar un requisito que `HU-005.5` no
pide); se deja anotado para quien lo note en la consola real.

---

**2026-12-05 · `HU-005.2`: ahora calcula "centros en riesgo"**
`resumenNegocio` no tenía ese campo (ver "Progreso" en `docs/historias/HU-005-panel-del-operador.md`).
Se agregó: activo, y (sin ingreso en 14 días o con una factura emitida cuyo período ya terminó
— no hay columna de vencimiento, se usó esa interpretación). Probado con el delta antes/después
de introducir un caso de cada tipo, para no depender de cuántos negocios de prueba haya ya en la
base. Sigue sin resolverse "consumo del mes" en el listado de `HU-005.1` (no bloqueado: falta
decidir contra qué métrica medirlo, no es trabajo pendiente de hacer sin esa decisión).

---

**2026-12-05 · `HU-066` — bug de seguridad real en `integrations`, y dos requisitos de `INT` que
ya estaban satisfechos sin contarse**
`GET /v1/integrations` (devuelve `credentials_ref`) y `GET /v1/integrations/history` no pedían
ningún permiso: alcanzaba con un `x-tenant-id` válido. **Corregido**: nuevo permiso
`integrations.connection.read` (sensible), exigido en las dos rutas, agregado a `GETS_SENSIBLES`
de `tools/check-authz.mjs`.

De paso: `INT-05` (exportación) e `INT-06` (adaptadores por puertos con simulado) ya estaban
completamente satisfechos, construidos bajo `platform`/`payments`/`comms` en vez de bajo el
módulo genérico `integrations` — que existe en paralelo, probado, pero **sin que nada real lo
use** (`scheduling`, `sales` y `comms` no pasan por él). No se tocó ese hallazgo más allá de
anotarlo: fusionar o retirar un módulo entero es una decisión de los responsables del proyecto,
no algo para resolver en silencio. Ver `docs/historias/HU-066-revision-de-integraciones.md`.

**`CPL` — se pudo avanzar una parte, el resto sigue bloqueado por una decisión de producto**:
`HU-067` agregó el adaptador real del modelo (Claude, vía la API de Anthropic) al puerto que el
copiloto ya tenía preparado para esto desde `HU-018` — redacta con una voz más natural cuando hay
`ANTHROPIC_API_KEY`, nunca inventa un número (`assertGrounded` ya existía y lo sigue
verificando), escrito y probado sin necesitar la clave real. Esto **no** es lo que pide `CPL-02`
("el modelo elige herramienta y filtros"): sigue decidiendo `classify()` por palabra clave, el
modelo solo redacta. Construir la arquitectura real de `CPL-01` a `CPL-07` (catálogo de métricas
administrable, el modelo eligiendo entre herramientas, trazabilidad formal, alertas proactivas,
dictado a ficha, cuotas con costo por plan) sigue bloqueado: necesita decisiones de producto que
no están en los documentos fuente (qué significa "catálogo administrable" en la consola, qué
proveedor de voz a texto para el dictado, etc.), no solo una credencial.

---

**2026-12-05 · Decisiones confirmadas por el usuario, preguntado directamente**

Se le preguntó al usuario (con opciones concretas) sobre los tres bloqueos reales que quedaban
sin una decisión, para destrabar lo que se pudiera:

- **AFIP (`COB-08`/`09`/`10`)**: todavía no tiene un CUIT ni certificado real. **Sigue
  bloqueado**, sin cambios — no se investigó un facturador de terceros como atajo porque no se
  pidió esa opción.
- **Retención de `audit.log` (`RET`)**: el usuario no sabe la política correcta — es una
  pregunta legal/de cumplimiento, no técnica. **Sigue bloqueado** hasta que alguien la responda
  por fuera del código; no se toca `forbid_mutation()` ni se agrega ninguna excepción mientras
  tanto.
- **Arquitectura completa de `CPL` (`CPL-01` a `CPL-07`)**: el usuario eligió **no invertir en
  eso por ahora**. El copiloto queda como está (MVP de diez preguntas + redacción con Claude de
  `HU-067`); no se arranca ninguna historia nueva de esa arquitectura hasta que lo pida.
- **Prioridad elegida para seguir**: de las tres piezas sueltas ofrecidas (prorrateo de `HU-005.3`,
  impersonación real de `HU-005.4`, API/webhooks de `INT-01`/`02`/`03`), el usuario eligió el
  prorrateo — **hecho** en `HU-068`. Impersonación real y la API pública siguen sin tocar,
  disponibles para la próxima vez que se pregunte o se pida explícitamente.
- **Después de esto, pidió arrancar con `RET` real** (retención, CRM y fidelización — nueve
  requisitos, ninguno construido) y dejar las tres piezas sueltas de arriba para cuando esa
  épica cierre. `HU-069` ya hizo `RET-01`/`RET-02` (segmentos). Siguen `RET-03` a `RET-09`.

---

**2026-12-05 · `HU-069` — primeros dos requisitos reales de `RET` (retención, CRM y
fidelización), cero bloqueos**

Antes de esta historia, los nueve requisitos de `RET` (según el documento fuente: segmentos,
seguimientos, campañas, puntos, membresías, encuestas, tablero) estaban en cero — el módulo de
código que compartía la sigla (`packages/modules/retention`) es una cosa completamente distinta
(purga de documentos/mensajes vencidos), ya aclarado desde `HU-038`/`HU-047`, pero que hacía
parecer a `RET` más avanzado de lo que estaba en la tabla de cobertura.

Se construyó un módulo nuevo, `engagement`, con segmentos dinámicos (`RET-01`: reglas sobre
saldo, etiquetas, turnos y contacto, con el conteo siempre calculado en el momento, nunca
guardado — así un alta o una baja de cliente se refleja sola) y los seis predefinidos de
`RET-02` (sin contacto efectivo, con saldo, sin tratamiento en curso, VIP, cumpleaños del
período, primeras consultas), sembrables de forma idempotente, copiables sin alterar el
original. Cada criterio es uno de ocho campos de un catálogo cerrado — nunca una consulta libre.

**Bug encontrado y corregido en el camino, sin relación con `engagement`**: `reports.test.ts`
agendaba turnos a horas fijas de "hoy" (`16:00Z`, `17:00Z`, `19:00Z`, `21:00Z`) sin considerar
que, corriendo la suite de tarde, el reloj real ya puede haber pasado esa hora — y un turno en el
pasado se rechaza. Encontrado porque la corrida completa de esta sesión, muy larga, cruzó esa
hora. Corregido para usar la hora fija solo si todavía no pasó.

Siguen, sin ningún bloqueo, las siete partes restantes de la épica: `RET-03`/`04` (seguimientos
y alertas), `RET-05` (campañas), `RET-06` (puntos), `RET-07` (membresías), `RET-08` (encuestas),
`RET-09` (tablero). Ver `docs/historias/HU-069-retencion-y-crm.md`.

---

**2026-12-05 · `HU-070` — seguimientos y sus alertas, `RET-03`/`RET-04`, cero bloqueos**

Segunda parte de la épica `RET` sobre el módulo `engagement` que creó `HU-069`. Se agregó
`engagement.follow_up` (paciente, tipo —llamada, WhatsApp, email, visita, reclamo, otro—,
estado, resultado, responsable, fecha, próximo paso), con un `CHECK` en la base que impide
guardar un cierre sin resultado (no solo una validación de la aplicación: tampoco se puede hacer
escribiendo directo en la base). El historial se filtra por paciente, por responsable, o ambos.

Las tres alertas de `RET-04` (inactividad, presupuesto sin seguimiento, reclamo abierto) se
calculan en el momento contra `engagement.follow_up`, `sales.quote` y `crm.patient` — mismo
criterio que los segmentos de `HU-069`: nunca se guardan, nunca se "cierran" a mano, desaparecen
solas en cuanto deja de cumplirse la condición que las genera.

**Supuesto elegido (regla 2 de `AGENTS.md`), documentado por si se quiere ajustar**: un reclamo
no es una entidad aparte, es un seguimiento con `type: "complaint"` que sigue abierto. Umbral de
inactividad: 60 días sin contacto ni atención real. Umbral de presupuesto sin seguimiento: 7 días
desde que se creó, sin seguimiento posterior del mismo cliente.

Con esto, `RET` tiene cuatro de sus nueve requisitos reales construidos (`RET-01` a `RET-04`).
Siguen, sin ningún bloqueo: `RET-05` (campañas), `RET-06` (puntos de fidelización), `RET-07`
(membresías), `RET-08` (encuestas de satisfacción), `RET-09` (tablero de retención). Ver
`docs/historias/HU-070-seguimientos-y-alertas.md`.

---

**2026-12-05 · `HU-071` — campañas, `RET-05`, cero bloqueos**

Tercera parte de la épica `RET`. Una campaña es segmento + plantilla + programación
(`engagement.campaign`), pero **no reinventa el envío**: al lanzarla, se fija la lista de
destinatarios contra el segmento tal como está en ese momento y cada uno pasa por
`enqueueMessage` de `comms` —la misma puerta que usa un recordatorio de turno o una respuesta de
la bandeja—, así que hereda gratis el consentimiento, la supresión y el horario, sin repetir esa
lógica. `engagement.campaign_recipient` une cada destinatario con el `comms.message` real que
generó, así que las métricas (`GET .../metrics`) son siempre una consulta contra esos mensajes
—nunca un contador separado que se pueda desincronizar— más las respuestas (clientes con al
menos un mensaje entrante después del lanzamiento).

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: la "programación" es la hora de entrega de cada
mensaje (ya resuelta por el despachador existente de `comms`), no una tarea aparte que dispare el
armado de la lista; la lista de destinatarios se fija al lanzar, no sigue creciendo después; un
destinatario que falla al encolar no frena a los demás, la campaña igual termina en `sent`.

Con esto, `RET` tiene cinco de sus nueve requisitos reales construidos (`RET-01` a `RET-05`).
Siguen, sin ningún bloqueo: `RET-06` (puntos de fidelización), `RET-07` (membresías), `RET-08`
(encuestas de satisfacción), `RET-09` (tablero de retención). Ver
`docs/historias/HU-071-campanas.md`.

---

**2026-12-05 · `HU-072` — puntos de fidelización, `RET-06`, cero bloqueos**

Cuarta parte de la épica `RET`. `engagement.loyalty_rule` define reglas por concepto (acumula o
canjea, con una cantidad fija de puntos por aplicación y una vigencia opcional).
`engagement.loyalty_movement` es **de solo inserción** —ni la aplicación tiene permiso de
`UPDATE` sobre ella, mismo criterio que `comms.inbound_message`— así que el saldo de un cliente
nunca es un número que alguien escriba: siempre es `sum(points)` sobre sus movimientos.

`POST /v1/engagement/loyalty/apply` aplica una regla a un cliente: rechaza si la regla está fuera
de su vigencia, o si es de canje y el cliente no tiene saldo suficiente — nunca deja un saldo
negativo.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: una regla tiene un valor fijo de puntos por
aplicación, no una tasa variable (ej. no "1 punto por cada $100"); la vigencia es de la regla
(una ventana de fechas en la que se puede aplicar, pensada para promociones), no un vencimiento
individual de cada punto ya acumulado; no hay ningún disparador automático desde ventas o
turnos — se aplica explícitamente.

Con esto, `RET` tiene seis de sus nueve requisitos reales construidos (`RET-01` a `RET-06`).
Siguen, sin ningún bloqueo: `RET-07` (membresías), `RET-08` (encuestas de satisfacción), `RET-09`
(tablero de retención). Ver `docs/historias/HU-072-puntos-de-fidelizacion.md`.

---

**2026-12-05 · `HU-073` — membresías, `RET-07`, cero bloqueos**

Quinta parte de la épica `RET`. El nivel de un cliente se basa en su saldo de puntos de
fidelización de `RET-06` (no se inventó una métrica nueva, ver supuestos). El nivel actual nunca
es una columna aparte: `engagement.membership_history` es **de solo inserción** —mismo criterio
que `engagement.loyalty_movement`— y el nivel actual es siempre su fila más reciente para ese
cliente. `POST .../recalculate` compara el nivel que corresponde al saldo de ahora contra el
actual; si son iguales, no agrega nada (un recálculo que no cambia nada no ensucia el
historial); si son distintos, agrega la fila del cambio.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: la condición de permanencia es el saldo de
puntos de fidelización, no una métrica aparte (ej. gasto histórico) — evita inventar una segunda
fuente de verdad para "cuánto vale este cliente" cuando `RET-06` ya resuelve exactamente eso; el
nivel se fija al recalcular (acción explícita), no es un valor siempre vivo como los segmentos —
así tiene sentido hablar de "un cambio" y guardar su historial; los beneficios son una
descripción libre, no un motor de reglas que aplique descuentos automáticamente.

Con esto, `RET` tiene siete de sus nueve requisitos reales construidos (`RET-01` a `RET-07`).
Siguen, sin ningún bloqueo: `RET-08` (encuestas de satisfacción), `RET-09` (tablero de
retención). Ver `docs/historias/HU-073-membresias.md`.

---

**2026-12-05 · `HU-074` — encuestas de satisfacción, `RET-08`, cero bloqueos**

Sexta parte de la épica `RET`. `engagement.survey_response` es única por turno
(`appointment_id`) — es, literalmente, la "sesión que la originó" que pide el criterio de
aceptación. El envío es automático: se enganchó al mismo lugar donde `apps/worker/src/handlers.ts`
ya devenga la comisión del profesional y descuenta el stock al atender un turno (`HU-013`/
`HU-012`), mismo patrón que la oferta de hueco liberado (`HU-057`) — si el negocio no creó la
plantilla `encuesta-satisfaccion`, la fila de la encuesta se genera igual, pero no se encola
ningún mensaje. El `UNIQUE` sobre `appointment_id` hace idempotente el envío si el evento
llegara dos veces.

`POST .../respond` registra el puntaje (1 a 5) y rechaza responder una encuesta ya respondida
(409). Los resultados agregados (`GET .../results`) son siempre una consulta contra las
respuestas reales: enviadas, respondidas, tasa de respuesta y promedio.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: escala de 1 a 5 (no NPS de 0 a 10, que mide otra
cosa); no se construye el flujo de portal del paciente para responder sin iniciar sesión de
negocio — eso es una integración de portal aparte si se pide; una encuesta sin plantilla
configurada genera igual su fila, solo el mensaje es condicional.

Con esto, `RET` tiene ocho de sus nueve requisitos reales construidos (`RET-01` a `RET-08`).
Sigue, sin ningún bloqueo, la última pieza de la épica: `RET-09` (tablero de retención). Ver
`docs/historias/HU-074-encuestas-de-satisfaccion.md`.

---

**2026-12-05 · `HU-075` — tablero de retención, `RET-09`, cierra la épica `RET` completa**

Séptima y última parte de la épica. El tablero no inventa ninguna cifra nueva: la recurrencia es
una llamada directa a `reports.retention` de `@aurea/module-reports` con el mismo período (el
mismo número, por construcción, nunca una fórmula recalculada aparte); la frecuencia de visita y
las cohortes (agrupadas por el mes de la primera atención real, misma definición que
`reports.firstVisits`) usan el mismo `status = 'attended'` que ya usan todos los reportes de
`reports`; y los clientes en riesgo son, sin segunda definición, los que ya muestra la alerta de
inactividad de `RET-04` (`HU-070`).

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: "coincide con los reportes de clientes y
ventas" se interpretó como "misma definición de atención real en todos lados", no como que el
tablero también muestre cifras de ventas; una cohorte "vuelve" si tiene cualquier atención
después de su primera visita, sin ventana de tiempo propia.

**Con esta historia, los nueve requisitos de `RET` quedan construidos** (`RET-01` a `RET-09`,
`HU-069` a `HU-075`) — antes del 2026-12-05 estaba en cero. Siguiendo el orden que pidió el
usuario ("arranca con ret... para cuando terminemos ret"), lo que sigue son las tres piezas
sueltas que quedaron en pausa: `HU-005.1` (consumo del mes en el listado de centros), `INT-02`/
`04` (webhooks salientes e importación de datos) y `HU-005.4` (impersonación real en soporte).
Ninguna de las tres tiene bloqueo conocido. Ver `docs/historias/HU-075-tablero-de-retencion.md`.

---

**2026-12-05 · `HU-076` — consumo del mes en el listado de centros, cierra `HU-005.1`**

Primera de las tres piezas sueltas retomadas tras el cierre de `RET`. El listado de centros de
la consola (`listarCentros`) ahora trae, por cada fila, el mismo `usageWithLimits` que `billing`
ya calcula para la pantalla propia del negocio (`HU-016`): usuarios, sucursales, pacientes,
almacenamiento y mensajes del mes, con el tope del plan cuando lo tiene. Se llama una vez por
fila de la página (no una consulta cruzada agregada): el volumen de una pantalla paginada de
superadmin no justifica reimplementar la lógica de `billing` a mano.

**Supuesto elegido (regla 2 de `AGENTS.md`)**: la propia historia había dejado esto sin construir
porque el escenario no decía contra qué métrica medir "consumo" — mostrar las cinco que ya
calcula `billing.usage`, en vez de elegir una, es la opción que la propia historia ya había
planteado al anotar el pendiente, y evita inventar un recorte nuevo.

Verificado en el navegador (Playwright): columna nueva "Consumo del mes" en `/admin`, con las
cinco métricas por fila, usando `textoMetrica` (ya existente en el cliente de la suscripción
propia del negocio) para las etiquetas. Pruebas de integración (`apps/api/src/platform.test.ts`)
confirman que el número es idéntico al que devuelve `GET /v1/billing/usage` para ese mismo
negocio.

Siguen, sin bloqueo: `INT-02`/`04` (webhooks salientes e importación de datos) y `HU-005.4`
(impersonación real en soporte). Ver `docs/historias/HU-076-consumo-del-mes-en-centros.md`.

---

**2026-12-05 · `HU-077` — webhooks salientes, cierra `INT-02`**

Segunda de las tres piezas sueltas. Construye `INT-02` sobre el módulo `integrations`, que hasta
`HU-066` existía sin que nada real lo usara. No se inventó una segunda lista de eventos: una
suscripción (`integration.webhook_subscription`) pide uno o más `event_types`, que son
literalmente los mismos `type` que ya publica `events.outbox_event` en todo el sistema.

**El reparto es universal, no depende de los manejadores de negocio existentes.** El despachador
del trabajador (`apps/worker/src/dispatcher.ts`) tenía, hasta ahora, un solo manejador por tipo
de evento (`on(tipo, manejador)`). Se agregó `onEveryEvent(manejador)`: un punto de entrada que
se llama para **cualquier** evento del lote, con su propia clave de idempotencia
(`fanout:<índice>`, separada de `worker:<tipo>`) — así una suscripción a un tipo de evento sin
manejador de negocio (o con uno que todavía no existe) igual recibe su entrega, y el reparto no
interfiere con los reintentos de los manejadores existentes. `enqueueWebhookDeliveries` (en
`integrations`) es el único consumidor de ese punto de entrada hoy.

Entrega firmada con HMAC-SHA256 del cuerpo (header `X-Aurea-Signature`), mismo esquema que ya
usa `assertSignature` para los webhooks entrantes de este mismo módulo, aplicado en la dirección
contraria. Reintento con el mismo `backoffMs` que ya usan los adaptadores externos (hasta una
hora entre intentos); agotados 5 intentos, la entrega queda `failed`, no en un reintento
infinito. Todo queda en `integration.webhook_delivery`, inspeccionable por suscripción
(`GET .../subscriptions/:id/deliveries`).

**Bug encontrado y corregido en el camino, durante las propias pruebas de esta historia**: la
migración original declaraba `next_attempt_at NOT NULL`, pero una entrega que agota sus intentos
no tiene ningún próximo intento que programar (`null`, a propósito) — la primera corrida real
contra la base lo encontró enseguida (violación de la restricción). Se corrigió la columna a
nullable antes de que la migración llegara a commitearse. De paso, se encontró y corrigió un
segundo bug: el contador `failed` del reporte de despacho sumaba en **cada** reintento, no solo
cuando la entrega agotaba sus intentos de verdad — una prueba de integración que de verdad
reintentaba varias veces (en vez de simular un solo fallo) lo hizo evidente.

**Hallazgo más importante, y anterior a esta historia**: al correr `apps/worker` de punta a
punta contra la base de desarrollo (no solo mockeado, como hasta ahora) para probar el reparto
universal, apareció "permission denied for table inbox_event" — `aurea_platform` (el rol bajo el
que corre todo el despachador del outbox) nunca tuvo ningún permiso sobre `events.inbox_event`,
solo sobre `events.outbox_event`. Esto significa que **ningún** evento se había podido marcar
como recibido por **ningún** consumidor, en **ningún** módulo, nunca, en este ambiente — quinta
vez que aparece el mismo olvido ("rol de plataforma sin acceso a un esquema que necesita";
portal, payments, comms, comms de nuevo, y ahora `events`). Corregido con
`packages/db/migrations/0002-events-platform-grant.sql`. Verificado: el trabajador, antes
incapaz de despachar un solo evento, pasó a drenar el backlog acumulado de toda la sesión.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: el secreto de la suscripción se muestra siempre
(no es una credencial de acceso a AUREA, es lo que el negocio le da a su propio desarrollador);
sin edición ni rotación de una suscripción existente — se desactiva y se crea una nueva; un
fallo de entrega se reintenta igual sin importar el motivo (a diferencia de `isRetryable`, pensada
para errores estables de un proveedor externo conocido), porque el servidor del negocio puede
estar caído por cualquier causa transitoria.

Sigue, sin bloqueo: `INT-04` (importación de datos) y `HU-005.4` (impersonación real en soporte).
Ver `docs/historias/HU-077-webhooks-salientes.md`.

---

**2026-12-05 · `HU-078` — importación de clientes, cierra `INT-04`**

Tercera y última de las tres piezas sueltas retomadas tras el cierre de `RET`. Se eligió
clientes (`crm.patient`) como la entidad a importar — ver supuestos — con cabecera de columnas
por nombre (`fullName`, `document`, `email`, `phone`, `birthDate`), parseando un CSV mínimo
propio (comillas, comas dentro de un campo, comilla escapada) sin traer una librería para eso.

**La garantía central del requisito ("una importación con errores no deja datos parciales") se
logra validando todo antes de escribir una sola fila.** `buildImportPreview` es pura (sin base)
y usa exactamente `assertPatientInput` de `crm` — la misma regla que el alta manual, no una
paralela. `applyPatientImport` corre esa validación sobre el archivo completo primero; si una
sola fila falla, rechaza la importación entera (400) sin tocar la base. Si todas pasan, revisa
una sola vez el límite de clientes del plan para todo el lote (`assertCanAdd(..., "patients",
cantidad)`) e inserta todas las filas dentro de una única transacción.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: clientes es la entidad elegida (la que de
verdad bloquea operar sin ella, entre las candidatas razonables); la importación solo crea, no
actualiza ni concilia duplicados — mismo criterio que ya tiene el alta manual, que tampoco
bloquea por duplicados; una fila importada no dispara los eventos de una alta manual (es una
migración masiva, no un alta nueva una por una); sin historial de importaciones, porque el
criterio de aceptación no lo pide.

**Con esta historia, las tres piezas sueltas quedan resueltas** (`HU-076` consumo del mes,
`HU-077` webhooks salientes, `HU-078` importación). Sigue, sin bloqueo, la única historia
conocida que falta: `HU-005.4` (impersonación real en soporte). Ver
`docs/historias/HU-078-importacion-de-clientes.md`.

---

**2026-12-05 · `HU-079` — impersonación real en soporte, cierra `HU-005.4`**

Última historia conocida de las que quedaron pendientes. `abrirSoporte` dejó de ser solo una
bitácora de intención: ahora emite un token de sesión real para el administrador del centro, con
el mismo vencimiento que la sesión de soporte.

**Dos columnas nuevas en `iam.session`, ambas opcionales** (`support_session_id`,
`expires_at`): una sesión normal (login con contraseña) no las toca, vive sus 12 horas de
siempre. `sessionUser` —el único lugar por el que pasa **todo** pedido autenticado del
sistema— ahora también revisa `expires_at`, así "la sesión vence sola" (`HU-005.4`) se cumple en
ese único lugar, no en un reloj aparte que alguien podría olvidar mantener sincronizado. Cerrar
la sesión de soporte antes de tiempo (`cerrarSoporte`) revoca el token de inmediato, no espera a
que venza solo.

**El aviso ("el cliente ve un aviso de que hay una sesión abierta") es una consulta, no un
empuje.** `activeSupportSession` (de `audit`, ya existía sin usarse desde ningún lado) ahora
acepta preguntarse solo por `userId`, sin necesitar saber de antemano qué operador abrió la
sesión — así el propio administrador impersonado puede preguntar "¿tengo una sesión de soporte
abierta ahora?" con su propia sesión. Se agregó un banner real en la aplicación del negocio
(`apps/web`) que hace esa consulta cada 30 segundos y se muestra solo mientras hay una sesión
activa — verificado en el navegador con Playwright: aparece al abrir la sesión de soporte,
desaparece al cerrarla.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: el aviso es una consulta porque construir un
canal de notificación empujada sería una historia de infraestructura mucho más grande que lo que
pide `HU-005.4`; no hay ruta nueva para "emitir un token para cualquier usuario" —
`issueSupportSessionToken` solo se llama desde `abrirSoporte`, nunca se expone directo; el
vencimiento de la sesión de soporte y el del token son el mismo, no dos números para una sola
garantía.

**Con esta historia, no queda ninguna pieza pendiente conocida de las que el usuario había
pedido seguir tras el cierre de la épica `RET`.** Ver
`docs/historias/HU-079-impersonacion-real-en-soporte.md`.

---

**2026-12-05 · Hallazgo real: `cobertura-requisitos.md` tenía `IAM` mal marcado como completo**

El usuario preguntó directamente "¿qué nos falta?" y, revisando `IAM` a fondo (no solo leyendo
la fila ya escrita), se encontró que decía ✅ 14/14 por error. El código real no tiene:

- `IAM-08` (invitaciones por enlace de un solo uso — hoy el alta de un usuario nuevo es directa,
  alguien le pone la contraseña a mano).
- `IAM-09` (recuperación de contraseña por correo — si alguien se la olvida, no hay autoservicio).
- `IAM-11` (aprobaciones para acciones sensibles).
- `IAM-13` (credenciales de servicio con alcance y vencimiento para integraciones — distinto del
  secreto de los webhooks salientes de `HU-077`, que es para que AUREA avise a un tercero, no al
  revés).

`IAM-08` e `IAM-09` son `Must` según el análisis funcional. La fila quedó corregida a 🟡 10/14 en
`cobertura-requisitos.md`. El usuario pidió seguir con las cuatro, en este orden: `IAM-09`+`08`
juntas (comparten el mecanismo de enlace por correo), `IAM-13`, y `IAM-11` al final.

---

**2026-12-05 · `HU-080` — desactivar el segundo factor (TOTP)**

Encontrado en el camino de lo anterior: `IAM-03` tenía `enrollTotp` y `confirmTotp`, pero ninguna
forma de apagarlo una vez confirmado — una cuenta que lo activó para probarlo quedaba pidiendo el
código para siempre. Se agregó `disableTotp` (pone `confirmed = false`, no borra el secreto) y
`POST /v1/iam/mfa/disable`, autoservicio igual que los otros dos. Volver a activarlo después usa
el mismo `enrollTotp` de siempre.

**Hallazgo de paso**: `IAM-03` dice "TOTP obligatorio para perfiles administrativos", pero la
implementación real nunca forzó la inscripción por rol — el login solo exige el código a quien
**ya confirmó** un factor (`if (mfa?.confirmed)`). No hay ninguna pantalla que fuerce a un
administrador a inscribirse; de hecho no hay ninguna pantalla de TOTP en absoluto en `apps/web`.
Se usó esto para cumplir el pedido del usuario ("lo deshabilitamos ahora, lo agregamos después")
sin tocar esa brecha, que queda anotada, no corregida — forzar la inscripción real por rol es una
decisión de producto aparte (¿en el primer login? ¿con qué período de gracia?).

Sigue, sin bloqueo, el orden pedido: `IAM-09`+`08` (recuperación de contraseña e invitaciones),
`IAM-13` (credenciales de servicio), `IAM-11` (aprobaciones). Ver
`docs/historias/HU-080-desactivar-segundo-factor.md`.

---

**2026-12-06 · `HU-081` — invitaciones y recuperación de contraseña, cierra `IAM-08`/`IAM-09`**

Las dos comparten el mismo mecanismo (enlace de un solo uso por correo, con vencimiento), así
que se construyeron juntas sobre una sola tabla nueva (`iam.action_token`, con `kind` para
distinguir `invite` de `password_reset` — son el mismo mecanismo, no dos conceptos que
justifiquen dos tablas).

`inviteUser` deja al usuario nuevo en `invited` (el estado que `IAM-01` ya tenía en el esquema
desde el principio, sin usarse nunca hasta ahora); invitar de nuevo a alguien que sigue
`invited` invalida el enlace anterior y emite uno nuevo (reenvío); invitar a un correo que ya es
de un usuario activo se rechaza (409). `redeemInvite` valida el token, crea la credencial con la
contraseña elegida, y pasa a `active`.

`requestPasswordReset` busca un usuario activo con ese correo; si no lo encuentra, no hace nada
y **no falla** — misma respuesta (`{sent: true}`) para los dos casos, cumpliendo literalmente
"no revela si el correo existe" (`IAM-09`). `redeemPasswordReset` valida el token, cambia la
contraseña, y **revoca todas las sesiones abiertas de esa cuenta** — si alguien más tenía acceso
con la contraseña vieja, queda afuera de inmediato.

**Decisión de arquitectura real, encontrada al diseñar esta historia, no solo una elección de
estilo**: `iam` no puede depender de `comms` para mandar el correo, porque `comms` ya depende de
`iam` (sería circular). La solución: `inviteUser`/`requestPasswordReset` publican un evento de
dominio (`iam.user.invited` / `iam.password_reset.requested`) con el enlace ya armado —token
incluido, en texto plano, pero no más sensible que lo que ya guarda `comms.message.body` para
cualquier plantilla renderizada— y dos manejadores nuevos en `apps/worker/src/handlers.ts` (el
mismo archivo que ya tenía un manejador trivial sin efecto para `iam.user.created`) lo mandan de
verdad con `getMessagePort().send(...)` de `comms` — **no** `enqueueMessage`, porque ese
mecanismo es para pacientes (consentimiento, cuenta corriente, plantillas de negocio); estos
correos son a personal propio, un concepto distinto.

**Supuestos elegidos (regla 2 de `AGENTS.md`)**: vencimiento de 7 días para la invitación (puede
esperar a que la persona revise su correo) y 1 hora para la recuperación ("vencimiento corto" de
`IAM-09`, interpretado como horas, no días); la recuperación solo funciona sobre un usuario
`active` — alguien `invited` nunca tuvo contraseña que recuperar, el camino correcto para esa
persona es reenviarle la invitación.

Sigue, sin bloqueo, el orden pedido: `IAM-13` (credenciales de servicio), `IAM-11` (aprobaciones,
al final, por ser la de mayor alcance). Ver
`docs/historias/HU-081-invitaciones-y-recuperacion-de-contrasena.md`.

---

**2026-12-06 · `HU-082` — credenciales de servicio, cierra `IAM-13`**

Tercera de las cuatro piezas. Es la contraparte de entrada de `HU-077` (webhooks salientes): ahí
AUREA llama hacia afuera con un secreto propio; acá un tercero llama hacia AUREA con una
credencial propia, con alcance y vencimiento, revocable.

**Decisión central: el alcance no es un sistema nuevo.** `scope` es una lista de los mismos
permisos que ya usan los roles (`PERMISSIONS` en `domain/iam.ts`), validada con la misma
`assertKnownPermission` que ya protegía a `requirePermission` de declarar un permiso inexistente.
Esto significa que `requirePermission` — el middleware que usan **todos** los módulos de
negocio, no solo `iam` — ahora prueba dos caminos con el mismo `Bearer`: sesión real (como
siempre) o credencial de servicio vigente con el permiso en su alcance. Ninguna ruta de ningún
otro módulo tuvo que cambiar para quedar alcanzable por una credencial — el punto único de
entrada (regla 3 de `AGENTS.md`, "una sola puerta por módulo") pagó acá: hubo un solo lugar para
tocar.

El vencimiento es obligatorio (el requisito dice "con alcance _y_ vencimiento", no se aceptó un
valor por defecto silencioso). Una credencial no puede incluir en su propio alcance el permiso
que administra credenciales (`iam.service_credential.write`) — si pudiera, una credencial
filtrada se otorgaría a sí misma más poder del que se le dio; se rechaza al crearla, con prueba
dedicada.

Sigue, sin bloqueo, `IAM-11` (aprobaciones para acciones sensibles) — la última de las cuatro, y
la de mayor alcance, como estaba previsto. Ver
`docs/historias/HU-082-credenciales-de-servicio.md`.

---

**2026-12-06 · `HU-083` — aprobaciones para acciones sensibles, cierra `IAM-11` (parcial)**

Última de las cuatro piezas que encontró la revisión de `IAM`. El requisito da ejemplos
("eliminar movimientos, otorgar descuentos sobre el tope, acceder a datos clínicos sin relación
asistencial") pero dice "pueden requerir" — no es una lista cerrada, y qué acción concreta de qué
módulo lo exige no está decidido. Se construyó el **mecanismo genérico**
(`iam.approval_request`: pedir, decidir — quien pide no puede decidir su propio pedido—, consumir
de un solo uso) y se dejó **sin conectar a ninguna acción real** — eso es trabajo aparte, no
resuelto acá, anotado como supuesto en
`docs/historias/HU-083-aprobaciones-para-acciones-sensibles.md`.

**Esto importa para el porcentaje real de avance**: `cobertura-requisitos.md` marca `IAM-11` como
parcial (🟡), no como hecho — el mecanismo está probado y funciona, pero mientras ningún módulo lo
llame antes de ejecutar algo, en los hechos nada queda pendiente de aprobación en el sistema. La
próxima vez que se toque `finance`, `sales` o `records`, vale la pena revisar si alguna de sus
acciones sensibles debería pedir aprobación con este mecanismo (`consumeApproval`, exportado por
`@aurea/module-iam`) antes de ejecutarse — no hace falta inventar nada nuevo, solo llamarlo.

Con esto terminan, sin bloqueo, las cuatro piezas que se habían encontrado sin construir en
`IAM` (`IAM-08`/`09`/`11`/`13`). Ver
`docs/historias/HU-083-aprobaciones-para-acciones-sensibles.md`.

---

## Auditoría de cobertura real (2026-12-06) — lo que no estaba anotado todavía

El usuario pidió una auditoría de los 23 módulos contra el código real (no contra lo que decía
cada historia), después de notar que el patrón de sobre-estimación ya se había repetido varias
veces. Resultado completo en `docs/cobertura-requisitos.md`. Lo de abajo es solo lo que **no**
tenía ya una entrada en este archivo — varios de los huecos encontrados (lotes de inventario,
tope de descuento por rol, cierre de período, conciliación de medios de pago, costos de
catálogo, unificación de duplicados de clientes) ya estaban documentados arriba y no se repiten.

**✅ 2026-12-07 · `RT-11`: el núcleo no es agnóstico de rubro, habla "paciente" hardcodeado**
**Resuelto por decisión de producto, no por código** (`ADR-013`, confirmado explícitamente por el
usuario): AUREA se vende solo para estética por ahora, así que el núcleo agnóstico de rubro no es
un objetivo activo. No se refactoriza. Revisar esta decisión el día que se venda un segundo rubro
— antes de escribir la primera línea de ese pack, no después.

El requisito exige que `packages/modules/*` no tenga la palabra "paciente" en el núcleo — debería
decir `party` y mostrarse como "paciente" solo a través del diccionario de terminología de `org`.
En los hechos, `patient`/`paciente` está hardcodeado en `crm` (el dominio se llama `patient.ts`,
no `party.ts`), y en columnas `patient_id` de `documents`, `payments`, `finance`, `iam`,
`copilot`, `comms`, `engagement` y hasta en el catálogo de métricas de `platform`. El diccionario
de terminología existe y funciona, pero nadie lo usa.
→ Lo destraba: es un refactor grande y riesgoso (toca columnas y nombres en ~8 módulos). No se
decide solo — antes de tocar nada hay que decidir si vale la pena ahora o se pospone, dado el
costo de probabilidad de romper algo que ya funciona en producción de test.

**2026-12-06 · `RT-14`: los datos de salud no se cifran a nivel aplicación**
El control de acceso (relación asistencial + motivo de excepción + auditoría) está bien
construido en `records`. Pero el contenido clínico (`records.record.content`) es `jsonb` plano,
sin cifrado de campo. La única función de cifrado del repo es para credenciales de Mercado Pago
(`payments/src/application/credential-encryption.ts`), no para datos de salud.
→ Lo destraba: decisión de qué cifrar y con qué clave/rotación — no es solo "llamar una función
que ya existe", hay que diseñarlo.

**2026-12-06 · `ORG-03`/`ORG-08`/`ORG-09`: tablas creadas, cero código que las use**
`app.branch_hours`, `app.holiday`, `app.branch_group` y `app.sequence` existen en la migración de
`org` desde el principio, pero ningún endpoint ni función de aplicación las usa. El horario y los
feriados sí se resolvieron, pero en `scheduling` con sus propias tablas nuevas (`HU-027`) — las de
`org` quedaron huérfanas. La numeración sin huecos (`ORG-09`) no tiene ningún código que lea o
escriba `app.sequence`; lo único que existe con ese nombre es un formateador de texto sin
concurrencia real.
→ Lo destraba: `ORG-08` y `ORG-09` son historias chicas y bien acotadas. `ORG-03` probablemente
se resuelve señalando que ya está en `scheduling`, no duplicando en `org` — decisión de diseño
menor, no bloqueante.

**2026-12-06 · `ORG-10`: no hay vista consolidada multi-sucursal**
No implementado, cero código.

**2026-12-06 · `AUD-01`/`AUD-03`: el registro con valor anterior/posterior no se usa para nada de negocio**
La función `record()` de `audit` (la que guarda antes/después) solo se llama para sesiones de
soporte. Ningún módulo de negocio (catálogo/precios, `iam`/permisos, `crm`/consentimientos) la
llama. El criterio de aceptación de `AUD-03` ("un cambio de precio muestra el valor anterior, el
nuevo, quién y cuándo") no tiene ninguna fuente de datos hoy.
→ Lo destraba: cablear `record()` desde los módulos de negocio que cambian estos tres campos.
No es una pieza nueva, es conectar lo que ya existe — similar al caso ya resuelto de
`recordAccess`.

**2026-12-06 · `AUD-06`/`AUD-08`: integridad encadenada y exportación de auditoría no existen**
Cero código para ninguno de los dos.

**2026-12-06 · `IAM-14`: los eventos de login/logout se publican pero nadie los consume**
`iam` publica `iam.login.failed` y `iam.user.logged_in` al outbox, pero `apps/worker/src/index.ts`
no tiene ningún handler para esos eventos — quedan "omitidos" sin generar ningún registro
consultable. Hoy no se puede responder "quién inició/cerró sesión y cuándo" ni "qué intentos
fallidos hubo", que es justo la aceptación de `IAM-14`.
→ Lo destraba: agregar el handler en el worker que llame `recordAccess` (o `record`) con estos
eventos — mecanismo ya existe, falta conectarlo, mismo patrón que `AUD-01`/`03` arriba.

**2026-12-06 · `CLI-08`/`CLI-09`/`CLI-12`: cartera comercial, timeline y exportación no existen**
`CLI-08` (responsable comercial con reasignación individual/masiva), `CLI-09` (timeline de
actividad unificado) y `CLI-12` (exportación filtrada con registro de acceso) no tienen ningún
código en `crm`. (`CLI-11`, importación, ya se resolvió en `integrations`/`HU-078` — no es
discrepancia, ver `cobertura-requisitos.md`.)

**2026-12-06 · `CLI-17`: la anonimización no existe, solo la baja lógica**
`changePatientStatus()` cambia el estado del cliente, pero no hay ningún código que anonimice sus
datos personales ante un pedido de supresión.

**2026-12-06 · `COM-03`: no hay motor de automatizaciones configurable por el negocio**
El requisito pide reglas (evento + condición + acción) que el negocio pueda activar/desactivar sin
tocar código. Lo construido son automatismos fijos y hardcodeados (recordatorio de turno y su
cancelación, `HU-055`) — no hay tabla ni código de reglas configurables, y no hay ningún on/off
por automatización.

**2026-12-06 · `REP`: faltan 4 reportes completos y otros 4 están parciales**
`REP-07` (producción por profesional), `REP-09` (rentabilidad por medio de pago, con costo
financiero — la propia historia `HU-015` documenta la decisión de no construirlo), `REP-11`
(reportes de inventario) y `REP-12` (constructor de reportes configurable) no existen. Parciales:
`REP-02` (solo 3 de 11 reportes aceptan filtro de sucursal), `REP-06` (ventas sin asesor/origen/
presupuestos), `REP-08` (rentabilidad sin agrupar por servicio ni sucursal) y `REP-10` (clientes
sin cohortes, riesgo ni ranking). Además, `occupancyRate()` (para `REP-05`) está escrita y
probada pero nunca se llama desde ningún caso de uso — mismo patrón de "pieza construida, nunca
conectada" que ya se vio en `audit.recordAccess` antes de resolverse.
→ Nota: hay una entrada vieja (2026-11-26, sección "Deuda técnica de reportes") que dice "REP-09
pide exportar a PDF/Excel" — esa numeración no coincide con el `REP-09` del análisis funcional
actual (rentabilidad por medio de pago). Puede ser que el documento fuente haya cambiado la
numeración en algún momento, o que esa entrada vieja esté mal referenciada. No se intentó
reconciliar — señalado para quien lo escriba en limpio.

**2026-12-06 · `PLT-09`: no hay reporte de uso y métricas por negocio**
Lo único que existe es un resumen agregado para el superadmin (cuántos tenants, MRR estimado), no
un reporte de consumo por negocio y período (usuarios activos, almacenamiento, envíos, consultas
de copiloto, errores). No estaba anotado en ningún lado, ni siquiera como pendiente.

**✅ 2026-12-07 · `CAT`: el módulo no tiene historia propia, viola la regla 12 de `AGENTS.md`**
**Resuelto (`HU-094`)**: historia retroactiva escrita, documenta lo que ya existe
(`createService`/`setPrice`/`priceFor`/`listServices`/`createPackage`). No se decidió construir
el resto (`CAT-02`/`08`/`09`/`10`) — queda como estaba, cada uno necesita su propia historia si se
decide hacerlo.

Catálogo y precios nunca tuvo una `HU-###` escrita — `docs/historias/indice.md` lo lista como
épica "sin desglosar todavía". Lo que funciona (servicios, precio con vigencia) se construyó sin
pasar por el proceso de historia. `CAT-02` (productos vendibles), `CAT-08` (reglas impositivas),
`CAT-09` (disponibilidad por sucursal como concepto propio) y `CAT-10` (categorías con permisos y
reportes) no tienen código — `CAT-06`/`CAT-07` ya estaban anotados como deuda más arriba.
→ Lo destraba: escribir la historia retroactiva de lo que ya existe (regla 12: "vale también para
funcionalidad ya construida, la deuda se paga escribiéndola") y después decidir si el resto se
construye.

**2026-12-06 · `PLN`: el módulo completo (10 requisitos) nunca se construyó**
`packages/modules/plans` es un scaffold vacío desde el principio — cero migración, cero código,
cero prueba. `cobertura-requisitos.md` lo marcaba ✅ 10/10 por error: la descripción que tenía
("plan, topes, consumo...") es en realidad sobre el cupo de la suscripción SaaS del negocio
(`PLT-05`/`billing`), un módulo totalmente distinto que comparte palabras pero no el requisito.
Nadie notó la confusión hasta esta auditoría — mismo tipo de error que ya pasó con `RET`/
`retention` y `CMS`/contenido.
→ Lo destraba: es una épica nueva (catálogo de planes prepagos de sesiones del cliente, alta,
saldo derivado de movimientos, consumo vinculado a turno y profesional, vencimiento,
transferencia, congelamiento, excepción de consumo sin saldo). Necesita historia propia antes de
tocar código, regla 12.

**2026-12-06 · `VTA-04`: el mecanismo propio de aprobación es más débil que lo que pide el requisito**
Además del tope por negocio (ya anotado el 2026-11-25), se encontró que `authorizeQuote()` no
registra quién autorizó en ningún lugar consultable (ni en la fila, ni en el evento de dominio, ni
en `audit.log`), y que quien carga el descuento puede autorizarlo él mismo — la prueba de
aceptación usa literalmente el mismo usuario para las dos acciones, con el comentario propio del
código "lo autoriza quien lo aplica". El criterio de aceptación de `VTA-04` ("la aprobación queda
auditada con usuario y fecha") no se cumple.
→ Relevante para la decisión de diseño de `IAM-11` en curso con el usuario: si se conecta
`sales` al mecanismo genérico de aprobación, esto se resuelve solo.

**2026-12-06 · `DOC-04` no tiene prueba automatizada**
La comparación antes/después funciona en pantalla (`apps/web/src/componentes/Galeria.tsx`) pero no
hay ninguna prueba unitaria ni e2e que la cubra. Riesgo de regresión silenciosa.

**2026-12-06 · `AGE-15`: políticas de cancelación no existen**
Plazo mínimo, seña y penalidad configurables por negocio y por oferta — cero código, cero
historia. Lo que existe (`payments/deposit-policy.ts`, `COB-03`) es solo un monto fijo de seña,
sin plazo mínimo ni penalidad.

**2026-12-06 · `POR-01`: sustitución de diseño no aclarada en `cobertura-requisitos.md`**
El requisito pide "por invitación o registro, con recuperación de contraseña propia"; lo
construido es solo enlace mágico sin contraseña (decisión documentada en `HU-021`, razonable,
pero la tabla de cobertura no la señalaba). No es una funcionalidad faltante, es una nota de
honestidad sobre lo que dice la tabla.

**2026-12-06 · `CPL-08` no mencionado por `cobertura-requisitos.md` y sin prueba de inyección**
La tabla solo lista `CPL-01` a `CPL-07` como faltantes; `CPL-08` (resistencia a inyección) tampoco
está construido de forma deliberada (la protección que existe es un efecto colateral de qué
intents hay, no una política explícita) y no tiene ningún conjunto de pruebas adversariales.

---

## Construcción de lo encontrado en la auditoría (2026-12-06, bloque "acotado")

**✅ 2026-12-06 · `HU-084`/`HU-085` — `AUD-01`, `AUD-03`, `RT-08`, `IAM-14` resueltos**
`audit.record()` ya existía pero solo se usaba para sesiones de soporte. Ahora `catalog.setPrice`
y `crm.setConsent` lo llaman dentro de su propia transacción (`HU-084`); `iam.assignRole`,
`iam.user.logged_in` e `iam.login.failed` se auditan desde `apps/worker` consumiendo los eventos
que `iam` ya publicaba (`HU-085`), porque `audit` depende de `iam` y no al revés puede ser.
Se puede reconstruir la historia de un precio, un permiso, un consentimiento y un login/intento
fallido — exactamente los ejemplos de `RT-08`. Ver `docs/historias/HU-084-*.md` y `HU-085-*.md`.

**2026-12-06 · `pnpm lint` falla contra Markdown en ~20 historias viejas, sin relación con nada de esto**
Encontrado al correr `pnpm verify` después de `HU-084`/`085`: el formateador de Biome reescribiría
tablas y énfasis (`*texto*` → `_texto_`, alineación de columnas) en historias como `HU-002`,
`HU-027`, `HU-029`, `HU-030` y otras. Verificado que **ya fallaba antes de esta sesión** (contra
el commit previo a la auditoría de cobertura, `79bdd16`): no lo causó ningún trabajo de hoy.
→ Lo destraba: correr `pnpm biome check --write docs/historias/` en una pasada propia, sin
mezclarla con ninguna historia de funcionalidad (regla 1 de `AGENTS.md`) — es un cambio
transversal de formato, no de contenido.

**✅ 2026-12-06 · `HU-086` — `ORG-09` resuelto, y de paso el número de recibo (ver arriba, 2026-11-25)**
`org.nextSequenceValue`: un solo `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` por sucursal y
clave, con el lock de fila como garantía de que dos pedidos concurrentes nunca repiten número.
`finance.nextReceiptNumber` ya no cuenta filas (`count(*) + 1`, la entrada de arriba) — usa esta
secuencia real. `ORG-08` (agrupación de sucursales) sigue sin resolver: necesita cambiar la
resolución de permisos de `iam`, no solo agregar código, y además falta la tabla de membresía
sucursal↔grupo (la migración solo tiene el grupo, no quién pertenece a él) — se encara con más
cuidado, no en este bloque. Ver `docs/historias/HU-086-numeraciones-sin-huecos.md`.

**2026-12-06 · `DOC-04` (comparación antes/después) se salta de este bloque, no se olvida**
Estaba en la lista de "acotado, sin decisión pendiente" (agregar la prueba automatizada que
falta, la función ya existe). Al revisar cómo probarlo: el proyecto no tiene ninguna
infraestructura de pruebas de componentes de `apps/web` (sin `vitest`/`@testing-library` para
React, solo el circuito completo de `tools/e2e/circuito.mjs` contra servidores corriendo con datos
sembrados). Montar esa infraestructura para un solo componente sería la abstracción prematura que
`AGENTS.md` pide evitar — no hay un segundo caso de uso todavía que la justifique.
→ Lo destraba: agregar un paso al circuito de `tools/e2e/circuito.mjs` (requiere API y web
corriendo, datos sembrados con fotos) — encararlo junto con `HU-048` o en una sesión con los
servidores ya levantados, no de paso en este bloque de auditoría.

**✅ 2026-12-06 · `HU-087` — `CLI-08` resuelto (cartera y responsable comercial)**
El alcance `"cartera"` ya estaba declarado desde el principio en `crm.patient.read`/`write` (y
también en varios permisos de `sales`, `documents`, `engagement`, `copilot`) y `authorize()` ya
lo resolvía — pero nada lo hacía cumplir: ningún repositorio filtraba por responsable. Ahora
`crm.patient` sí: columna `owner_user_id` (migración `0053`), `searchPatients`/`getPatient`
restringen cuando el alcance efectivo de la petición es `"cartera"`, y `assignOwner`/
`assignOwnerBulk` reasignan (individual y masiva), auditado con `record()`.
`AuthedRequest` ganó `iamEffectiveScope` para que un handler pueda leer el alcance resuelto sin
tener que fijarse en el header de respuesta — útil para cualquier otro módulo que quiera lo mismo.

**2026-12-06 · El mismo hueco de `"cartera"` sin filtrar sigue en `sales`, `documents`, `engagement`, `copilot`**
`HU-087` resolvió solo `crm.patient`, que es lo que pide `CLI-08` literalmente. Los permisos
`sales.quote.create`, `sales.quote.convert`, `sales.sale.cancel`,
`documents.document.read`/`write`, varios de `engagement` y `copilot.ask` también declaran
`scope: "cartera"` sin que ningún repositorio lo filtre — hoy equivale, en los hechos, a acceso
de todo el negocio para cualquiera con ese permiso, sea cual sea el rol. No es parte de ningún
requisito del análisis funcional que ya se haya marcado como resuelto (no hay un `XXX-NN`
pendiente por esto), pero es una brecha de seguridad real si alguna vez se asignó un rol pensando
que "cartera" ya restringía.
→ Lo destraba: repetir el patrón de `HU-087` (ahora que `iamEffectiveScope` existe) en cada
módulo, cuando se decida encararlo — no es trabajo chico, son cuatro módulos.

**✅ 2026-12-06 · `HU-088` — `CLI-12` resuelto (exportación filtrada de clientes)**
`GET /v1/crm/patients?format=csv` reutiliza `reports.toCsv` (ahora exportado desde
`@aurea/module-reports`, antes solo de uso interno) con el mismo patrón que ya existía para
`REP-03`: mismo filtro, mismo listado, otro formato, con `recordAccess` del filtro usado. Respeta
el alcance de cartera de `HU-087` porque reutiliza la misma `searchPatients`.

**✅ 2026-12-06 · `HU-089` — `CLI-17` resuelto (anonimización ante pedido de supresión)**
`anonymizePatient` pone en `NULL` los campos personales de `crm.patient` (documento en `NULL`,
no en un valor fijo, para no chocar con `patient_document_unique` si se anonimiza más de un
cliente) sin tocar ninguna otra tabla — la historia económica queda intacta porque nada más
referencia esos campos, solo el `id`. La bitácora registra que pasó (`anonymized_at`), nunca los
valores borrados.

**✅ 2026-12-06 · `HU-090` — `PLT-09` parcial (uso y métricas por negocio, por período)**
`platform.usageReport` combina `audit.countDistinctActors` (usuarios activos = quién inició
sesión en el período, dato que existe desde `HU-085`), `comms.countMessagesSent`,
`copilot.countQueries` y `billing.usage` (almacenamiento, que sigue siendo una foto del momento).
`GET /v1/platform/tenants/:id/usage?from=&to=`, gateada por `requireOperator`.

**2026-12-06 · "Errores" de `PLT-09` no se construyó — no hay dónde contarlos**
No existe ningún registro de errores por negocio en todo el proyecto: ni una tabla, ni un log
estructurado por tenant. Qué cuenta como "error" (¿un 5xx?, ¿un `DomainError`?, ¿una excepción no
capturada?) es una decisión de producto, no algo que se pueda inventar conectando algo que ya
existe.
→ Lo destraba: decidir la definición y, recién ahí, construir el mecanismo de registro — es
trabajo nuevo, no una conexión.

**2026-12-06 · Varias pruebas pre-existentes intermitentes, no causadas por nada de hoy**
`apps/api/src/copilot.test.ts > copiloto: más intenciones (HU-050) > responde la agenda de
mañana, no la de hoy` falló al correr la suite completa después de `HU-090`. Verificado contra
`main` antes de ese bloque (`33208b8`, sin ninguno de los cambios de ese día): falla igual. Crea un
turno a `Date.now() + 25 horas` esperando que caiga en "mañana" para el copiloto — probablemente
sensible a la hora del día en que corre la prueba (zona horaria o límite de "mañana" calculado
distinto al de la prueba).

Al verificar `HU-091` aparecieron tres más, en `apps/api/src/reports.test.ts`: "la rentabilidad
de la sesión descuenta el costo de los insumos consumidos", "una sesión atendida sin insumos
consumidos tiene costo cero, no un error" y "la agenda detallada lista cada turno del período, de
cualquier estado". Mismo chequeo: fallan igual contra `43887ec` (antes de `HU-091`), así que
tampoco las causó nada de hoy. Mismo patrón sospechado: dependen de `Date.now()`/"hoy" para armar
turnos de prueba, sensible a la hora real de la corrida.

No se investigó a fondo ninguna, no se tocaron.
→ Lo destraba: revisar cómo cada prueba calcula sus fechas de turno contra `Date.now()`, y si
conviene fijar una fecha en vez de depender de la hora real de la corrida — probablemente la
misma causa de fondo en las cuatro.

**✅ 2026-12-06 · `HU-092` — `COM-03` resuelto (automatizaciones por evento), último de este bloque**
`comms.automation_rule`: evento, condición simple (un campo del payload = un valor, opcional) y
acción (plantilla + canal), activable. `runAutomations` se reparte vía `onEveryEvent`, el mismo
mecanismo que ya usaba `INT-02` para los webhooks salientes — ningún código nuevo de
idempotencia, el despachador ya la da por el índice del manejador. "Activarla no dispara
retroactivamente" queda satisfecho por construcción: el despachador solo mira eventos nuevos.
Con esto se cierra el bloque "acotado" completo de la auditoría del 2026-12-06 (`HU-084` a
`HU-092`, nueve historias). Quedan de esa auditoría, todavía sin encarar y cada una con su propia
nota más arriba en este archivo: `CLI-09` (timeline, riesgo arquitectónico), `RT-11`, `RT-14`,
`CAT` (sin historia propia), `PLN` (épica nueva), `ORG-08` (necesita tocar la resolución de
permisos de `iam`), y el hueco de `"cartera"` sin filtrar — ver la corrección de abajo, la lista
real es más larga de lo que se dijo acá.

**✅ 2026-12-06 · `HU-093` — alcance `"cartera"` real en `sales` y `documents`; corrección de la lista completa**
La entrada de arriba (2026-12-06, "El mismo hueco...") decía "cuatro módulos" — una revisión
exhaustiva del catálogo completo encontró **14 permisos con `scope: "cartera"` en 9 módulos**,
no 4:

- **Resueltos**: `crm.patient.read`/`write` (`HU-087`), `sales.quote.create`/`convert`,
  `sales.sale.cancel`, `documents.document.read`/`write`/`delete` (`HU-093`, esta entrada).
- **Sin resolver, mismo patrón aplicable (por `patientId`)**: `scheduling.appointment.write`,
  `records.record.write`/`sign`/`amend`/`read`, `comms.message.send`, `portal.token.write`,
  `finance.account.read`.
- **Sin resolver, no aplicable sin decidir qué significa "cartera" ahí**:
  `engagement.segment.read`/`write`, `engagement.follow_up.read`/`write`,
  `engagement.campaign.read`/`write`, `engagement.loyalty.read`/`write`,
  `engagement.membership.read`/`write`, `engagement.survey.read`/`write`,
  `engagement.dashboard.read`, `copilot.ask` — ninguna de estas acciones es sobre un único
  cliente (una campaña toca un segmento, el copiloto responde preguntas agregadas).

En `documents`, la restricción solo aplica cuando `owner_type = 'patient'` — un documento de
`record`/`appointment`/`sale`/`supplier`/`tenant` no tiene cliente al que anclarla.
→ Lo destraba para el segundo grupo: repetir el patrón de `HU-087`/`HU-093` módulo por módulo.
Para el tercer grupo, decidir primero qué es "cartera" para una acción que no es sobre un
cliente — no se inventa, queda pendiente de esa decisión.

---

**✅ 2026-12-07 · `HU-095` — alcance `"cartera"` real en `scheduling`, `records`, `comms`, `portal` y `finance`: cierra el segundo grupo de `HU-093`**
Los 5 permisos que la entrada de arriba dejó "sin resolver, mismo patrón aplicable" quedan
resueltos, mismo patrón que `HU-087`/`HU-093` (`assertPatientInCartera` antes de escribir o leer,
`restrictToOwner` solo cuando `iamEffectiveScope === "cartera"`):

- `scheduling.appointment.write`: `createAppointment`, `createAppointmentSeries`, `joinWaitlist`
  (reciben `patientId` directo); `changeAppointmentStatus`, `rescheduleAppointment`,
  `cancelWaitlistEntry` (suman `patient_id` a su `SELECT` antes de escribir, no lo traían);
  `cancelSeries` hereda el chequeo de `changeAppointmentStatus`, que llama por cada ocurrencia.
- `records.record.write`/`sign`/`amend`/`read`: `startRecord` (directo); `saveDraft`,
  `signRecord` (suman `patient_id` a su `SELECT ... FOR UPDATE`, no lo traían); `amendRecord`,
  `openRecord` (ya lo traían); `recordHistory` (no tenía ningún chequeo de existencia, ahora
  resuelve `patient_id` con una consulta a `records.record` antes de devolver el historial);
  `accessTrail` (directo). También la ruta `GET /v1/records/patients/:id/records` (consulta en
  línea, no tenía función propia).
- `comms.message.send`: `enqueueMessage` (directo, cubre encolar y responder un hilo);
  `scheduleAppointmentReminder` (ya resolvía `patient_id` del turno, se lo pasa a
  `enqueueMessage`). `dispatchDue` queda fuera — no decide sobre un `patientId` puntual, solo
  envía lo que ya fue encolado y restringido al encolar.
- `portal.token.write`: `issueToken` (directo); `revokeToken` (suma `patient_id` a su `SELECT`
  previo al `UPDATE`, no lo traía).
- `finance.account.read`: `accountStatement` (directo, único uso del permiso).

**Encontrado y corregido en el camino, dos casos de "revisar después de escribir" (`portal`,
`scheduling`)**: tanto `revokeToken` como `cancelWaitlistEntry` hacían el `UPDATE` primero y
recién después chequeaban si existía la fila — con el chequeo de cartera agregado _después_ del
`UPDATE` hubieran revocado/cancelado la fila de un cliente ajeno antes de rechazar la respuesta.
Se reordenó: primero `SELECT` para resolver el dueño y validar cartera, recién después el
`UPDATE`. Ninguna de las dos llegó a producción de test con el orden incorrecto — se encontró
escribiendo el código, no en una prueba que fallara.

**De paso**: tres pruebas de `scheduling.test.ts` ya existentes declaraban roles con
`scope: "cartera"` para probar _otra cosa_ (sobrecupo, excepción de servicio) sobre el paciente
de prueba del archivo, que no era suyo — nunca fallaban porque el alcance no se hacía cumplir.
Con `HU-095` sí se hace cumplir, así que esas pruebas necesitaron asignar el paciente como propio
del usuario de prueba antes de ejercitar lo que en realidad querían probar. No es un cambio de
alcance de esta historia, es destrabar pruebas que quedaron escritas sobre un supuesto que ya no
es cierto.

`engagement`/`copilot` (el tercer grupo de `HU-093`) siguen sin resolver — decidir primero qué es
"cartera" para una acción que no es sobre un único cliente. `dispatchDue` queda igual, ver arriba.

**✅ 2026-12-07 · `RT-14` (`HU-096`) — cifrado de campo del contenido clínico**
Generalizado el cifrado de `payments/credential-encryption.ts` (AES-256-GCM) en
`packages/kernel/src/field-encryption.ts`, recibiendo el nombre de la variable de entorno como
parámetro en vez de tenerlo hardcodeado — así no acopla `kernel` a ningún nombre de negocio.
Nueva variable `RECORDS_ENCRYPTION_KEY`, propia y distinta de `CREDENTIALS_ENCRYPTION_KEY`.

`records.record.content` y `records.record_version.content` pasan de `jsonb` a `text` cifrado,
en dos migraciones (`0064` agrega una columna nueva nullable, `0065` verifica que no quede ninguna
fila sin cifrar y recién ahí borra la vieja y renombra) con un script de backfill en el medio
(`tools/db/cifrar-fichas-clinicas.mjs`, idempotente). No fue solo teórico: el entorno de
desarrollo ya tenía 339 fichas y 349 versiones de prueba, y el backfill tuvo que correr contra
eso de verdad. Al firmar o enmendar, `record_version` copia el mismo texto cifrado de `record` en
vez de cifrar una segunda vez. `retention.exportPatient` descifra antes de devolver el export.

Decisión explícita del usuario: clave simple, sin versionado/rotación por ahora ("arrancamos con
la simple"). `decryptField` no asume ningún prefijo en el valor guardado, así que agregar
versionado después no exige re-cifrar lo que ya existe. Rotación y el refactor de `payments` para
reusar esta primitiva quedan fuera de alcance, ver la historia.

**Encontrado de paso, sin relación con esta historia, no documentado hasta ahora**: tres pruebas
fallan de forma intermitente según la hora/fecha real en que se corren, no por nada de esta
historia (confirmado corriéndolas sobre `main` limpio, antes de estos cambios):
`scheduling.test.ts` → "con alcance de cartera, no puede agendar..." (`HU-095`),
`platform.test.ts` → "trae el consumo del mes..." (`HU-076`), `copilot.test.ts` → "responde la
agenda de mañana, no la de hoy". Las tres dependen del reloj real del entorno (mes en curso, "hoy"
vs. "mañana") en vez de fijar una fecha de referencia. No se tocan en esta historia — quedan
anotadas para quien las escribió o las retome.

**✅ 2026-12-07 · `HU-097` — alcance "cartera" real en `engagement` (retención y fidelización)**
`HU-093` dejó `engagement` (y `copilot`) afuera: "decidir primero qué es 'cartera' para una acción
que no es sobre un único cliente". Resuelto módulo por módulo (ver la historia para el detalle
completo de la decisión): `follow-up` (seguimientos y las tres alertas), `loyalty` (aplicar una
regla, saldo, movimientos), `membership` (estado, recálculo, historial) y `survey` (ver/responder
una encuesta) restringen por `patientId` igual que el resto de los módulos desde `HU-087`;
`segment.segmentMembers` filtra la lista y el conteo por `owner_user_id` (precedente:
`crm.searchPatients`); el tablero de retención (`RET-09`) hereda el mismo filtro solo para la
lista de "en riesgo", el resto de sus cifras (recurrencia, frecuencia, cohortes) siguen siendo del
negocio completo. `campaign` queda sin tocar: una campaña apunta a un segmento completo, no a un
cliente — mismo motivo que excluyó `comms.dispatchDue` en `HU-095`. Definiciones compartidas
(reglas de puntos, niveles de membresía, segmentos como concepto) y agregados (resultados de
encuestas, conteo de segmentos) tampoco cambian con ningún alcance, por diseño.

`copilot` sigue sin resolver, mismo motivo que `HU-093`/`HU-095`.

**📝 2026-12-07 · `HU-098` escrita — `PLN` sigue sin código, ahora tiene historia aprobada**
`packages/modules/plans` sigue siendo el scaffold vacío de siempre: esta entrada **no** cierra el
hallazgo del 2026-12-06 ("el módulo completo nunca se construyó"), solo cumple el primer paso de
la regla 12 (`AGENTS.md`): historia antes que código. `HU-098` cubre los 7 requisitos _Must_ de
los 10 (`PLN-01` a `06`, `09`): catálogo de planes, alta a un cliente, detalle con saldo derivado
de movimientos, consumo vinculado a turno y profesional (con bloqueo por vencimiento y por
sucursal no habilitada), concurrencia (`SELECT ... FOR UPDATE` + clave de idempotencia por turno)
y la excepción de consumo sin saldo (permiso sensible propio, genera deuda reutilizando
`finance.chargePenalty`). Decide el esquema (tres tablas: `plan_definition`, `plan`,
`plan_movement`, con `kind` de movimiento como `text` sin `CHECK`, a propósito, para que
`PLN-07`/`08`/`10` se agreguen como código nuevo y no como migración de tipo) y los seis permisos
nuevos (`plans.catalog.read`/`write`, `plans.plan.read`/`write`,
`plans.consumption.override`/`reverse`).
→ Quedan explícitamente afuera de `HU-098` (ver su sección "Fuera de alcance"): `PLN-07`
(vencimiento con aviso previo, necesita una ejecución programada como `HU-038`), `PLN-08`
(transferencia) y `PLN-10` (congelamiento) — los tres _Should_/_Could_, cada uno con lo que haría
falta decidir antes de construirlo. También queda afuera el enganche automático
`sales.createSale` → `plans.issuePlan`: por ahora la emisión por venta es una capacidad del
módulo, no algo conectado solo.
→ Lo destraba: implementar `HU-098` (migraciones, dominio, aplicación, rutas y pruebas) en su
propia rama — recién ahí se puede marcar `PLN` como resuelto en `cobertura-requisitos.md`.

**✅ 2026-12-08 · `HU-098` implementada — `PLN` tiene código (7 de 10 requisitos, los `Must`)**
`packages/modules/plans` nuevo: tres tablas (`plan_definition`, `plan`, `plan_movement`, esta
última de solo inserción, `forbid_mutation` igual que `finance.journal_line`), seis permisos
(`plans.catalog.read`/`write` tenant-wide, `plans.plan.read`/`write`,
`plans.consumption.override`/`reverse` con alcance de cartera) y las rutas bajo `/v1/plans/*`.
`consumeSession` lee `scheduling.appointment` directamente dentro de su propia transacción (mismo
patrón que `engagement.sendSatisfactionSurvey` con `survey.ts`, sin declarar dependencia de
`@aurea/module-scheduling`), bloquea la fila del plan con `FOR UPDATE` antes de calcular el saldo
y usa `appointment:<id>` como clave de idempotencia — verificado con una prueba de concurrencia
real (`Promise.allSettled` sobre dos turnos distintos contra un plan con una sola unidad: una sola
consume, la otra se rechaza) y una de reintento (el mismo turno dos veces no duplica el
movimiento). La excepción sin saldo (`PLN-09`) factura la deuda llamando a
`finance.chargePenalty` después de confirmada la transacción propia — no atómico entre los dos
módulos, mismo nivel de tolerancia que ya acepta `AGE-15`/`HU-091` para la penalidad de
cancelación (ambos casos usan una clave de idempotencia como red de seguridad, no una transacción
compartida).

Durante la escritura de las pruebas de aceptación aparecieron turnos fallando con 400 al
agendarlos: la ayuda de prueba calculaba el horario de cada turno con un desplazamiento aleatorio
de hasta una hora sobre una base de 3 horas, y con ~15 turnos para el mismo profesional en ese
archivo la probabilidad de que dos cayeran dentro del mismo bloque de 30 minutos era alta — no un
bug del módulo, un defecto de la propia ayuda de prueba. Se corrigió con un contador que le da a
cada turno su propia hora, nunca repetida.

`PLN-07` (vencimiento con aviso previo), `PLN-08` (transferencia) y `PLN-10` (congelamiento) siguen
sin construir, según lo ya decidido en la historia — no es una omisión nueva. `pnpm verify`
completo en verde salvo lo ya conocido (`check:boundaries` por versión de Node, el lint de
Markdown de historias viejas). `check-rls`: 125 tablas (+3). `check-authz`: 135/145 rutas mutantes
con permiso (+5, las cinco nuevas de este módulo).

**✅ 2026-12-08 · `HU-099` — alcance "cartera" real en `copilot`, cierra la serie completa**
`HU-093`/`HU-095`/`HU-097` fueron dejando `copilot` afuera cada vez por la misma razón: "decidir
primero qué es cartera para una conversación". Leyendo `factsFor` completo la decisión fue
mecánica, no ambigua: de 10 intents, solo `turnos_paciente`/`saldo_paciente` buscan a un cliente
(por nombre, difuso); el resto son agregados del negocio. El filtro se agregó a la misma consulta
`ILIKE` que ya existía (`AND owner_user_id = $2` cuando el alcance es cartera), así que un
cliente ajeno cae en la misma rama de "no encontrado" que ya manejaba un nombre sin coincidencias
— no se necesitó ningún `assertPatientInCartera` que hubiera roto la respuesta conversacional con
un error HTTP.

**Hallazgo de paso, corregido en la misma rama**: `GET /v1/copilot/conversations/:id` no tenía
ningún `requirePermission` — cualquier sesión válida, sin el permiso `copilot.ask`, podía leer el
historial de cualquier conversación de ese negocio. No hacía falta anotarlo para después: es la
misma ruta y el mismo archivo que esta historia ya tocaba.

Con esto se cierra la serie completa de huecos de "cartera" sin filtrar que arrancó en `HU-087`
(`crm`) y siguió por `HU-093` (`sales`/`documents`, y la corrección de esa misma entrada que
encontró 14 permisos en 9 módulos más un tercer grupo — los 13 de `engagement` y `copilot.ask` —
"sin decidir qué significa cartera ahí"), `HU-095` (los 5 restantes del primer grupo:
`scheduling`/`records`/`comms`/`portal`/`finance`), `HU-097` (los 13 de `engagement`, el tercer
grupo) y ahora `HU-099` (`copilot.ask`, el último del tercer grupo): no queda ningún permiso con
`scope: "cartera"` sin hacer cumplir. `pnpm verify` completo en verde salvo lo ya conocido.
`check-rls`/`check-authz` sin cambios (sin tablas nuevas; la ruta que ganó el permiso es una
lectura no sensible).

**✅ 2026-12-08 · `HU-100` — producción por profesional (`REP-07`), primer reporte faltante de `REP`**
`REP` era, junto con `INV`, el peor cubierto del proyecto (🔴, auditoría del 2026-12-06): 4 de 12
reportes sin construir. Se resolvió el primero, `REP-07` (`GET /v1/reports/professional-production`):
sesiones atendidas, ingreso y servicios prestados por profesional, filtrable por sucursal,
exportable a CSV. Una sesión cancelada/ausente/programada no suma — mismo criterio que
`profitability` (`REP-08`).

**Bug de prueba encontrado y corregido, no del código de producción**: el primer intento del
fixture usaba horas fijas (`"08:00"`, `"08:45"`) con el helper `horaFutura`, que recorta cualquier
hora ya pasada a "ahora + 5 minutos" — con dos horas fijas cercanas entre sí, si ambas ya habían
pasado, las dos colapsaban al mismo instante y chocaban contra la restricción
`appointment_professional_no_overlap`. Se reemplazó por un generador de horas que siempre parte
de la anterior (nunca de un string fijo), mismo espíritu que el fix ya documentado en `HU-098`
para `plans.test.ts`.

**Quedan afuera, decisión ya tomada en la historia**: `REP-09` (rentabilidad por forma de pago)
necesita un concepto de "costo financiero" que no existe en ningún lado de `finance`/`payments` —
construirlo primero sería inventar un requisito de `FIN` no pedido por nadie todavía; falta una
decisión de producto sobre qué es "costo financiero" acá antes de que `REP-09` tenga sentido.
`REP-11` (inventario) y `REP-12` (constructor de reportes, además _Could_) quedan para historias
propias. El hallazgo transversal `REP-02` ("filtro de sucursal solo en 3 de 11 reportes ya
existentes") tampoco se tocó — es una auditoría/corrección de lo ya construido, no este alta.
`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios (sin
tablas nuevas; la ruta nueva es una lectura no sensible, ya cubierta por `reports.read`).

**✅ 2026-12-08 · `HU-101` — lotes y vencimientos (`INV-05`)**
Segundo módulo 🔴 de la auditoría del 2026-12-06 junto con `REP` (ver entrada de `HU-100` arriba):
`INV` tenía 2-3 de 8 requisitos construidos. Se resolvió `INV-05` (_Must_, no existía nada):
`inventory.lot` con código, cantidad recibida, saldo propio y vencimiento, más `lot_id` opcional
en `inventory.movement`. `receiveLot`/`listLots`/`consumeLot` nuevos; un lote vencido no se puede
consumir sin `allowExpired: true` + un motivo explícito, exigido por un permiso sensible nuevo
(`inventory.lot.consume.override`) decidido en la ruta, igual que `plans.consumption.override`
de `HU-098`.

**Quedan afuera, decisión ya tomada en la historia**: asignar el consumo automático por
tratamiento (`consumeForAppointment`, `HU-055`) a un lote específico por orden de vencimiento
(FEFO) — el requisito no lo pide, solo que un lote puntual elegido se pueda bloquear si está
vencido; es una pieza aparte con su propia decisión de producto (qué pasa si el lote elegido no
alcanza). Despachar una notificación real cuando un lote entra en "por_vencer" — enganche de
`comms`, mismo criterio que ya dejó sin construir `INV-06` (alerta de reposición). `INV-07`
(compras y recepción con proveedor) e `INV-08` (costo promedio ponderado real) quedan para
historias propias.

**Hallazgo de lint corregido de paso, no de este alta**: el cierre de `HU-100` había dejado
`docs/cobertura-requisitos.md` y `docs/pendientes.md` con un error de formato cada uno en `main`
— la corrida de `biome --write` de esa historia no los incluyó (solo los archivos de código y la
historia nueva). Se corrigieron al abrir esta rama, antes de agregar contenido nuevo a ninguno de
los dos.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 126 tablas (+1).
`check-authz`: 137/147 rutas mutantes con permiso (+2).

**✅ 2026-12-08 · `HU-102` — feriados por país (`ORG-03`)**
`ORG-03` pide "horario de atención por sucursal, con feriados por país y calendario propio". Las
dos primeras piezas ya estaban resueltas desde `HU-027` (horario) — lo que faltaba era el feriado
de todo el negocio. La tabla (`app.holiday`) ya existía desde la migración original de `org`
(`0003-org.sql`) con una columna `country` que nunca se usó — la auditoría del 2026-12-06 ya la
había señalado como "tabla creada, cero código". Se construyó el CRUD sobre esa misma tabla
(`addHoliday`/`listHolidays`/`removeHoliday`, rutas `POST`/`GET`/`DELETE /v1/org/holidays`,
permiso nuevo `org.holiday.write`) y se sumó a la consulta de feriados que `scheduling`
ya hacía sobre su propio `scheduling.holiday` dentro de `conflictContext` — un `UNION ALL`, no un
reemplazo, así que cubre automáticamente alta, reprogramación, disponibilidad y series sin tocar
cada uno por separado.

**Decisión de diseño anotada, no una ambigüedad sin resolver**: un feriado del negocio aplica a
_todas_ sus sucursales — `app.branch` no declara un país propio (solo zona horaria) y agregarlo
sería inventar un dato que ningún requisito pidió; si algún día un negocio con sucursales en más
de un país lo necesita, ahí sí hace falta decidir cómo se filtra por sucursal.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls` sin cambios (tabla reutilizada).
`check-authz`: 139/149 rutas mutantes con permiso (+2).

**✅ 2026-12-08 · `HU-103` — categorías y disponibilidad por sucursal (`CAT-09`/`CAT-10`)**
Dos de los tres requisitos _Must_ que le faltaban a `CAT`. `CAT-10`: `catalog.category` ya
existía desde la migración original (`0008-catalog.sql`) sin ningún código de aplicación — se
construyó `createCategory`/`listCategories` sobre esa misma tabla. El texto del análisis también
menciona "permisos por grupo", pero el único criterio de aceptación concreto es que mover una
oferta de categoría no altere su histórico de ventas — ya garantizado porque `sales.sale_line`
nunca referenció `category_id` (guarda descripción y precio del momento). Construir permisos por
categoría necesitaría inventar un diseño que el análisis no especifica; queda documentado como
fuera de alcance en la historia, no resuelto a medias.

`CAT-09`: nueva tabla `catalog.service_branch`, mismo criterio que
`scheduling.professional_service` (`HU-030`) — sin sucursales declaradas, disponible en
cualquiera; con al menos una, solo ahí. El filtro en `listServices` solo se activa con una
sucursal puntual, nunca en el catálogo general sin sucursal.

**Queda afuera, con su propia decisión pendiente**: `CAT-02` (productos vendibles) es un
concepto distinto de `catalog.service` — necesita decidir su relación con `inventory.product`
(¿el mismo producto, o uno nuevo para catálogo de venta?) antes de tener sentido construirlo.
`CAT-06`/`CAT-07`/`CAT-08` (todos _Should_) siguen sin tocar.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 127 tablas (+1).
`check-authz`: 142/152 rutas mutantes con permiso (+3).

**✅ 2026-12-08 · `HU-104` — costo financiero por medio de pago (`FIN-07`) y rentabilidad por
medio de pago (`REP-09`)**
`HU-100` había dejado `REP-09` explícitamente afuera: "costo financiero" no existía en ningún
lado del código. Resulta que `FIN-07` ya pedía exactamente eso — "cada medio define su costo
financiero y su disponibilidad por sucursal" — y `finance.account.kind` ya admitía `'fee'` desde
la migración original sin usarse nunca (misma situación que `app.holiday` de `HU-102` y
`catalog.category` de `HU-103`: la estructura prevista, el código faltante). Se construyeron las
dos piezas juntas porque una no tenía sentido sin la otra.

El costo se registra como un segundo asiento, separado del cobro: el cliente paga lo que paga, y
aparte el negocio debita `fee:<medio>` y acredita la misma cuenta de caja/banco por el costo —
dos hechos económicos, dos asientos balanceados por separado, en vez de uno que mezcle cobrar y
pagar una comisión. `registerPayment` también rechaza cobrar con un medio no habilitado en la
sucursal (`finance.payment_method_branch`, mismo criterio "ausencia = disponible en todas" que
`catalog.service_branch` de `HU-103`).

`reports.profitabilityByPaymentMethod` cruza el pago con su asiento de costo por `source_id`
(no por sumar la cuenta del período completo): un pago anulado no arrastra su costo, sin lógica
aparte.

**Bug de prueba encontrado y corregido, no del código de producción**: el primer intento de la
prueba del reporte fijaba un monto exacto de ingreso en efectivo ("10000"), asumiendo que solo
`beforeAll` cobraba en efectivo ese día — pero "el control de caja del período" (más arriba en el
mismo archivo) también cobra $50 en efectivo con otra sucursal, y corre antes en la suite
completa. La prueba pasaba sola y fallaba en la corrida completa. Se corrigió verificando solo
que el costo financiero del efectivo es cero (sin costo configurado), sin fijar un ingreso total
que otra prueba puede mover; la tarjeta sí se verifica con números exactos porque ninguna otra
prueba de este archivo cobra con ella.

**Queda afuera, con la razón escrita en la historia**: reversar el asiento de costo al anular un
pago — `reversePayment` hoy tampoco reversa el asiento del cobro en sí (deuda preexistente, no de
esta historia), y el reporte ya excluye los pagos anulados por su estado, así que el asiento de
costo huérfano no se cuenta en ningún lado aunque siga existiendo en el libro. Costo variable por
monto o por sucursal: no pedido por el requisito.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 129 tablas (+2).
`check-authz`: 145/155 rutas mutantes con permiso (+3).

**✅ 2026-12-08 · `HU-105` — tope de descuento por rol y separación pedir/decidir (`VTA-04`)**
`0011-sales-discount-authorization.sql` (`HU-003`) ya había anotado, en su propio comentario,
que el tope por rol quedaba fuera de alcance: "un tope por rol exigiría tocar el catálogo de
permisos de `iam`, fuera de alcance acá". Esta historia lo cierra: `sales.discount_cap_role`
(rol, tope) gana sobre el tope del negocio cuando el usuario tiene un rol con tope propio
configurado — el más alto entre los que tenga, mismo criterio ("unión, no intersección") que ya
usa la resolución de permisos del proyecto. Sin ningún rol con tope propio, sigue rigiendo el
tope del negocio tal como estaba.

**Las otras dos piezas de la aceptación de `VTA-04` tampoco estaban, y no eran de rol**:
`authorizeQuote` nunca comprobaba que quien autoriza no sea quien pidió el descuento — cualquiera
con `sales.discount.override` podía autorizar su propio presupuesto pendiente. Se agregó
`sales.quote.discount_requested_by` y el chequeo (`assertNotSelfAuthorized`, mismo criterio y
mismo mensaje que `iam.decideApproval`, `HU-083`). Tampoco quedaba auditado en ningún lugar
consultable — solo se publicaba un evento de dominio. Se agregó el registro en `audit.log`
(mismo patrón que `catalog.price.changed`, `HU-084`), consultable por
`GET /v1/audit/entity/sales.quote/:id`.

**Decisión documentada, no una ambigüedad sin resolver**: no se conectó esto al mecanismo
genérico de aprobaciones de `IAM-11` (`iam.approval_request`, `HU-083`) — el estado del
presupuesto (`pending_authorization`) ya resuelve lo mismo para este caso puntual, y agregar una
solicitud de aprobación aparte hubiera sido mantener el mismo hecho dos veces. `IAM-11` sigue sin
ninguna acción real que lo use.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 130 tablas (+1).
`check-authz`: 146/156 rutas mutantes con permiso (+1).

**✅ 2026-12-08 · `HU-106` — productos vendibles: categoría, disponibilidad y en paquetes (`CAT-02`)**
Último requisito _Must_ sin construir de `catalog`. Vender un producto suelto ya funcionaba
(`sales.quote_line` admite `kind: "product"` como línea libre desde siempre, sin ningún enlace
al catálogo) — no estaba bloqueado por nada. Lo que de verdad faltaba: categoría, disponibilidad
por sucursal, y que un producto pudiera ir dentro de un paquete (antes solo servicios).

**Decisión de diseño, no una entidad nueva**: no se creó `catalog.product` — `inventory.product`
ya es el producto vendible (nombre, unidad, costo, precio, el mismo que se descuenta de stock).
Se le agregó `category_id` (por id hacia `catalog.category`, sin `FK` real entre esquemas, mismo
criterio que `scheduling.appointment.service_id` hacia `catalog.service`) e
`inventory.product_branch` (mismo patrón que `catalog.service_branch`, `HU-103`: sin
declaraciones, disponible en todas). `catalog.package_item.service_id` pasa a opcional, se agrega
`product_id`, con una restricción que exige exactamente uno de los dos.

**Queda explícitamente afuera**: que una línea de venta deba enlazar un `productId` del
catálogo — vender un producto suelto ya funciona como línea libre, no es parte de lo que pide el
requisito, y forzarlo sería un cambio de flujo no pedido. `CAT-06` (actualización masiva de
precios), `CAT-07` (costos/márgenes) y `CAT-08` (reglas impositivas) siguen sin construir, los
tres _Should_.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 131 tablas (+1).
`check-authz`: 148/158 rutas mutantes con permiso (+2).

**✅ 2026-12-08 · `HU-107` — reversa de un cobro con su asiento contrario (`FIN-15`)**
Encontrado al escanear qué _Must_ concreto y sin bloqueo quedaba pendiente, después de cerrar
`HU-100` a `HU-106`: `reversePayment` (usado por `POST /v1/collections/payments/:id/reverse`)
pedía motivo, exigía `finance.payment.reverse` y marcaba el pago como `reversed` — pero nunca
asentaba nada en el libro. El saldo del cliente (siempre `SUM` de movimientos, nunca un campo
editable, `FIN-01`) seguía mostrando el cobro como recibido después de "anularlo". Era un bug
real, no un requisito sin construir: violaba la regla de `AGENTS.md` de que el dinero que tiene
que cerrar se prueba en cada corrida.

**Fix**: mismo patrón que `refundPayment` (`COB-06`, `HU-060`) — un asiento contrario con las
mismas cuentas del cobro original, débito y crédito invertidos. Si el cobro tenía un asiento de
costo financiero propio (`FIN-07`, `HU-104`), también se reversa: sin esto, la cuenta de
caja/banco quedaba con un saldo que no cierra (el costo ya debitado nunca se devolvía). Se
agregó `FOR UPDATE` sobre la fila del pago para que dos anulaciones simultáneas no dupliquen el
asiento — ya existía la guarda de "si ya está `reversed`, no hacer nada", pero sin el lock dos
pedidos a la vez podían leer el mismo estado antes de que el primero lo cambiara.

`pnpm verify` completo en verde salvo lo ya conocido, incluido el invariante de que el libro
nunca queda desbalanceado (prueba ya existente, `alcance de cartera en finanzas (HU-095) > el
libro no tiene asientos desbalanceados`). `check-rls`/`check-authz` sin cambios.

**✅ 2026-12-08 · `HU-108` — versionado de plantillas de ficha (`REG-05`)**
Encontrado en el mismo chequeo que `HU-107`: `records.template` solo tenía `createTemplate`/
`listTemplates` — no existía ninguna forma de publicar una plantilla nueva. No era un bug activo
(nada edita una plantilla hoy), pero el requisito lo exige para cuando un negocio necesite
agregar o corregir un campo sin romper las fichas ya guardadas con la versión anterior.

Se agregó `records.template_version` (de solo inserción, mismo `forbid_mutation` que ya usa
`records.record_version`) y `records.record.template_version` (capturada al abrir cada ficha).
`records.template` sigue siendo el estado vigente — lo que ya leían `listTemplates`/`startRecord`
no cambió. Las plantillas creadas antes de esta historia recibieron su versión 1 retroactiva por
migración, con los campos que ya tenían, para que el historial no les arranque vacío.

**Bug de prueba encontrado y corregido, no del código de producción**: el primer intento de la
prueba de "publicar una versión nueva" reutilizaba la plantilla compartida por el resto del
archivo (`templateId`) para publicar una segunda versión con campos distintos — eso rompió una
prueba de otro `describe` más abajo que seguía creando fichas contra esa misma plantilla con el
contenido de la versión 1, ahora inválido contra la versión 2. Se corrigió usando una plantilla
propia para esta prueba, sin tocar la que comparten las demás.

**Queda explícitamente afuera**: resolver automáticamente los campos históricos al abrir una
ficha vieja — `openRecord` sigue devolviendo solo `content`/`templateId`/`templateVersion`, sin
unir contra `template_version`; quien necesite los campos exactos de esa versión los pide con el
endpoint nuevo. No se migró un historial de versiones "real" más allá de la versión 1 retroactiva
para plantillas previas a esta historia.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 132 tablas (+1).
`check-authz`: 149/159 rutas mutantes con permiso (+1).

**✅ 2026-12-08 · `HU-109` — insumo con proveedor habitual, conservación, y bloqueo al estar
inactivo (`INV-01`)**
Al agregar las dos piezas de `INV-01` que faltaban (`supplier`, `storage_conditions`, texto
libre) se encontró que la otra mitad del requisito tampoco se cumplía: `inventory.product.active`
solo se usaba para filtrar `listProducts`/`stockByBranch` — nunca se chequeaba antes de un
movimiento. Se podía recibir y consumir stock de un insumo ya desactivado sin ningún error.

**Fix**: el bloqueo se agregó en `moveInTx`, el punto único por el que pasa cualquier entrada
(`in`) o salida (`out`) real, para que cubra automáticamente a `moveStock`, `receiveLot`,
`consumeLot` y `consumeForAppointment` sin tocar cada uno. Un ajuste por conteo (`adjustStock`)
también se asienta como `in`/`out` por dentro —no existe un `MovementKind` "adjust" real en el
movimiento— así que necesitó un flag explícito (`skipActiveCheck`) para no quedar bloqueado: el
requisito solo nombra "consumir" y "comprar", no ajustar.

**Hallazgo incidental, corregido en la misma rama**: no existía ninguna forma de desactivar un
insumo desde la API — `active` solo se podía fijar en la creación. Sin eso, "inactivo" no era
algo alcanzable, y la corrección de arriba hubiera quedado sin poder probarse ni usarse. Se
agregaron `deactivateProduct`/`activateProduct` (`POST /v1/inventory/products/:id/deactivate` y
`.../activate`), mismo patrón que `org.deactivateBranch`.

`pnpm verify` completo en verde salvo lo ya conocido (incluida una de las tres pruebas
dependientes del reloj ya documentadas, que pasó sola al re-correrla). `check-rls` sin cambios
(columnas nuevas, no tabla). `check-authz`: 151/161 rutas mutantes con permiso (+2).

**✅ 2026-12-08 · `HU-110` — pruebas de resistencia a inyección del copiloto (`CPL-08`)**
Último ítem del repaso de requisitos _Must_ concretos y sin bloqueo. El mecanismo de
`CPL-08` ya estaba construido desde que existe el copiloto: `classify` resuelve contra un
conjunto cerrado de intents (nunca ejecuta texto libre), `assertAllowedQuestion` rechaza
intención destructiva antes de clasificar, y `assertGrounded` descarta cualquier cifra que el
modelo "redacte" sin respaldo en los hechos reales. Lo que faltaba era la prueba — el módulo
`copilot` no tenía ningún archivo de test de dominio en absoluto. Se agregó
`packages/modules/copilot/src/domain/copilot.test.ts`, cubriendo los tres mecanismos juntos
(frases destructivas, intentos de "ignorar instrucciones anteriores", cifras fabricadas con y
sin separador de miles, y el camino normal sin ningún intento de inyección).

**Cierre del repaso iniciado tras `HU-106`**: un fork escaneó `cobertura-requisitos.md` contra
las prioridades del análisis funcional buscando requisitos _Must_ concretos y sin bloqueo que
quedaran sin cerrar. Encontró cuatro: `FIN-15` (`HU-107`, bug real en `reversePayment`),
`REG-05` (`HU-108`, versionado de plantillas), `INV-01` (`HU-109`, proveedor/conservación +
bloqueo por inactivo) y este. Los candidatos restantes que el fork identificó (`PLT-12`,
`COB-07`, `REP-02/06/08` transversal, el resto de `REG-02`, `CPL-01-04/07`, `INT-03`) necesitan
o una decisión de producto, o están entrelazados con una épica todavía abierta (`HU-005`), o
necesitan inventar un diseño que el análisis no especifica — quedan documentados como tales, no
como deuda silenciosa.

`pnpm verify` completo en verde. `check-rls`/`check-authz` sin cambios (solo pruebas).

**✅ 2026-12-08 · `HU-111` — un insumo inactivo no interrumpe el consumo automático al atender
(regresión de `HU-109`)**
Un segundo repaso, lanzado después de cerrar `HU-107` a `HU-110`, encontró que el bloqueo de
`moveInTx` agregado en `HU-109` rompía el contrato de `consumeForAppointment`: esa función está
deliberadamente diseñada para nunca interrumpir la atención de un paciente ("si un insumo no
alcanza, se informa y se sigue"), pero un insumo inactivo en la receta hacía que `moveInTx`
lanzara en vez de ser tratado como el stock insuficiente. `apps/worker/src/handlers.ts` llama a
`consumeForAppointment` sin try/catch, después de ya haber devengado la comisión del
profesional — un turno atendido con un insumo desactivado hubiera roto todo el manejador del
evento a mitad de camino, con la comisión ya acreditada pero el consumo y la encuesta de
satisfacción sin ejecutarse.

**Fix**: mismo tratamiento que el stock insuficiente — se chequea `active` antes de intentar el
movimiento; inactivo se agrega a `missing`, no interrumpe el resto de la receta. El bloqueo de
`moveInTx` para llamadas directas (`HU-109`) sigue intacto.

**Otro hallazgo del mismo repaso, confirmado como pieza real y buildable, no una decisión de
producto**: `COB-07` (conciliación con Mercado Pago) solo conciliaba la cuenta compartida de la
plataforma — `reconcilePayments` llamaba únicamente al puerto de pago con el token global, nunca
al de la credencial propia de cada negocio, aunque esa fábrica (`paymentPortForToken`, de
`COB-01`/`HU-062`) ya existe y ya se usa en otro lado. Queda anotado para una historia aparte,
no para esta.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios.

**✅ 2026-12-08 · `HU-112` — conciliación con Mercado Pago también por credencial propia
(`COB-07`)**
Un segundo repaso (tras `HU-107`-`HU-111`) había marcado `COB-07` como "parcial, sin
decisión clara pendiente" — al revisarlo de cerca resultó ser una pieza mecánica, no una
decisión: `reconcilePayments` solo pedía los pagos aprobados a la cuenta compartida de la
plataforma (`getPaymentPort()`); los de un negocio con su propia credencial (`COB-01`, `HU-062`)
nunca entraban a la conciliación porque viven en otra cuenta de Mercado Pago. La fábrica de
puertos por credencial (`paymentPortForToken`) y el listado de credenciales activas
(`allActiveCredentials`) ya existían y ya se usaban juntas en otro lado
(`fetchPaymentAcrossCredentials`, para resolver el webhook) — reutilizarlas en
`reconcilePayments` no inventó nada nuevo.

**Bug de prueba encontrado y corregido, no del código de producción**: el primer intento de la
prueba creaba una credencial propia para el mismo tenant que comparte el resto del archivo
(`payments.test.ts`), y la desactivaba al terminar. Pero `resolvePaymentPort` tiene una regla
explícita de `COB-01`: un negocio que "configuró credenciales de pasarela alguna vez pero
ninguna quedó activa" pierde el respaldo del token global para siempre, no solo mientras esté
inactiva — es una medida de seguridad deliberada, no un bug. Esa única credencial, ya
desactivada, rompió todos los pagos con token global del resto del archivo (la propia suite de
conciliación y la de reembolsos). Se corrigió creando la credencial para un tenant propio y
descartable, nunca usado para ningún otro pago — el tenant compartido del archivo queda sin
tocar.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios.

**✅ 2026-12-08 · `HU-113` — filtro de sucursal transversal en los reportes restantes (`REP-02`)**
Hallazgo transversal de `HU-100`/`HU-104`: de los 13 reportes de `reports`, solo 4 aceptaban
`branchId` (`cashControl`, `agendaDetail`, `professionalProduction`, `noShowReport`). Los otros
nueve (`revenueSummary`, `appointmentsSummary`, `topServices`, `retention`, `dashboard`,
`paymentsByMethod`, `firstVisits`, `profitability`, `profitabilityByPaymentMethod`) ganaron el
mismo filtro opcional (`AND ($N::uuid IS NULL OR branch_id = $N::uuid)`), sin ninguna migración
ni decisión de producto: las tablas que los alimentan (`sales.sale`, `scheduling.appointment`,
`finance.payment`) ya tenían `branch_id NOT NULL`. `retention` filtra las dos CTE (anterior y
actual: la visita anterior y la actual tienen que haber sido en esa sucursal); `firstVisits`
filtra la CTE de "primera visita" (al filtrar por sucursal pasa a significar "primera visita ahí",
no "primera visita del paciente en la vida" — mismo criterio que ya usa el resto de los reportes
filtrados).

**Bug de prueba encontrado y corregido, no del código de producción**: las primeras pruebas
comparaban el total de efectivo "sin filtro" contra el filtrado por la sucursal de convención
del archivo (`BRANCH`), asumiendo que todo el efectivo del archivo ocurre ahí — pero no es así:
"el control de caja del período" cobra en efectivo en otra sucursal (`branchPropia`). Se corrigió
comparando solo la tarjeta (sí aislada a `BRANCH` en todo el archivo, mismo criterio que ya usa la
prueba de `REP-09`) y, para el total general de medios de pago, comparando `amountMinor`/`count`
sin el `share` (que depende del total de todos los medios y por eso difiere legítimamente entre
filtrado y sin filtrar). Para probar `retention` con datos reales se insertaron por SQL directo
una atención de "ayer" y otra de "hoy", ancladas a la constante `hoy` del archivo (no a
`Date.now()`) para no quedar del lado equivocado de la medianoche si la corrida pasa justo por
ahí.

**Nota de contexto, no de esta historia**: esta historia se corrió muy cerca de la medianoche UTC
(23:3x), y en esa ventana aparecieron dos fallas de reloj ajenas al cambio — `"HU-050" del
copiloto` ("responde la agenda de mañana, no la de hoy") y la prueba de `HU-107` (producción por
profesional: el segundo turno de la prueba cruzó a "mañana" y quedó fuera del rango del día
pedido) — confirmado reproduciendo la misma falla con el archivo de pruebas sin tocar (antes de
este cambio). Desaparecen solas apenas el reloj real pasa la medianoche; no requieren ninguna
acción. Se suman a la lista ya conocida de "pruebas dependientes del reloj" (antes solo se había
visto con `HU-095`).

**Queda afuera, decisión ya tomada en la historia**: `REP-06` (ventas sin asesor/origen, falta un
campo que no existe) y `REP-08` (rentabilidad sin agrupar por servicio ni sucursal, pide
reagrupar la salida, no solo filtrarla) necesitan su propia historia cada uno — no son parte de
este hallazgo transversal de filtro. `pnpm verify` completo en verde salvo lo ya conocido (las 3
fronteras de módulos, y las fallas de reloj de la nota de arriba, no de esta historia).

**✅ 2026-12-08 · Rondas de decisiones de producto, pedidas por el usuario ("decime todas mis
decisiones de producto en formato de opciones")**
Tras cerrar `HU-113`, se repasó `cobertura-requisitos.md` y `pendientes.md` completos buscando
cada nota marcada "necesita una decisión de producto" o equivalente, y se le presentaron al
usuario en tres rondas de preguntas con opciones. Cada decisión quedó registrada como su propio
ADR, por la regla de `AGENTS.md` de "un ADR por decisión" — acá solo el resumen de qué se decidió
y dónde:

- `ADR-014` (`PLT-12`): la consola de superadmin pasa de un token estático sin vencimiento a
  contraseña + sesión con vencimiento, sin TOTP.
- `ADR-015` (`IAM-03`): TOTP se vuelve obligatorio para roles administrativos, forzado en el
  próximo login con un período de gracia de 7 días.
- `ADR-016` (`INT-03`): el historial de uso de credenciales a terceros queda diferido — se
  construye más adelante, no bloquea nada de lo que sigue.
- `ADR-017` (`INT-01`): se construye la API pública versionada, bajo su propio prefijo,
  autenticada con las credenciales de servicio que ya existen (`IAM-13`).
- `ADR-018` (`REP-06`): las ventas ganan asesor (referencia a un usuario) y origen (catálogo
  cerrado de valores), los dos opcionales.
- `ADR-019` (`REG-02`): de los cuatro tipos de campo que faltan en fichas, se construyen ahora
  firma y campo calculado (sin infraestructura nueva); archivo e imagen quedan diferidos hasta
  elegir un proveedor de almacenamiento, decisión aparte.
- `ADR-020` (`PLT-09`): "error" en el reporte de uso por negocio son los 5xx/excepciones no
  capturadas, registrados con el detalle necesario (tenant, ruta, código, mensaje, momento) para
  diagnosticar sin perder horas — no se cuentan los rechazos de negocio esperables.
- `ADR-021` (alcance "cartera" en acciones agregadas de `HU-093`): no aplica a campañas,
  segmentos, el copiloto, etc. — confirma el comportamiento actual, sin código nuevo.
- `ADR-022` (`INT-07`): la sincronización con calendario externo queda diferida, sin proveedor
  elegido.
- `ADR-023` (lote insuficiente en consumo puntual, nota pendiente de `HU-101`): se decide
  bloquear y pedir elegir otro lote — y, al revisar el código, `consumeLot` **ya hace
  exactamente esto**; la decisión cierra la nota sin escribir código nuevo.
- `ADR-024` (`CPL-01` a `CPL-07`): se reconfirmó, preguntado de nuevo explícitamente, que el
  copiloto con ejecución de acciones reales sigue pausado — sin cambios respecto al 2026-12-05.

**Lo que esto desbloquea para seguir sin volver a preguntar**: `INT-01`, `REP-06`, `REG-02`
(firma + calculado), `PLT-09`, `PLT-12` e `IAM-03` ya tienen su decisión tomada — falta
construirlos, cada uno su propia historia. `INT-03`, `INT-07` y `CPL-01-07` quedan diferidos por
decisión explícita, no por deuda. `ADR-021` y `ADR-023` ya están resueltos sin código pendiente.

**No se tocó en esta ronda** (fuera del pedido, siguen como estaban): `AFIP`/facturación fiscal
(bloqueado externamente, sin CUIT/certificado) y la política de retención de `audit.log`
(pendiente de consulta legal) — ninguno de los dos es una decisión que el usuario pudiera resolver
en el momento con una opción múltiple, así que no se forzó una pregunta sobre ellos.

**✅ 2026-12-08 · `HU-114` — asesor y origen en ventas, y los reportes que faltaban (`REP-06`,
`ADR-018`)**
Primera historia construida tras la ronda de decisiones de producto del mismo día.
`sales.quote`/`sales.sale` ganan `advisor_id`/`origin` (catálogo cerrado), los dos opcionales;
`convertQuote` copia los dos de la cotización a la venta. Dos reportes nuevos en `reports`:
`GET /v1/reports/sales` (ventas por asesor/origen/estado, con filtro de sucursal como el resto
de los reportes desde `HU-113`) y `GET /v1/reports/quotes` (presupuestos pendientes vs.
convertidos). Cierra `REP-06` salvo lo que ya estaba fuera de alcance por otras historias
(`REP-08`, agrupar rentabilidad por servicio/sucursal).

**De paso**: se agregaron a la lista de lecturas sensibles de `tools/check-authz.mjs` dos rutas
de `HU-100`/`HU-104` (`professional-production`, `payment-method-profitability`) que habían
quedado afuera por descuido — el chequeo no fallaba por eso (solo valida lo que está listado),
pero corresponde que estén para que la lista sea representativa de verdad.

`pnpm verify` completo en verde, sin ninguna de las fallas de reloj que habían aparecido
corriendo `HU-113` muy cerca de la medianoche UTC — confirmado que eran justamente eso, ya no
aparecen pasada la medianoche. `check-rls`: 132 tablas (columnas nuevas, no tablas nuevas).
`check-authz`: 68 lecturas sensibles (+4).

**✅ 2026-12-08 · `HU-115` — campos de firma y calculado en fichas clínicas (`REG-02`, `ADR-019`)**
Segunda historia tras la ronda de decisiones de producto. `TemplateField.type` gana
`"signature"`/`"calculated"`; `evaluateFormula` (parser propio, sin `eval()`) resuelve una
fórmula aritmética simple sobre otros campos numéricos, y `computeCalculatedFields` la aplica en
los tres puntos donde se escribe contenido (`startRecord`, `saveDraft`, `amendRecord`) — siempre
recalculando, nunca aceptando lo que mande el cliente para esa clave. Un campo `signature` no
necesitó ninguna regla nueva: su trazo es texto dentro del mismo `content` ya existente.

**Corrección encontrada al implementar**: `ADR-019` decía que "firma" reutilizaría una captura de
trazo que `records.signRecord` ya tenía — no existe tal cosa, `signRecord` solo marca un estado.
Se corrigió el ADR (commit `39f6b7d`, antes de esta historia) con la razón real: un trazo
vectorial es texto, no necesita storage nuevo exista o no un mecanismo previo.

`pnpm verify` completo en verde. `check-rls`/`check-authz` sin cambios.

**✅ 2026-12-08 · `HU-116` — registro de errores por negocio (`PLT-09`, `ADR-020`)**
Tercera historia tras la ronda de decisiones. `platform.error_log` (RLS real, no la exclusión
habitual de `platform`) guarda cada 5xx con ruta/método/código/mensaje/momento; `usageReport`
suma un campo `errors`. Lo escribe un único punto global (`onResponse` en
`apps/api/src/observability.ts`), no cada módulo por separado.

**Hallazgo**: el logueo de causa/traza de un 5xx ya estaba escrito en `observability.ts` desde
antes, pero `reply.error` nunca se asignaba en ningún lado — se corrigió en los 23 `routes.ts`
(`fallo`/`fail`, idénticos en cada módulo) agregando la misma línea. Pieza construida, nunca
conectada, mismo patrón que `audit.recordAccess`/`occupancyRate()` en entradas anteriores.

**`check-rls.mjs` se afinó, no se abrió de par en par**: se intentó primero "incluir `platform`
pero perdonar las tablas sin `tenant_id`" — dio falsos positivos reales contra `feature_flag`,
`invoice`, `tenant_module`, `tenant_provisioning` y `tenant_route` (tienen `tenant_id` como
referencia administrativa, no como discriminador de RLS; las maneja solo el rol de plataforma).
Se cambió a un allowlist explícito de las tablas de `platform` que sí son de negocio real
(`error_log`, por ahora la única) — no se tocó el modelo de seguridad de tablas que no se
diseñaron en esta historia.

`pnpm verify` completo en verde. `check-rls`: 133 tablas (+1). `check-authz`: sin cambios.

**✅ 2026-12-08 · `HU-117` — sesión real para la consola de superadmin (`PLT-12`, `ADR-014`)**
Cuarta historia tras la ronda de decisiones. `platform.operator` gana `password_hash`;
`platform.operator_session` guarda el token de sesión hasheado con vencimiento (12 h, mismo
`SESSION_TTL_MS` de `iam`). `POST /v1/platform/auth/login` lo emite; `authenticateOperator` ya
no acepta el viejo `token_hash` estático — ese camino queda dado de baja del todo, no las dos
formas en paralelo. Con esto `PLT` cierra 12/12.

**Impacto en pruebas existentes**: `platform.test.ts` y `payments.test.ts` sembraban un operador
con `token_hash` directo y lo usaban como bearer sin pasar por ningún login — dejó de funcionar
porque ese camino se dio de baja. Se corrigieron sembrando `password_hash` y llamando a
`/v1/platform/auth/login` una vez en cada `beforeAll`; el resto de cada archivo no cambió.

`pnpm verify` completo en verde. `check-rls`/`check-authz` sin cambios (`platform.operator_session`
es administrativa; `platform` está exento de `check-authz` desde siempre, no usa
`requirePermission`).

**✅ 2026-12-08 · `HU-118` — TOTP obligatorio para roles administrativos, con margen (`IAM-03`,
`ADR-015`)**
Quinta historia tras la ronda de decisiones. `iam.app_user.totp_grace_until` se fija una sola vez
(primer rol administrativo sin TOTP confirmado); `login` avisa con `totpEnrollmentDue`; vencido,
un tercer guardián global en `apps/api/src/server.ts` bloquea todo salvo inscribirse, confirmar y
cerrar sesión — desactivar el segundo factor también queda bloqueado, a propósito (si no, sería
la forma trivial de evadir la regla). Administradores ya existentes recibieron el margen desde el
día del despliegue por backfill de migración, no desde que recibieron el rol.

**Primer archivo de pruebas de dominio de `iam`**: no existía ninguno (todo se probaba a nivel
API); se agregó `packages/modules/iam/src/domain/iam.test.ts` cubriendo solo la función nueva
(`totpEnrollmentOverdue`), no todo el módulo — mismo criterio de alcance que ya se usó con
`copilot` en `HU-110`.

`pnpm verify` completo en verde, confirmado contra la suite entera (1182 pruebas): el guardián
nuevo corre en cada solicitud autenticada de cualquier módulo, no solo de `iam`, así que había
que probarlo contra todo. `check-rls`/`check-authz` sin cambios.

**2026-12-08 · `ADR-017` revisado: `INT-01` (API pública) se difiere, no se construye**
`ADR-017` había aprobado construir la API pública ya. Al ir a implementarla (siguiente paso
después de cerrar `HU-118`) se confirmó con el usuario que no hay ningún consumidor concreto
todavía (ni turnos, ni clientes, ni otro caso real) — construirla habría significado inventar el
alcance (qué recursos expone, con qué forma) sin que nadie lo pidiera. Se revirtió la decisión en
el propio `ADR-017`: queda diferida, mismo criterio que `ADR-016` (historial de credenciales) e
`INT-07` (calendario). Lo ya decidido (prefijo propio, autenticación por credencial de servicio
existente) sigue vigente para cuando aparezca un consumidor real.

Con esto se cierra el ciclo completo de la ronda de decisiones del 2026-12-08: de las seis que
habilitaban trabajo nuevo, cinco se construyeron (`HU-114` a `HU-118`) y una (`INT-01`) quedó
diferida por falta de caso real, igual que las que ya se habían diferido de entrada (`ADR-016`,
`ADR-022`, `ADR-024`).

**✅ 2026-12-08 · `HU-119` — archivo e imagen en fichas clínicas, cierra `REG-02` (`ADR-019`)**
El usuario preguntó si lo diferido se podía desarrollar. Al revisar de nuevo antes de responder
(en vez de repetir lo ya dicho), se encontró que `ADR-019` se había equivocado una segunda vez:
la premisa de "no hay proveedor de almacenamiento elegido en el proyecto" era falsa —
`documents` ya tenía `StoragePort`/`LocalStorage` completo y `uploadDocument` ya admitía
`ownerType: "record"` desde antes. Mismo patrón de error que la firma en `HU-115` (asumir que
algo no existe sin revisarlo en el código).

`records` pasa a depender de `@aurea/module-documents` (solo su índice público).
`uploadRecordField` valida ficha/estado/tipo de campo y delega toda la subida a
`documents.uploadDocument` — sin reimplementar storage, cupos ni validación de tipo/tamaño. El
campo guarda el `documentId`, se completa con el mismo `PUT` de siempre. Con esto, `REG-02`
queda con sus cuatro tipos de campo completos.

Al revisar de nuevo, con el mismo criterio, también se identificó que `COB-08/09/10`
(facturación fiscal AFIP) está menos bloqueado de lo que se había dicho: el puerto
`FiscalPort`/`FakeFiscal` ya existe (en `integrations`, usado hoy solo por `billing`); lo
bloqueado por AFIP es específicamente el adaptador real (CUIT/certificado), no la lógica de
negocio contra el simulado — queda anotado para una historia aparte. `audit.log` sin mecanismo
de retención sigue genuinamente bloqueado (trigger compartido `forbid_mutation()` con otras 15
tablas, más la pregunta de cumplimiento de si un registro de auditoría puede borrarse alguna
vez). `INT-01`/`INT-07`/`CPL` siguen sin consumidor o por decisión explícita, sin cambios.

`pnpm verify` completo en verde, suite entera (1187 pruebas) y `check:boundaries` sin violaciones
nuevas por la dependencia agregada.

**✅ 2026-12-08 · `HU-120` — configuración fiscal y emisión de comprobante simulado (`COB-08`,
`COB-09`)**
Al responder "¿el resto se puede desarrollar?" se revisó `COB-08/09/10` (hasta entonces
"bloqueado por completo") y se encontró que casi todo el modelo ya existía, sin usarse:
`app.legal_entity.tax_id`/`tax_condition` y `app.branch.fiscal_point` (capturado al crear una
sucursal, nunca leído). Solo faltaba el certificado — se agregó `certificate_expires_at` +
`org.certificateStatus` (mismo patrón que `inventory.lotStatus`, `HU-101`).

`finance` ganó su propio `FiscalPort`/`FakeFiscalProvider`, separado a propósito del scaffold
genérico `integrations.issueFiscal` (que además usaba el campo equivocado del cliente —
`document` en vez de `crm.patient.tax_id` — otra razón para no reusarlo). `issueFiscalInvoice`
bloquea sin certificado vigente (`COB-08`), emite y guarda en `finance.fiscal_invoice` vinculado
a la venta, consultable por venta o por cliente (`COB-09`).

**Queda afuera, documentado**: `COB-10` (cola de reintentos, _Should_, decisión propia pendiente
de qué cuenta como "para reintentar"), el adaptador real de AFIP (bloqueado: sin CUIT ni
certificado reales — sin cambios respecto a lo ya documentado), automatizar cuándo se factura
(decisión de producto no pedida), y tipos de comprobante A/B/C (no pedidos por `COB-09`).

`pnpm verify` completo en verde, suite entera (1195 pruebas), incluido `check:boundaries` por las
dos dependencias nuevas entre módulos (`finance`→`org` ya existía; `finance`→`crm` también).
`check-rls`: 134 tablas (+1). `check-authz`: 154/164 mutantes (+2), 70 lecturas sensibles (+2).

**✅ 2026-12-12 · `HU-121` — rentabilidad agrupada por servicio y sucursal (`REP-08`)**
El usuario preguntó "¿tenemos bloqueos? ¿podemos avanzar?". Un repaso completo del backlog
(fork dedicado, mismo método que las dos auditorías previas) confirmó que `REP-08` era el único
requisito _Must_ sin construir y sin decisión de producto pendiente — `profitability()` ya
calculaba ingreso/costo/margen por sesión; solo faltaba agruparlo por servicio y sucursal, mismo
patrón de `GROUP BY` ya usado en `professionalProduction`/`salesReport` esta misma sesión.
`GET /v1/reports/profitability-by-service` lo resuelve.

**Con esto se cierra el backlog de _Must_ mecánicamente construible.** Lo que queda —
`audit.log` sin retención (bloqueado: trigger compartido + decisión de cumplimiento), AFIP real
(sin CUIT/certificado), `COB-10`/`INT-01`/`INT-07`/`CPL-01-07` (diferidos por decisión o sin
consumidor), y el resto _Should_/_Could_ (`REP-10`, `REP-11`/`12`, `INV-07`/`08`, `REG-04`/`11`,
`ORG-08`, `CLI-04`/`09`, `CAT-06/07/08`, `PLN-07/08/10`) — no tiene ningún ítem _Must_ escondido:
confirmado por el fork de esta ronda, no solo asumido.

**Nota de infraestructura, no de código**: al arrancar esta historia, Postgres no estaba
corriendo en el entorno (`ECONNREFUSED 127.0.0.1:5432`) — toda la suite fallaba en `beforeAll`,
no por un bug. Se resolvió con `pnpm infra:up`; quedó anotado por si se repite al reabrir el
entorno.

`pnpm verify` completo en verde (1196 pruebas). `check-rls` sin cambios. `check-authz`: 71
lecturas sensibles (+1).

**✅ 2026-12-12 · Ambiente de prueba compartida, listo (infraestructura, no historia de producto)**
El usuario pidió dejar lo ya construido disponible para que su equipo lo probara. Al revisar
qué hacía falta, se encontró que **ya existía** un backend desplegado en Render
(`aurea-api-v33z.onrender.com`) conectado a una base Neon (`aurea-dev`) y un frontend público en
Vercel (`aurea-web-mocha.vercel.app`, fuera del alcance de la protección SSO del equipo) — nada
de esto se sabía de antes en esta conversación, se descubrió recién al ir a desplegar desde cero.

Lo que de verdad faltaba: la base de Neon tenía las migraciones desactualizadas (se había quedado
en `hr/0050`, de mediados de sesión), así que cualquier ruta nueva de las últimas historias
(`HU-117` en adelante) daba 500 por columnas/tablas que no existían ahí. Se corrigió:

- `tools/db/migrate.mjs` ganó soporte opcional de TLS (`POSTGRES_SSL=require`) — Neon lo exige,
  el Postgres local de desarrollo no. Cambio chico, sin tocar el comportamiento por defecto.
- Se corrieron las 101 migraciones (51 pendientes) contra `aurea-dev` — queda igual a lo que
  tiene local `main`.
- Se creó un operador de plataforma de prueba (`demo@aurea.app`, contraseña propia, no la del
  usuario) y, con ese login, se provisionó un negocio de demostración real
  (`POST /v1/platform/tenants`) con su propio administrador — probado de punta a punta contra el
  sitio real: login, alta de paciente, todo con código 200/201.

**No se tocó nada de comms ni de Mercado Pago**, a pedido explícito del usuario — esas dos
integraciones siguen sin configurar en este ambiente.

Credenciales del negocio de demostración (para el equipo, no son secretas: es un ambiente de
prueba con datos ficticios) quedaron entregadas directamente al usuario en el chat, no en este
archivo.

## HU-122 — alias de negocio en el login

El usuario probó el login del negocio de demostración y señaló que el UUID como "Negocio" era
poco práctico para gente que recién empieza a probar el producto, y preguntó si no se podía usar
un alias corto ya que en producción esto se resuelve por dominio de todos modos. Se usó la
resolución por host que ya existía (`resolveTenantByHost`/`GET /v1/tenant/resolve`, pensada para
subdominios reales) para resolver también un alias corto desde el login — sin inventar mecanismo
nuevo, solo conectándolo donde antes no se usaba. Se agregó la fila de datos
`platform.tenant_route(host = 'tienda1')` para el negocio de demostración; las credenciales de ese
negocio también se simplificaron a pedido del usuario (correo y contraseña entregados en el chat,
no acá, mismo criterio que la entrada anterior).

## Bug — el menú «Más» no abría en ancho angosto

El usuario, ya logueado contra el sitio real, reportó "toco más y no hace nada". Causa real: `.site-menu`
(la lista de la navegación principal) tiene `overflow-x: auto` para no desbordar con las quince
secciones existentes — pero por regla del propio spec de CSS, fijar `overflow-x` fuerza también
`overflow-y` a `auto` en el mismo elemento, aunque nunca se haya pedido. El desplegable de «Más»
(`position: absolute`, hijo de un `<li>` de esa lista) quedaba recortado verticalmente por esa regla,
invisible aunque `<details>` sí se abría. No es un caso límite: pasa siempre que el contenido de
`.site-menu` es más ancho que su caja, típicamente en pantallas angostas — justo el caso del
usuario. Se corrigió sacando el `<details class="mas">` a su propio `<ul>` (`site-menu-mas`), fuera
del contenedor con `overflow-x: auto`, sin tocar el scroll horizontal de la lista principal.
Confirmado en vivo con Chromium headless a 768px y 1024px de ancho: el desplegable ahora se ve
completo en ambos.

## Dos correcciones de UX del relevamiento del 2026-12-12 (mejoras.md)

Del relevamiento registrado en `mejoras.md` el mismo día, se corrigieron de una vez (son arreglos
de algo ya construido, no funcionalidad nueva — mismo criterio que el bug del menú «Más» de
arriba, no requieren historia):

- **El botón «Más» ya no cambia de texto al nombre de la sección elegida** (`Marco.tsx`): siempre
  dice "Más"; el resaltado de color (`activo`) sigue avisando que hay una sección secundaria
  elegida. Evita el corrimiento de la cabecera entre un toque y el siguiente que reportó el
  usuario.
- **El Panel distingue "cargando sucursales" de "no hay ninguna"** (`App.tsx`/`Panel.tsx`): nuevo
  estado `cargandoSucursales` (arranca en `true`, se apaga en el `finally` del mismo efecto que ya
  traía las sucursales). Antes mostraba "Todavía no hay sucursales cargadas" también mientras
  esperaba la respuesta.

Quedan sin tocar, a propósito, los dos temas más grandes del mismo relevamiento (la demora de
10-15s por pantalla con el backend de Render en frío, y la falta de pantalla de superadmin) —
quedan anotados en `mejoras.md` para decidir por separado.

## Indicador de carga compartido (sigue al relevamiento del 2026-12-12)

La demora real (Render en frío + sucursales antes que el dato propio de cada pantalla) no se
puede eliminar sin pagar un plan — pero el texto plano "Cargando…" se leía igual a "esto se
colgó", sin ninguna señal de que seguía en curso. Se agregó `componentes/Cargando.tsx` (un `<p>`
con un giro simple en CSS, `prefers-reduced-motion` respetado) y se usó en los bloques de página
completa que antes mostraban solo texto: Caja, Auditoría, Ajustes, Cobros, Inventario, Suscripción,
Portal del paciente y "Sucursal activa" del Panel.

Deliberadamente sin tocar los textos de carga **inline** (el contador de turnos de Agenda, el
"Buscando…" de Pacientes, el "Calculando…" de Reportes y del KPI "Facturado del mes" del Panel):
viven dentro de un `<span>`/línea de una sola palabra, y el componente nuevo es un bloque (`<p>`)
pensado para remplazar una pantalla entera, no para incrustarse en medio de una oración.

No reduce la demora real de la red — eso sigue abierto en `mejoras.md` — pero evita que se lea como
que la pantalla se trabó.

## HU-123 — la consola de superadmin estaba rota, no faltaba (regresión de HU-117)

El tercer punto del punteo del 2026-12-12 ("quisiera tener la pantalla de súper admin") partía de
un supuesto equivocado del propio agente: ya existe una consola completa en `/admin`
(`apps/web/src/admin/Admin.tsx`), pero quedó rota en silencio desde **HU-117** (2026-12-08,
ADR-014), que reemplazó el login por token estático (`platform.operator.token_hash`) por sesión
real con contraseña (`platform.operator.password_hash` + `platform.operator_session`) sin
actualizar sus dos consumidores viejos: el formulario `Ingreso` de `Admin.tsx` (seguía pidiendo un
token para pegar, que el backend ya no valida) y `tools/db/operator-add.mjs` (único script para
crear un superadmin, seguía generando `token_hash` y nunca seteaba `password_hash` — un operador
recién creado no podía ni loguearse con el esquema nuevo).

Se corrigió en ambos lados (ver historia `HU-123-restaurar-acceso-consola-superadmin.md` y
`estado.md`). El script ahora genera una contraseña real con argon2id (mismos parámetros que
`iam.hashPassword`, vía `@node-rs/argon2` — agregado como `devDependency` del `package.json` raíz,
no de `tools/package.json`: ese `package.json` **no es** un miembro real del workspace pnpm, el
glob `tools/*` de `pnpm-workspace.yaml` solo matchea subcarpetas como `tools/db`, no el
`tools/package.json` de nivel superior). El formulario de `Admin.tsx` pide correo y contraseña y
llama a `POST /v1/platform/auth/login` (ruta que ya existía desde HU-117, sin tocar). Verificado:
alta de operador de prueba, login por curl, y login real en el navegador mostrando la consola con
datos reales. Credenciales del operador de prueba entregadas al usuario en el chat, no en este
archivo — mismo criterio que la entrada del demo tenant.

## El campo "Correo" de /admin no aceptaba un usuario sin arroba

El usuario pidió un usuario/contraseña más simples y memorables para la consola de superadmin,
sin forma de correo, y el backend nunca validó formato de email (es un `email` de nombre, no de
tipo) — pero el `<input type="email">` del formulario sí, y el navegador bloquea el envío si el
valor no tiene forma de correo. Se cambió ese campo a `type="text"` y la etiqueta a "Usuario".
`operator-add.mjs` ganó soporte de `POSTGRES_SSL=require` (mismo patrón que `migrate.mjs`) para
poder usarse contra Neon y no solo contra Postgres local. El operador real en producción
(`platform.operator`, antes `demo@aurea.app`) se renombró a esas credenciales directamente en la
base — entregadas al usuario en el chat, no en este archivo.

## Indicador de carga "protagonista" y separación de los botones del Panel

El usuario pidió (al ver el Panel recién logueado) que el "Cargando…" se vea centrado y con más
presencia en vez de una línea de texto perdida arriba a la izquierda, y que los botones de
"Trabajo del día" no queden tan pegados entre sí. `Cargando.tsx` gana un prop `grande` (centra el
spinner y el texto, con `min-block-size: 14rem`) usado en todo indicador que es el contenido
principal de su pantalla o tarjeta: Auditoría, Caja, Cobros, Suscripción, Inventario, Ajustes, el
portal del paciente, la sección "Sucursal activa" del Panel, y de paso la lista de centros de la
consola de superadmin (que todavía tenía el texto plano de antes del relevamiento del 2026-12-12,
sin el componente compartido). El `gap` de `.accesos` (fila de botones de acción, usada en varias
pantallas) pasó de `var(--e-2)` (0.5rem) a `var(--e-4)` (1rem).

## Bug — alias de negocio inválido tiraba "Error interno" (500) en vez de un mensaje claro

Siguiendo con el punteo del relevamiento, al escribir un alias de "Negocio" que no existe (típico:
un typo tipeando "tienda1"), `resolverNegocio` (HU-122) no encuentra ninguna fila en
`platform.tenant_route` y devuelve el texto tal cual, sin avisar. `Login.tsx` mandaba ese texto
igual como `x-tenant-id` al login — y el RLS de Postgres castea ese header a UUID, así que
explotaba con un error crudo de Postgres (`invalid input syntax for type uuid`), que la capa de
errores no distingue de un fallo real y devuelve como 500 genérico ("Error interno"). Se agregó
`esIdentificadorDeNegocio` en `Login.tsx` (un regex de UUID) que corta _antes_ de llamar al login o
al passkey si lo que quedó después de resolver el alias no tiene forma de identificador, con un
mensaje puntual: "No encontramos ese negocio. Revisá el alias o pedí el identificador completo."
Verificado local: con un alias inexistente, ya no sale ningún pedido a `/auth/login`, solo el
mensaje. No se tocó el backend — podría devolver un error de dominio en vez del 500 crudo, pero
eso es un cambio más grande y no hacía falta para este caso.

De paso se revisó el punto del punteo sobre una "página 404": no hace falta, no existe ese caso
roto. Un hash desconocido (`#/lo-que-sea`) cae a "panel" por defecto (`vistaDelHash` en `App.tsx`),
y una ruta desconocida (`/lo-que-sea`) sirve igual `index.html` por el rewrite de `vercel.json` —
en ningún caso queda una pantalla en blanco.

## Bug — el campo "Dirección" del alta de centros confundía con la dirección física, y el error quedaba lejos del formulario

El usuario reportó que, al crear un centro, le tiró "el subdominio no es válido" y tuvo que
scrollear hacia arriba para enterarse. Dos problemas reales en `FormaAlta` (`admin/Admin.tsx`):

1. El campo que en realidad es el subdominio/alias de acceso (`[a-z0-9-]{3,40}`) estaba etiquetado
   como "Dirección", así que el usuario escribió ahí una dirección física real (con espacios y
   mayúsculas) en vez del identificador que el backend espera. Se renombró a "Identificador de
   acceso" y se agregó una aclaración explícita con ejemplo (`aurea.app/estetica-pepito`).
2. El error de la petición (`onError`) actualizaba el estado `error` del componente padre
   `Admin`, que se renderiza arriba de todo (antes de los KPIs), muy lejos de la sección "Dar de
   alta un centro" que puede estar varios scrolls más abajo. Ahora `FormaAlta` tiene su propio
   estado de error local y lo muestra pegado al formulario.

Verificado con un build local + mock de la API (POST a `/platform/tenants` devolviendo 422):
el aviso aparece dentro de la tarjeta de alta, sin necesidad de scrollear.

## HU-124 — alta y baja de sucursales desde la consola del negocio (ORG-01/ORG-02)

A pedido de Pablo Renzo (tomar SIAP como referencia para procedimiento/tratamiento, productos con
lote y vencimiento, sucursales, multi-país y multi-moneda), se auditaron brechas SIAP vs AUREA y
se armó la primera historia de esa tanda: sucursales. El backend ya tenía todo (`createBranch`,
`deactivateBranch`, `listBranches`, entidades legales) desde antes; lo que faltaba era la pantalla
y un criterio de `ORG-02` que nunca se cumplió (desactivar con turnos futuros debía rechazarse y no
lo hacía). Se agregó el guardia (`hasFutureAppointments` en `scheduling`, usado por `org` antes de
desactivar) y la sección "Sucursales del negocio" en `Ajustes.tsx` (listado, alta de sucursal y de
entidad legal si hace falta, baja). Quedan fuera de esta historia, documentados como pendientes:
edición de una sucursal ya creada, agrupación de sucursales (`ORG-08`, Could) y vista consolidada
multi-sucursal (`ORG-10`, Should).

Siguientes de la misma tanda (orden sugerido por impacto, a confirmar con el usuario antes de cada
una): catálogo de tratamientos/protocolos con precio por sucursal (hoy solo se puede cargar el
primer tratamiento), lote y vencimiento de productos en el frontend (el backend ya lo tiene,
INV-05), multi-moneda (`FIN-16`, ya especificado en el análisis funcional pero sin código) y
multi-país (sin ninguna especificación todavía — necesita definir alcance con Pablo/el usuario
antes de escribir su historia, regla 2 de `AGENTS.md`).

## HU-125 — catálogo de tratamientos: alta, categorías, precio por sucursal y disponibilidad (CAT-01/04/05/09/10)

Segunda historia de la tanda de Pablo Renzo. El backend del módulo `catalog` ya tenía todo
(crear servicio, categorías, precio versionado por sucursal o por todo el negocio, disponibilidad
por sucursal) — lo que faltaba era la pantalla, porque la única vía de alta era la tarjeta de
onboarding "Primeros Pasos", que desaparece para siempre después del primer tratamiento. Se agregó
la vista `Tratamientos.tsx` con su entrada de menú, sin tocar nada del backend.

Quedan fuera de esta historia, documentados como pendientes: editar o desactivar un servicio ya
creado (no hay endpoint hoy, aunque la columna `active` ya existe en `catalog.service`); paquetes y
protocolos (`CAT-03`) — existe `createPackage` pero no hay `listPackages` ni `GET`, una brecha de
backend más grande que ésta; la taxonomía de "grupo"/"especialidad" que menciona el texto de
`CAT-01` sin tener campo propio en `ServiceInput` (SIAP la tiene más rica: Especialidades, Grupos
de tratamiento, Zonas, Tipos de sesión) — necesita conversación de alcance con Pablo/el usuario
antes de construirse; actualización masiva de precios (`CAT-06`), costos y márgenes (`CAT-07`) y
reglas impositivas (`CAT-08`), todas _Should_ y sin código hoy.

Siguientes de la misma tanda: lote y vencimiento de productos en el frontend (`INV-05`, backend ya
completo), multi-moneda (`FIN-16`, ya especificado pero sin código) y multi-país (sin ninguna
especificación todavía — necesita definir alcance con Pablo/el usuario antes de escribir su
historia, regla 2 de `AGENTS.md`).

## HU-126 — lotes y vencimientos de productos desde Inventario (INV-05)

Tercera historia de la tanda de Pablo Renzo. El backend ya tenía todo desde `HU-101`
(`receiveLot`, `listLots`, `consumeLot`, estado vigente/por_vencer/vencido, autorización
explícita para consumir un lote vencido) — faltaba la pantalla. Se agregó una subsección "Lotes"
dentro del detalle de producto que ya existía en `Inventario.tsx`, sin tocar nada del backend.

Queda fuera de esta historia, documentado como pendiente: edición de un lote ya recibido;
requerimientos mínimos con alerta de reposición (`INV-06`, _Should_); compras y recepción contra
una orden de compra (`INV-07`, _Should_, no existe en el backend); costo promedio ponderado real
(`INV-08`, parcial, ya documentado como deuda en `docs/cobertura-requisitos.md`).

Siguientes de la misma tanda: multi-moneda (`FIN-16`, ya especificado pero sin código) y
multi-país (sin ninguna especificación todavía — necesita definir alcance con Pablo/el usuario
antes de escribir su historia, regla 2 de `AGENTS.md`).

## HU-127 — país y moneda base del negocio (FIN-16, preparación de arquitectura)

Cuarta y última historia de la tanda de Pablo Renzo. `FIN-16` especificaba muy poco y no había
concepto de "país del negocio" en ningún lado del código — se acordó el alcance con el usuario
antes de escribir la historia (`AskUserQuestion`, tres rondas): solo Argentina/ARS es válido hoy,
pero la arquitectura queda lista para un segundo país sin reescribir nada, y se reemplazan todos
los hardcodeos de `"ARS"` existentes aunque el valor no cambie todavía. El usuario pidió
explícitamente que esto último sea regla de proyecto, no una decisión puntual — agregada a
`AGENTS.md` ("Nada de hardcodear configuración de negocio").

Queda fuera de esta historia, documentado como pendiente:

- **Reglas impositivas y de facturación por país** (categorías impositivas, numeración de
  comprobantes, etc.) — necesita definir alcance con Pablo/el usuario antes de escribir su
  historia, regla 2 de `AGENTS.md`.
- **Habilitar un segundo país/moneda real** — la arquitectura ya lo soporta (extender
  `assertSettingValue` en `org`), pero no hay todavía un segundo país definido para habilitar.
- **Conversión de cambio/cotización entre monedas** — lo que pide literalmente `FIN-16` para
  "operaciones en moneda distinta a la del negocio, con cotización versionada por fecha". Sin un
  segundo país/moneda real habilitado no hay contra qué cotizar; queda para cuando lo haya.
- **Formateo de montos sensible a la moneda en el frontend** — `pesos()` sigue asumiendo `$`
  argentino; cambiarlo ahora sería abstraer sin un segundo caso de uso real en producción.

Con esto se cierra la cola de 5 puntos priorizados por Pablo Renzo al inicio de esta tanda:
sucursales (`HU-124`), tratamientos (`HU-125`), lotes/vencimientos (`HU-126`) y la base de
multi-moneda (`HU-127`). Multi-país real queda pendiente de una conversación de alcance aparte.

## HU-128 — Protocolos y paquetes: listado, detalle, edición y precio cerrado (CAT-03)

Primer ítem trabajado bajo la metodología de `docs/backlog-siap/`: relevar SIAP real antes de
escribir la historia. Queda fuera de esta historia, documentado como pendiente:

- **Vender un paquete** (`sales.quote_line` enlazando un `packageId`) — hoy ningún paquete se
  vende desde `sales`, ni antes ni después de esta historia. Si se decide construir, es una
  historia aparte.
- **Ocultar paquetes vencidos de algún listado de venta** — no existe ese listado todavía; cuando
  exista, decidir si debe filtrar por `validTo`.
- **`CAT-06`** (actualización masiva de precios) y **`CAT-07`** (costos y márgenes) — cada uno
  necesita su propia historia si se decide construir.
- **Borrar un paquete o un ítem individual fuera de una edición completa** — SIAP no mostró esa
  acción en el relevamiento (solo "editar el protocolo entero"); si aparece evidencia de que sí
  existe, se revisa.

## HU-129 — Actualización masiva de precios con vista previa obligatoria (CAT-06)

Segundo ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Filtro de "Grupo"** además de categoría — SIAP tiene dos niveles de clasificación
  (especialidad + grupo) para procedimientos; AUREA solo tiene uno (`catalog.category`). Si se
  necesita el segundo nivel, es una historia de modelado de catálogo aparte.
- **Un precio de servicio con vigencia desde hoy no es elegible para un ajuste masivo hoy mismo**
  (ver la historia, sección "Supuestos") — es una limitación real del mecanismo de precios
  versionados, no específica de esta historia; afecta también a `setPrice` de a uno.
- **Deshacer una actualización masiva ya aplicada** — SIAP tampoco lo tiene.
- **Guardar un "borrador" de vista previa** que se pueda aplicar más tarde sin recalcular contra
  el estado actual del catálogo.
- **`CAT-07`** (costos y márgenes) — sigue pendiente, posiblemente ya parcialmente cubierto por la
  pantalla de Procedimientos de SIAP; hay que verificar antes de escribir la historia.

## HU-130 — Costos y comisiones por procedimiento (CAT-07)

Tercer ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Edición genérica de servicio** (nombre, código, categoría, duración) — AUREA no tiene (y
  nunca tuvo) un `updateService`; solo `createService`, `setPrice` y habilitar/deshabilitar por
  sucursal. Esta historia agregó `updateServiceCosts`, acotada a los cuatro campos de
  costos/comisiones, sin resolver la deuda más amplia.
- **Cálculo o campo de "margen"** — el ítem original del backlog lo sugería, pero SIAP no lo tiene
  en esta pantalla (ni en ninguna otra relevada hasta ahora). No se construyó; si en el futuro
  aparece evidencia de que SIAP sí lo calcula en otro lugar, se revisa.
- **"Ventas sugeridas" (upselling/cross-selling)** — sección real de SIAP en la misma pantalla de
  edición del procedimiento, pero es una recomendación de tratamientos relacionados, no un dato de
  costo ni de precio. Queda como requisito separado, no relevado todavía en detalle.
- **Reportes de rentabilidad** que usen estos cuatro campos (p. ej. "cuánto costó esta sesión" o
  "cuánto se pagó de comisión este mes") — esta historia solo guarda el dato, no lo consume.

## HU-131 — Anular cobro (nota de crédito) y reapertura de caja en pantalla

Cuarto ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Reembolso online** (`payments.refund.write` → `refundBalancePayment`, sobre
  `payments.payment_intent`) sigue sin pantalla. Vincularlo correctamente a una fila del estado de
  cuenta del paciente requiere investigar la relación entre `payment_intent` y `finance.payment`
  (no hecho todavía) — construirlo sin esa investigación sería una vinculación a medias.
- **"Conciliación de medios de pago" y "transferencias entre cajas"** — no se encontró evidencia
  de ninguna de las dos en el relevamiento en vivo del 2026-12-26 (ni pantalla, ni reporte, ni
  menú, revisando `Administración → Caja`, `Sucursal → Caja` e `Informes → Caja` completos). Puede
  que no existan como función separada en SIAP, o que vivan en otro lugar no explorado. No
  construir nada sin volver a relevar.
- **Elegir entre varias cajas cerradas antiguas para reabrir** — solo se ofrece la última cerrada
  de la sucursal, igual que el "periodo anterior" (singular) de SIAP. Si en el futuro se necesita
  reabrir una caja más vieja, es una decisión de producto aparte (probablemente no deseable: abre
  la puerta a reescribir historia contable ya cerrada hace tiempo).

## HU-132 — Compras con proveedor y costo, y valorizado de stock por lote

Quinto ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Orden de compra con aprobación**, como documento separado de la recepción — no se encontró
  evidencia en el relevamiento en vivo del 2026-12-26 de `Utilidades → Módulo de Insumos`. SIAP
  combina compra y recepción en un único paso.
- **Costo promedio ponderado por insumo** — tampoco hay evidencia: el reporte "Valorizado de
  Stock" de SIAP valúa cada lote a su propio precio de compra (costeo por lote), no promedia. Si
  en el futuro se necesita un costo único por insumo para otro fin (p. ej. margen estándar), es
  una decisión de producto aparte, no derivable de SIAP.
- **Migrar `inventory.product.supplier` (texto libre, `HU-109`) a la maestra de proveedores
  nueva** — son conceptualmente distintos (proveedor habitual declarado en el producto vs.
  proveedor real de una compra puntual, que puede variar lote a lote). Unificarlos sin confirmar
  contra SIAP si corresponde sería una decisión de diseño no validada.
- **Pantalla de "Entrega" de insumos desde un depósito central a sucursales** — vista en el
  relevamiento (link dentro de `Administración de Insumos`) pero AUREA no modela un depósito
  central separado de sucursal todavía; es un cambio de modelo más grande, no parte de esta
  historia.

## HU-133 — Reportes de inventario (REP-11)

Sexto ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Costeo por lote del consumo** — el reporte de consumo valúa al costo vigente del producto
  (`inventory.product.cost_minor`), no al costo del lote específico consumido (que existe desde
  `HU-132`, `inventory.lot.unit_cost_minor`). Usar el costo del lote introduciría un tercer
  criterio de costeo en el módulo de reportes (que ya usa el costo vigente del producto en
  `profitability`/`profitabilityByService`) — si en el futuro se decide migrar todo el módulo a
  costeo por lote, es un cambio más grande y consciente, no algo para resolver de paso acá.
- **Entrega desde depósito central** — igual que en `HU-132`, AUREA no modela depósito central;
  el "Entregado"/"Usuario Entrega" de los reportes de SIAP no tiene equivalente.

## HU-134 — Reportes de clientes: cohortes, riesgo y ranking por facturación (REP-10)

Séptimo ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Ranking por referidos** — SIAP sí lo calcula (visible en la ficha de cada cliente:
  "Referidor: N de 11522"), pero AUREA no tiene ningún campo que capture quién refirió a quién.
  `crm.patient.origin` es texto libre de canal de adquisición ("Whatsapp", "Instagram @cuenta"),
  no una referencia a otro paciente. Requiere una historia previa de captura de datos (agregar
  `referred_by_patient_id` a `crm.patient` y el campo correspondiente en el alta del paciente)
  antes de poder construir el reporte — no se inventa el cálculo sobre un dato inexistente.
- **Curva de retención mes a mes por cohorte** — se construyó solo "retenido alguna vez" (sí/no
  por paciente), porque SIAP no muestra evidencia de una curva y el requisito funcional dice
  "cohortes", no "curva de retención por cohorte". Si en el futuro se pide una curva mes a mes,
  es una decisión de producto aparte.
- **Umbral configurable de "clientes en riesgo"** — se usa 360 días fijo, igual que la regla
  relevada de "Cartera Pasiva" de SIAP (no hay evidencia de que sea configurable ahí tampoco).

## HU-135 — Línea de tiempo unificada del cliente (CLI-09)

Octavo ítem de `docs/backlog-siap/`. Queda fuera de esta historia, documentado como pendiente:

- **Filtrar la línea de tiempo por tipo de evento** (solo turnos, solo pagos, etc.) — SIAP
  tampoco tiene esta vista unificada para comparar, y el requisito funcional no lo pide
  explícitamente. Es una mejora de usabilidad, no el requisito literal.
- **Documentos cuyo dueño no es directamente el paciente** (adjuntos a un turno o a una venta) —
  no aparecen en la línea de tiempo porque ya están representados por ese turno o esa venta;
  listarlos aparte sería duplicar el evento.

## HU-136 — Estado "disconforme" del cliente (CLI-06)

Queda fuera de esta historia, documentado como pendiente:

- **Reclasificar clientes `inactive` existentes** en `inactive`/`dissatisfied` — no hay dato de
  origen en AUREA para inferir cuáles eran "baja comercial" y cuáles "disconforme" en SIAP; la
  reclasificación la tiene que hacer el negocio, cliente por cliente.
- **Regla de bloqueo de contacto o de campañas para `dissatisfied`** — SIAP no muestra ningún
  vínculo entre ese estado y un bloqueo (el único estado con esa regla explícita es "no
  contactar"); agregarlo sería inventar un requisito.

## 2026-12-26 · Relevamiento en vivo de SIAP: cuatro ítems sin evidencia suficiente para construir

Durante el relevamiento de `CLI-06`/`VTA-12`/`VTA-13` (misma instancia de SIAP, cliente real
`CORIA, JESICA`, id `15544`) se revisaron también otros ítems del backlog que aparecían como
"parcial" o "no existe" en `docs/cobertura-requisitos.md`. Para estos cuatro, el relevamiento no
encontró evidencia suficiente para construir nada sin inventar la regla (regla 2 de AGENTS.md);
quedan documentados acá en vez de en una historia, para no perder lo relevado:

- **`COM-05` (ventanas de envío por canal, horario/zona horaria configurable)** — la única
  pantalla de configuración de WhatsApp (`/admin/index.php?action=whatsapp_settings`) tiene un
  solo horario fijo ("Hora de recordatorio automático de turnos", 08:00) y tres plantillas de
  mensaje editables. No hay ningún mecanismo general de horario/zona horaria por canal visible.
  No se construye sin relevar más (p. ej. si existe en otra pantalla no visitada).
- **`REG-04`/`REG-11` (lógica condicional entre campos de una ficha, alertas por respuesta)** —
  en la Ficha Médica (`/do.php?controller=client&screen=medical_history&...`) el campo "¿Cual
  DIU?" está siempre visible sin importar la respuesta de "¿Usa DIU?" (no es condicional), y no
  se observó ningún banner de alerta para los campos de riesgo respondidos. La evidencia es
  débil (la mayoría de los campos del cliente relevado estaban sin responder), pero no respalda
  construir ninguno de los dos mecanismos.
- **`VTA-14` (listado general de presupuestos/ventas con filtros, separado del listado por
  cliente)** — el dashboard comercial (`/do.php?controller=commercial&screen=user&...`) es un
  tablero de KPIs/gráficos (convertidos/pendientes/anulados, evolución, producción), no un
  listado filtrable. Un intento de drill-down (`action=salesDetail&detail=ventas`) devolvió una
  página vacía para el rango de fechas probado. No se confirmó que exista como pantalla propia,
  distinta del listado por cliente (ya cubierto) y de `REP-06`.
- **`VTA-15` (ajuste posterior de venta)** — no se encontró ninguna opción de este tipo en la
  pantalla de detalle de una venta ya convertida (solo "Duplicar", "Facturar", "E-Mail",
  "Imprimir", "Volver").

## HU-137 — Duplicar presupuesto y enviarlo por correo (VTA-12, VTA-13)

Queda fuera de esta historia, documentado como pendiente:

- **Adjuntar un PDF real al correo** — hoy el cuerpo es un resumen en texto plano; no se confirmó
  si SIAP adjunta un PDF real al hacer clic en "E-Mail" o solo muestra una vista HTML. Se deja
  para cuando se releve con certeza.

## HU-138 — Integridad encadenada de la bitácora (AUD-06)

Queda fuera de esta historia, documentado como pendiente:

- **Alertar automáticamente ante una ruptura** — `pnpm audit:verify-integrity` sale con código de
  error si encuentra una ruptura, listo para que un cron/orquestador externo dispare la alerta;
  la alerta en sí (a quién avisa y por qué canal) no está construida.

## 2026-12-26 · Prueba existente intermitente encontrada de paso, sin relación con `HU-138`

Al correr `pnpm test` completo para `HU-138` apareció, además del rojo ya conocido de
`boundaries.test.ts`, una segunda falla intermitente en
`apps/api/src/scheduling.test.ts > alcance de cartera en agenda (HU-095)`: un turno de prueba
agendado a `manana.getTime() + 3h` (`manana = new Date(Date.now() + 86_400_000)`, que arrastra la
hora real del momento en que corre la suite, no medianoche) puede superponerse con otro turno de
una `it` anterior agendado a una hora fija (`fecha`, mañana a las 14:00 UTC), dependiendo de qué
hora sea cuando se corre la suite — confirmado que la falla existe también en `main`, **antes**
de cualquier cambio de esta historia (se reprodujo con `git stash`). No se investigó ni se
corrigió acá: es deuda de la fecha fija/relativa del archivo de pruebas de agenda, no algo que
toque esta historia.

## HU-139 — Retención y purga de la bitácora (AUD-07)

Queda fuera de esta historia, documentado como pendiente:

- **No hay plazo de retención de fábrica para `audit`** — a diferencia de `records`,
  `documents`, `sales` y `messages`, que traen un plazo por defecto con fundamento legal citado
  (`0020-retention.sql`), no se inventó uno para la propia bitácora: no hay una norma conocida
  que fije ese número. Hasta que un negocio no configure su propia política con
  `PUT /v1/retention/policies` (`entity: "audit"`), la purga programada no hace nada. Si en algún
  momento se decide un plazo de fábrica, agregarlo ahí.
- **Sin botón manual para disparar la purga de la bitácora** — igual que `sweepRetention`, solo
  corre programada desde el worker (`audit.retention_sweep`); no hay endpoint HTTP para correrla
  a demanda.

## HU-140 — Exportación de auditoría (AUD-08)

Queda fuera de esta historia, documentado como pendiente:

- **`AUD-02` sigue sin filtro por sucursal** — `GET /v1/audit/log` (construido en esta historia
  para que la exportación tenga algo con qué "coincidir") filtra por entidad, actor, acción y
  fecha, pero `audit.log` no guarda en qué sucursal ocurrió cada hecho. Agregarlo implica tocar
  cada llamador de `record()` en todos los módulos del proyecto — un cambio bastante más grande
  que esta historia, y que no bloquea la exportación filtrada que pide `AUD-08`.
- **Tope de 10.000 filas por exportación** — decisión de este agente, no citada en el documento
  funcional, para que una exportación no agote memoria de un tirón sobre una bitácora que puede
  crecer indefinidamente. Si una auditoría externa necesita más, hoy se tiene que paginar por
  fecha (`from`/`to`) y pedir varias exportaciones; si eso resulta insuficiente, revisar.

## HU-141 — Fusión de duplicados (CLI-04)

Queda fuera de esta historia, documentado como pendiente:

- **Siete módulos no se repuntan en la fusión** — `finance`, `payments`, `plans`, `portal`,
  `comms`, `engagement` y `retention` también tienen columnas `patient_id` apuntando al paciente
  fusionado, pero el requisito funcional solo menciona historial, turnos, ventas y documentos.
  Si se decide que la fusión también debe cubrirlos, es una ampliación de alcance explícita, no
  algo que esta historia haya dejado a medias en silencio.
- **Un alias no bloquea actividad nueva** — se puede seguir agendando turnos, facturando o
  creando fichas contra un paciente que ya es alias de otro; el requisito no pide impedirlo y
  `scheduling`/`sales` hacen su propio chequeo de estado de paciente por SQL directo, no a través
  de `crm`. Si aparece el caso real, hay que decidir si se bloquea ahí.
- **No hay fusión de más de dos pacientes a la vez** — cada llamada fusiona un par; fusionar un
  grupo de N duplicados requiere N-1 llamadas secuenciales. No se construyó un endpoint de lote
  porque el requisito no lo pide y la vista de duplicados no fue parte de este alcance.
- **Corrección de conteo en `cobertura-requisitos.md`** — la fila `CLI` ya marcaba `CLI-04` como
  `✅` antes de esta historia, sin que estuviera construido (el único `🔴` que la fila reconocía
  era `CLI-14`, grupos familiares). Esta historia corrige esa fila para que `CLI-04` sea `✅` por
  estar realmente construido, no por arrastre de un conteo previo erróneo.

## 2026-12-26 — `ORG-08`, `ORG-10`, `REP-12`: diferidos por no existir en SIAP (`ADR-025`)

Antes de escribir sus historias se inspeccionó el SIAP real siguiendo la metodología vigente
(relevar la pantalla antes de clonarla, nunca confiar solo en el análisis funcional). Resultado:
ninguno de los tres existe — "Sucursales y consultorios" no tiene concepto de agrupación ni
permisos por grupo, no hay ningún panel consolidado multi-sucursal en toda la aplicación, y
"Informes" es un catálogo fijo de reportes predefinidos sin constructor. Construirlos violaría la
regla explícita del proyecto de no agregar nada que SIAP no tenga. Se documentó en `ADR-025` y
pasaron de `🔴` a `⚪` en `cobertura-requisitos.md`; se marcaron resueltos (no construidos, sino
descartados) en `docs/backlog-siap/pendientes-priorizados.md`.

## 2026-12-26 — `CPL` (copiloto de IA) excluido de la medición de paridad (`ADR-026`)

A diferencia de `ORG-08/10`/`REP-12`, acá el motivo no es que SIAP tenga la pantalla y falte
código: SIAP no tiene copiloto de IA en absoluto, así que medir `CPL-01/02/05/06` contra "qué le
falta a SIAP clonar" es un error de categoría. Pasan a `⚪` pero quedan abiertos a construirse como
producto nuevo — no descartados, solo fuera de este conteo. Si en algún momento se decide invertir
ahí, es una decisión de roadmap aparte, con su propia historia y priorización.

## 2026-12-26 — `COM-05` diferido por no existir en SIAP (`ADR-027`)

Se revisó WhatsApp (Configuración, Instancias) y los 23 eventos automáticos de email en el SIAP
real: ningún canal tiene ventana de envío configurable por negocio, solo horarios fijos por
evento (algunos inmediatos, algunos "todas las noches"), sin zona horaria ni reprogramación.
`COM-05` pasa a `⚪`. Nota aparte, no resuelta por este ADR: `inQuietHours`/`adjustForQuietHours`
en `packages/modules/comms/src/domain/message.ts` ya tiene un horario de silencio para marketing,
pero hardcodeado (21-9 UTC) en vez de leído de `app.setting` — viola la regla de no hardcodear
configuración de negocio. Queda como deuda técnica a corregir en otra oportunidad, sin agregar la
ventana por canal que SIAP tampoco tiene.

## 2026-12-26 — `CLI-14`, `PLN-08`, `PLN-10` diferidos por no existir en SIAP (`ADR-028`)

Se revisó "Grupos de pacientes" y la ficha de datos de un cliente (sin vínculo familiar con
facturación/contacto compartido) y el combo "Cambiar estado" de un tratamiento con sesiones (sin
transferir ni congelar entre sus 10 estados posibles). Los tres pasan a `⚪`. `PLN-07`
(vencimiento) no se difiere: SIAP tiene los estados "Vencido"/"Suspendido por vencimiento" como
antecedente parcial manual, así que queda en `🟡` para evaluarse como mejora de lo ya existente,
no como feature inexistente.

## 2026-12-26 — `REG-04`, `REG-11`, `FIN-19`, `FIN-20`, `VTA-15` diferidos por no existir en SIAP (`ADR-029`)

Se completó el relevamiento en vivo de los últimos gaps funcionales pendientes tras `HU-141`. Se
revisó el constructor de fichas médicas (Administración → Operación → "Ficha medica"): 27 campos
independientes, sin lógica condicional entre campos ni alertas configurables por respuesta
(`REG-04`, `REG-11`). Se revisó Administración → Caja y la pantalla operativa de Caja
(`/do.php?controller=cashier`): es un registro de movimientos por método de pago, "Transferencia"
es solo un método de pago más, no existe conciliación contra banco/proveedor ni transferencia
entre cajas con doble registro y confirmación de recepción (`FIN-19`, `FIN-20`). Se revisó un
presupuesto convertido en venta (`#5874`, estado CONVERTIDO): la pantalla queda de solo lectura
(Ver/E-Mail/Imprimir/Facturar/Mercado Pago/Duplicar), sin edición de líneas (`VTA-15`). Los cinco
pasan de `🔴` a `⚪`. Con esto se cierra el relevamiento completo de los gaps detectados tras
`HU-141`: no queda ningún punto funcional sin verificar contra SIAP real. El único `🔴` restante
(`COB-10`) es un gap técnico (falta la cola de reintentos fiscales en el código), no uno
funcional, así que no requiere relevamiento en SIAP.

## 2026-12-26 — `COB-10` construido: cola de reintentos fiscales (`HU-142`)

`finance.fiscal_invoice_attempt` guarda el intento rechazado (venta, intentos, último error) hasta
que se reintenta con éxito, momento en el que se borra. No hay reintento automático programado
(cron/worker): el requisito pide poder reintentar, no que el sistema lo haga solo — un reintento
automático queda fuera de alcance de `HU-142`, anotado acá por si en el futuro se decide agregar
uno. Tampoco queda historial de intentos ya resueltos (se borra al emitir con éxito) — si en algún
momento hace falta auditar cuántas veces rechazó el proveedor antes de un éxito, hoy esa
información no se conserva más allá del último rechazo. Con esto ya no queda ningún `🔴` en
`docs/cobertura-requisitos.md`.

## 2026-12-26 — `RT-10` parcialmente construido: cursor en el listado de clientes (`HU-143`)

`GET /v1/crm/patients` ahora pagina por cursor (`(full_name, id)` keyset), no por `offset` — es
el listado que el propio requisito usa como ejemplo ("con 50.000 clientes cargados"). El resto de
los listados por `LIMIT`/`OFFSET` del sistema (bitácora de auditoría, listado de negocios de
plataforma, segmentos de `engagement`, varios reportes) **no se tocaron**: convertir "todos los
listados", como pide la letra completa de `RT-10`, a la vez hubiera sido una sola historia
gigante sin verificación intermedia. Quedan como la continuación pendiente de `RT-10`, con
`encodeCursor`/`decodeCursor` (`@aurea/kernel`) ya disponibles para que no haya que reinventar el
formato de cursor cada vez.

## 2026-12-26 — `PLT-02`/`PLT-03` construidos: cruce de tenant por host en el guardián (`HU-144`)

El guardián de sesión (`apps/api/src/server.ts`) ahora llama a `resolveTenantByHost` con el host
de la petición cuando hay uno, y rechaza con `403` si ese host tiene una ruta registrada que
apunta a un negocio distinto del `x-tenant-id` declarado. Un host sin ruta (tenants sintéticos de
prueba sin fila en `platform.tenant`, llamadas directas por IP) no tiene nada contra qué cruzar:
sigue el camino de siempre, sin romper la batería de pruebas existente. Con esto se cierra el
último ítem de la lista de gaps técnicos detectados tras `HU-141` (`COB-10` con `HU-142`, `RT-10`
parcial con `HU-143`, `PLT-02`/`PLT-03` con esta historia). Deliberadamente fuera de alcance:
sacar `x-tenant-id` del contrato y resolver el negocio _solo_ por host — cambio mucho más grande,
no es lo que este gap necesitaba.

## 2026-12-27 — `VTA-14` construido: listado general de presupuestos y ventas (`HU-145`)

`GET /v1/sales/quotes` y `GET /v1/sales/sales` agregan el listado general que faltaba (filtros por
estado, fecha, sucursal, asesor, cliente; total exacto sobre todo lo filtrado, no solo la página
visible). Gatean con `requirePermission("sales.quote.create")` porque no existe todavía un permiso
de solo lectura en el catálogo de `sales` — si se agrega uno en el futuro, migrar estas dos rutas.
El resto de los `GET` del módulo (`GET /v1/sales/quotes/:id`,
`GET /v1/sales/patients/:id/sales`) sigue sin `requirePermission` ni restricción de cartera,
comportamiento preexistente no tocado por esta historia. Con esto quedan 4 requisitos `🟡`
parciales en todo `docs/cobertura-requisitos.md`: `RT-10` (paginación por cursor, acotada a
clientes), `PLN-07` (vencimiento de planes sin automatismo) y `VTA-11` (devolución de línea de
venta, hoy solo hay reversa de pago).

## 2026-12-27 — `PLN-07` construido: vencimiento automático de planes con aviso previo (`HU-146`)

Dos trabajos programados nuevos en `apps/worker`: `plans.send_expiry_notices` (aviso
transaccional único por plan, solo con saldo disponible, 7 días antes por defecto — parámetro de
la función, no configuración de negocio, ver la historia) y `plans.expire` (pasa `status` a
`'expired'` en los planes vencidos, con evento y bitácora). El bloqueo de consumo por fecha vencida
ya existía desde antes (`assertNotExpired`) y no cambió. Con esto quedan 3 requisitos `🟡`
parciales en todo `docs/cobertura-requisitos.md`: `RT-10` (paginación por cursor, acotada a
clientes) y `VTA-11` (devolución de línea de venta, hoy solo hay reversa de pago).

## 2026-12-27 — `VTA-11` construido: devoluciones de venta (`HU-147`)

`POST /v1/sales/sales/:id/returns` registra una devolución total o parcial con motivo obligatorio,
sin tocar la venta original: queda en `sales.sale_return` (tabla nueva) y el efecto en dinero es un
asiento compensatorio en `finance` (acredita al paciente, debita ingresos), en la misma transacción
que abre `sales`. Las devoluciones parciales se acumulan contra el total de la venta; superar lo
disponible o devolver una venta ya anulada se rechaza con `409`. Permiso nuevo
`sales.sale.return` (alcance `cartera`), solo de catálogo, igual criterio que
`sales.sale.cancel` — no asignado a ningún rol por defecto. Con esto queda un solo requisito `🟡`
parcial en todo `docs/cobertura-requisitos.md`: `RT-10` (paginación por cursor, acotada a
clientes), nada más.

## 2026-12-27 — `RT-10` avanza: cursor en los listados de mayor crecimiento (`HU-148`)

Cuatro listados con crecimiento sin tope natural pasan de `LIMIT`/`OFFSET` (o sin paginación) a
cursor: `audit.searchLog` (una fila por acción auditable; pierde el `total` exacto — recalcularlo
sobre una tabla sin tope es el mismo costo que `RT-10` evita), `iam.listSessions` (una fila por
sesión de login, sin tope de expiración automática), `staff.listSettlements` (una fila por
liquidación de profesional) e `integrations.listWebhookDeliveries` (una fila por intento de
entrega). Bug real encontrado durante las pruebas: `new Date(...).toISOString()` trunca la
precisión de microsegundos de Postgres a milisegundos al construir el cursor — con varias filas
insertadas en la misma transacción (mismo `now()`, idéntico `created_at`), la truncación hacía que
la comparación `(created_at, id) < (cursor)` excluyera esas filas de la página siguiente. Se
corrigió llevando el valor crudo como texto (`created_at::text`) en vez de recodificarlo en JS —
el texto de un `timestamptz` conserva la precisión completa y se puede volver a castear sin
pérdida. El resto de los listados del sistema con `LIMIT` fijo (seguimientos de `engagement`,
facturas de `billing`, listas de espera/turnos sin asignar de `scheduling`, aprobaciones de `iam`)
tienen un techo natural por paciente/sucursal/período — no es el riesgo de "50.000 filas" que
`RT-10` señala, quedan como la próxima continuación si se decide perseguir la letra completa del
requisito ("todos los listados"). `RT-10` sigue `🟡` por eso: es el único requisito parcial que
queda en todo el relevamiento.

## 2026-12-28 — encontrado durante auditoría de calidad: moneda hardcodeada en la capa de

aplicación (`HU-149`)

`HU-127` había corregido el hardcodeo de moneda solo en la capa de interfaz
(`monedaDelTenant(request.headers)`); la capa de aplicación de `finance`, `payments`, `billing` y
`platform` seguía con literales `"ARS"` (`?? "ARS"`, y en `payments` directamente sin mirar el
parámetro). Riesgo real verificado, no hipotético: con el negocio configurado en una moneda
distinta de ARS, un cargo y un cobro del mismo cliente podían quedar en dos cuentas corrientes
distintas (`patient:<id>:USD` vs. `patient:<id>:ARS`), cada una con un saldo que nunca cierra con
el otro. Corregido sacando todos los valores por default de `finance` (`ensureAccount`,
`postJournal`, `chargeForSale`, `chargePenalty`, `registerPayment`, `patientAccountCode`,
`branchCashCode`, `collections.reversePayment`) y agregando `resolveSettingsAnonimo` en `org` para
los dos llamadores sin `request.headers` (webhook de Mercado Pago, portal del paciente, penalidad
de cancelación del worker). Detalle completo en `docs/historias/HU-149-moneda-en-la-capa-de-aplicacion.md`.

Quedó fuera de esta historia, documentado en sus Supuestos: `finance.cash_session.currency` sigue
sin setearse explícitamente en `openCashSession` (usa el default `'ARS'` de la columna) — no parte
ninguna cuenta en dos porque `openCashSession` no construye códigos de cuenta con la moneda, es
solo un campo informativo en `cashSummary`, pero es la misma clase de bug y alguien debería
cerrarlo si se habilita una segunda moneda real.

## 2026-12-28 — encontrado durante auditoría de calidad: catálogo sin edición general ni baja de

procedimiento (`HU-150`)

El módulo de catálogo tenía alta, edición de precio, edición de costos/comisiones y disponibilidad
por sucursal de un procedimiento, pero ningún camino para corregir nombre/duración ya cargados ni
para discontinuarlo sin borrarlo. `PATCH /v1/catalog/services/:id` lo resuelve con el mismo patrón
que `scheduling.professionals/:id`: `active` en el body es alta/baja, si no es edición general.
Usa la columna `catalog.service.active` que ya existía sin uso de escritura, mismo permiso
`catalog.service.write` que el resto de las mutaciones del servicio, sin permiso nuevo. Detalle
completo en `docs/historias/HU-150-catalog-service-editar-baja.md`.

## 2026-12-28 — encontrado durante auditoría de calidad: plantillas de comunicación sin edición

general ni baja (`HU-151`)

El módulo de comunicación tenía alta y listado de plantillas, pero ningún camino para corregir
`subject`/`body`/`kind` de una plantilla ya creada, ni para dejar de usarla sin borrarla.
`PATCH /v1/comms/templates/:id` lo resuelve con el mismo patrón que `catalog.service/:id`
(HU-150): `active` en el body es alta/baja, si no es edición general de `kind`/`subject`/`body`
(no `code` ni `channel`, que identifican la plantilla). Usa la columna `comms.template.active` que
ya existía sin uso de escritura, mismo permiso `comms.template.write` que el resto de las
mutaciones de la plantilla, sin permiso nuevo. Se agregó `@aurea/module-audit` como dependencia
del módulo `comms` (no la usaba hasta ahora). Detalle completo en
`docs/historias/HU-151-comms-plantillas-editar-baja.md`.

## 2026-12-28 — encontrado durante auditoría de seguridad: `check-headers` y `check-secrets` no

existían (`HU-152`)

`docs/seguridad.md` §3 decía que estas dos verificaciones bloqueaban el merge; no existía ni el
script ni ninguna cabecera de seguridad en la API. Resuelto en `HU-152` escribiendo las cabeceras
a mano en `apps/api/src/server.ts` (no con `@fastify/helmet`: sin acceso de red en este entorno
para instalarlo) y un `check-secrets` por heurística sobre `git ls-files`. Queda pendiente:

- Reemplazar el hook de cabeceras manual por `@fastify/helmet` cuando haya acceso de red — mismo
  contrato, ninguna prueba debería cambiar.
- `check-secrets` solo escanea el árbol de trabajo actual, no el historial de git. Un escaneo de
  historial completo es un trabajo propio, más grande, y queda fuera de esta ronda.
- El resto del checklist de `docs/seguridad.md` §5 (penetración externa contratada, simulación de
  brecha, validación de esquema sistemática por ruta en los 23 módulos) sigue sin hacerse — son
  explícitamente fuera de alcance de esta ronda de seguridad, no una tarea olvidada.

## 2026-12-28 — encontrado durante auditoría de seguridad: `pnpm audit` no corría en ningún lado

(`HU-153`)

`docs/seguridad.md` lo daba por hecho como verificación bloqueante. Resuelto agregando
`check:audit` (`pnpm audit --audit-level=high`) a `pnpm verify`. Sin vulnerabilidades conocidas al
momento de cerrar la historia. Pendiente: una corrida futura puede encontrar una vulnerabilidad
nueva sobre una dependencia ya fijada hoy sin que cambie el código — es el comportamiento
esperado, no un hallazgo nuevo a anotar acá cuando pase.

## 2026-12-28 — encontrado durante auditoría de seguridad: sin límite de solicitudes en

autenticación (`HU-154`)

Solo existía el bloqueo de cuenta tras cinco intentos fallidos; nada frenaba probar contraseñas
contra muchas cuentas, o el volumen puro contra `password-reset`/`invite`. Resuelto con un límite
en memoria por IP y por ruta (`apps/api/src/rate-limit.ts`), sin `@fastify/rate-limit` por falta
de acceso de red. Pendiente:

- El límite es por proceso, no distribuido: con más de una instancia de la API detrás de un
  balanceador, el límite real es `10 × instancias`, no 10 globales. Necesitaría un almacén
  compartido (Redis u otro) para ser exacto con más de un proceso.
- Reemplazar por `@fastify/rate-limit` cuando haya acceso de red — mismo contrato.
- No se midió ni se limitó el resto de la API (rutas autenticadas): decisión deliberada, no deuda
  — aplicar un límite sin medir ese tráfico sería optimizar sin medir (`AGENTS.md`).

## 2026-12-28 — agregado el pipeline de CI (`HU-155`), con dos pendientes importantes

`.github/workflows/verify.yml` corre `pnpm verify` completo en cada push/pull request, con un
Postgres de servicio. Dos cosas a resolver pronto, ambas documentadas en la historia:

1. **Prioridad alta — `pnpm lint` tiene 29 errores preexistentes, ajenos a esta ronda de
   seguridad.** Son de formato de tablas Markdown en historias viejas (`HU-002`, `HU-026`,
   `HU-027`, `HU-029`, entre otras — confirmado corriendo `pnpm lint` sobre `main` antes de tocar
   nada de `HU-152`-`HU-155`). Esto deja el pipeline nuevo prácticamente inútil (sale rojo desde
   el primer push) hasta que alguien corra `biome check --write` sobre esos archivos y revise que
   el resultado siga siendo legible, o se decida excluir `docs/historias` del formateador de
   Markdown en `biome.json` a propósito.
2. **El pipeline no se vio correr de verdad en GitHub Actions todavía.** Se probó cada paso por
   separado contra un Postgres real equivalente; falta la confirmación de una corrida real.

## 2026-12-28 — resuelto el punto 1 de arriba: `pnpm lint` en verde (chore, sin historia)

Se corrigieron los 29 errores preexistentes con `biome check --write .` (28 automáticos) más un
`void refresco;` manual en `apps/web/src/paginas/Inventario.tsx` (mismo guard que ya usaba
`Ajustes.tsx` para un efecto que depende de una variable solo como disparador). Sin cambios de
comportamiento — formato de Markdown y orden de imports. Confirmado con `pnpm verify` completo.
Sigue pendiente el punto 2 (confirmar la primera corrida real en GitHub Actions) y, al correr esa
suite, aparecieron dos fallos intermitentes ya presentes en `main` sin relación con este cambio
(confirmado comparando contra `main` limpio): `scheduling.test.ts` ("alcance de cartera…", 500 en
vez de 404) y otro test de `platform` sobre reporte de consumo mensual. No se investigaron a
fondo — quedan anotados acá para quien retome `pnpm test` y los vea fallar de nuevo.

## 2026-12-28 — panel de administración: módulos por negocio ya tiene pantalla (`HU-156`)

Resuelto: la consola no tenía forma de activar/desactivar módulos de un negocio aunque la API ya
lo permitía. Pendiente real que queda:

- El toggle del panel es por todo el negocio, no por sucursal — la API soporta `branchId`, el
  panel de superadmin no tiene hoy ningún otro control por sucursal para justificar agregarlo acá
  solo.

## 2026-12-28 — feature flags: faltaba `GET` y `setFlag` no era upsert (`HU-157`)

Resuelto: se agregó `listFlags`/`GET /v1/platform/flags` y se corrigió `setFlag` para actualizar
en vez de violar la unicidad `(key, tenant_id)`. Pendiente real que queda:

- No hay forma de borrar un flag (ni API ni panel) — desactivarlo es la vía equivalente hoy.
- No hay catálogo cerrado de claves conocidas por el código: cualquier texto válido por patrón es
  una clave aceptada, con o sin efecto real en algún módulo.

## 2026-12-28 — cierre de cuenta y exportación: ya tienen pantalla (`HU-158`)

Resuelto: el panel ya podía pedir cierre, cancelarlo y exportar los datos de un negocio. Pendiente
real que queda:

- No se puede elegir una fecha de cierre a mano, solo "días de gracia desde hoy" — igual límite
  que ya tenía la API desde `HU-037`.
- Pedir o cancelar un cierre no dispara ningún correo al negocio: `comms` no tiene suscriptor para
  ese evento todavía.

## 2026-12-28 — listado de errores por negocio: ya existe (`HU-159`)

Resuelto: `platform.error_log` solo tenía inserción y conteo agregado, sin forma de leer errores
individuales. Se agregó `listErrors`/`GET /v1/platform/tenants/:id/errors`, paginado por cursor
igual criterio que `HU-148`, y la pantalla en el panel. Pendiente real que queda:

- No hay filtro por ruta, código o fecha desde el panel — la función ya acepta `cursor`/`limit`,
  agregar filtros es una extensión futura si se necesita diagnosticar algo puntual.
