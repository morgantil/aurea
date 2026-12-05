# Estado del proyecto

> Único tablero. Se actualiza en cada commit que avance trabajo.
> Si algo no está acá, no está pasando.

**Última actualización**: 2026-12-05

## Dónde estamos

| Campo                  | Valor                                                        |
| ---------------------- | ------------------------------------------------------------ |
| Fase                   | **4 — administración**: reportes, planes y personal          |
| Repositorio de código  | ✅ https://github.com/morgantil/aurea (privado, rama `main`) |
| Entorno local          | ✅ `pnpm infra:up` levanta Postgres 17, MinIO y Mailpit      |
| Último hito            | **fase 3 cerrada** — fichas, archivos y comunicación         |
| Pasos del plan         | **31 de 49** (63 %)                                          |
| Pruebas                | **828 de 831** en verde (verificado contra base real el 2026-12-05; los 3 fallos son `check:boundaries`, bloqueado por la versión de Node, no por el producto) |
| Tablas con aislamiento | **105** verificadas por `check-rls` (verificado 2026-12-05)   |
| Permiso fino           | **102** endpoints de escritura (de 112) + **45** lecturas sensibles, verificado por `check-authz` y por prueba (2026-12-05) |
| Roles predefinidos     | `admin`, `recepción`, `profesional` — se siembran solos al dar de alta un negocio (2026-11-30) |
| Commits                | 199 tras esta historia (`git rev-list --count HEAD`). Todos pusheados a `origin/main`: dispara auto-deploy del frontend en Vercel; migraciones de producción y variables de entorno siguen pendientes, ver `pendientes.md` |

## Qué está listo

### Fundación (fase 0, cerrada con hito H0)

| Artefacto                                 | Estado                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| Relevamiento del sistema actual           | ✅ 10 documentos + 53 capturas                                                      |
| Análisis funcional v1.0                   | ✅ **Completo** — 243 requisitos de módulo + 14 reglas transversales (257 entradas) |
| Manual de arquitectura v1.0               | ✅ 13 secciones + anexo — pendiente revisión de Pablo                               |
| Modelo UX/UI                              | ✅ 11 páginas, 22 módulos                                                           |
| Flujo de codificación (49 pasos)          | ✅ completo                                                                         |
| Cumplimiento legal                        | ✅ `docs/cumplimiento.md` — **requiere validación de abogado**                      |
| Seguridad y modelo de amenazas            | ✅ `docs/seguridad.md` — 7 amenazas, controles por capa, respuesta a incidentes     |
| Decisiones registradas (ADR)              | ✅ **ADR-001 a 009**                                                                |
| Pruebas de concepto (paso 0.2)            | ✅ **4 de 4**: RLS con pooler · formularios · tiempo real · agenda UI               |
| Kernel técnico (paso 0.3)                 | ✅ dinero, prorrateo, IDs, contexto, módulos, eventos, idempotencia — **92,8 %**    |
| Base de datos y multi-tenencia (paso 0.4) | ✅ RLS forzada, outbox, `check-rls` y **16 verificaciones de aislamiento**          |
| Plataforma (paso 0.5)                     | ✅ alta de negocio por API, estados, módulos, flags, resolución por host, cierre con período de gracia y exportación completa (`HU-037`, 2026-12-02) |
| Organización (paso 0.6)                   | ✅ entidades legales, sucursales, configuración en cascada y terminología           |
| Identidad (paso 0.7)                      | ✅ argon2id, 2FA, sesiones revocables (individual y masiva) con listado por dispositivo, permisos con alcance y passkeys (`HU-039`/`HU-040`, 2026-12-02) |
| Auditoría, soporte y cuotas (paso 0.8)    | ✅ bitácora de solo inserción y sesión de soporte con consentimiento                |
| Interfaz base (paso 0.10)                 | ✅ login accesible, shell y selector de sucursal (Vite, ADR-009)                    |
| Observabilidad y trabajador (paso 0.11)   | ✅ id por solicitud, métricas, salud de dependencias y despachador de eventos       |
| Instalador y PWA (paso 0.13)              | ✅ `pnpm instalar`, manifiesto y service worker; acta en `docs/hito-h0.md`          |

### Módulos de negocio

| Módulo                          | Estado                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------- |
| Clientes (fase 1)               | ✅ alta con duplicados, búsqueda con trigramas, etiquetas y consentimiento      |
| Catálogo y precios (fase 1)     | ✅ servicios, precios con vigencia por sucursal y paquetes                      |
| Agenda (fase 1)                 | ✅ turnos sin superposición (restricción de exclusión), agenda y disponibilidad que respeta horario de atención, bloqueos y feriados, con sobrecupo por permiso (`HU-027`), reserva atómica de varios recursos a la vez (`AGE-04`/`HU-002`), series y recurrencias (`AGE-12`/`HU-041`), lista de espera (`AGE-13`/`HU-042`, 2026-12-02) — las tres con pantalla propia y alta de recursos (`HU-049`, 2026-12-03) —, y ahora `AGE-14`: al liberarse un turno se ofrece solo por WhatsApp al primero de la lista de espera que coincide en día, franja, profesional y servicio (`HU-057`, 2026-12-04) — cierra las 20 historias de `AGE` |
| Ventas (fase 2)                 | ✅ presupuesto, descuento con motivo y conversión con prorrateo exacto          |
| Finanzas (fase 2)               | ✅ libro inmutable de partida doble, cuenta corriente y caja con arqueo         |
| Cobros (fase 2)                 | ✅ imputación FIFO, recibos numerados y antigüedad de deuda                     |
| Fichas clínicas (fase 3)        | ✅ plantillas, firma inmutable, enmienda versionada y acceso auditado           |
| Archivos (fase 3)               | ✅ tipos cerrados, enlaces firmados con vencimiento **que ahora sí se sirven** (`HU-034`, 2026-11-30), borrado auditado, galería de fotos por tipo/profesional/tratamiento y versionado (`HU-035`/`HU-036`, 2026-12-02), retención programada (`HU-047`, 2026-12-03) — con pantalla propia: grilla de galería, comparación antes/después y anotaciones que versionan sin tocar la original (`DOC-04`/`DOC-05`/`HU-048`, 2026-12-03) — cierra las ocho historias de `DOC` |
| Comunicación (fase 3)           | ✅ cola con reintentos, supresión por consentimiento y bitácora, adaptador real de Twilio para WhatsApp (sandbox) y SMS (`HU-054`, 2026-12-04), despacho que corre solo cada minuto y recordatorios que se cancelan con su turno (`HU-055`, 2026-12-04), `COM-07` completo: el webhook de estado de Twilio marca "delivered"/"bounced" de verdad y un rebote duro suprime la dirección para siempre (`HU-056`, 2026-12-04), `COM-09` completo: el cupo de mensajes del plan ya bloqueaba el envío (desde antes, `billing.assertCanAdd`) y ahora también avisa al llegar al 80 % (`HU-058`, 2026-12-04), `COM-08` por API: un mensaje entrante de WhatsApp/SMS se resuelve por teléfono entre todos los negocios (misma cuenta compartida de Twilio que ya resuelve así el webhook de estado), queda en el hilo del paciente/canal correcto y se le puede responder desde el sistema con el mismo consentimiento y cupo de siempre (`HU-061`, 2026-12-05 — sin pantalla propia), y ahora adaptador real de correo (SendGrid): cada canal elige su propio proveedor de forma independiente, así que `email` ya no falla cuando Twilio está configurado para WhatsApp/SMS, que era lo que pasaba antes (`HU-064`, 2026-12-05) — el SMS en vivo sigue bloqueado hasta que exista un número propio, y la pantalla de la bandeja queda para otra historia, ver `pendientes.md` |
| Reportes (fase 4)               | ✅ los 6 reportes esenciales de `02-alcance-v1.md`: tablero/ingresos, turnos, servicios, saldos (en Cobros), control de caja, primeras consultas y rentabilidad por sesión |
| Planes y suscripciones (fase 4) | ✅ catálogo, límites por uso **bloqueados de verdad al exceder** (pacientes, sucursales, mensajes, archivos), cambio prorrateado y factura inmutable |
| Comisiones y personal (fase 4)  | ✅ devengo automático, derivador, honorario por categoría, reversa, liquidación quincenal, pago con asiento contable, reporte y pantalla propia — verificado contra base real (`HU-013`, `HU-026`) |
| Personal — ausencias (fase 4)   | ✅ los bloqueos (vacaciones, licencias) identifican los turnos ya agendados en conflicto, sin cancelarlos (`RRH-04`/`HU-043`, 2026-12-02) |
| Personal — fichaje (fase 4)     | ✅ entrada, salida y corrección autorizada que conserva el original (`RRH-05`/`HU-044`, 2026-12-02) — primera historia real del módulo `hr` |
| Personal — objetivos (fase 4)   | ✅ objetivo comercial por período y profesional, con avance calculado siempre desde las comisiones devengadas no revertidas, nunca cargado a mano (`RRH-06`/`HU-045`, 2026-12-02) |
| Personal — evaluación (fase 4)  | ✅ evaluación de desempeño por período, con criterios libres (nombre + puntaje 1-5) y evaluador siempre el usuario autenticado — cierra las ocho historias de `RRH` (`RRH-07`/`HU-046`, 2026-12-02) |
| Retención (fase 4)              | 🟡 plazos, bloqueo legal, anonimización, exportación y ejecución programada para pacientes (`HU-038`, 2026-12-02), extendida a documentos y mensajes cargados/enviados directo a un paciente (`HU-047`, 2026-12-03) — falta `sales`/`records`/`audit`, cada una bloqueada por una decisión de negocio, no por falta de tiempo (ver supuestos de `HU-047`) |
| Copiloto (fase 4)               | 🟡 diez consultas determinísticas contra datos reales, con verificación de que el modelo no invente cifras (`HU-050`, 2026-12-03, suma agenda de mañana/inasistencias/stock bajo/comisiones pendientes a las seis de origen) — sigue siendo un MVP de palabras clave, no el catálogo de métricas con permisos y trazabilidad formal que describe el análisis funcional |
| Pagos (fase 4)                  | ✅ pago del saldo total desde el portal con Mercado Pago (Checkout Pro), acreditado a la cuenta corriente solo al confirmar el webhook contra el proveedor — nunca a partir de su cuerpo solo —, reutilizando el mismo libro mayor (`finance.registerPayment`, método `online`) y el mismo patrón de resolución de negocio sin sesión que ya usa `portal.authenticate` (`POR-04`/`HU-053`, 2026-12-04 — primera historia real del módulo `payments`, antes un scaffold vacío), `COB-07`: `GET /v1/payments/reconcile` detecta un pago aprobado por Mercado Pago que no quedó reflejado (webhook perdido o fallido), operación de operador de plataforma (`HU-059`, 2026-12-04), `COB-06`: reembolso total o parcial con `finance.refundPayment` (espejo exacto del cobro, asiento compensatorio) y la cuota disponible controlada contra lo ya reembolsado (`HU-060`, 2026-12-04), `COB-01`: cada negocio puede guardar su propia credencial de Mercado Pago (por sucursal si quiere), cifrada en reposo (AES-256-GCM), con el token global como respaldo solo si nunca configuró nada — si configuró y la desactivó, el cobro se rechaza con un mensaje claro en vez de caer a una de prueba (`HU-062`, 2026-12-05), y ahora `COB-03`: reservar un servicio con política de seña (por negocio o por servicio puntual) devuelve el link de pago; si no se paga en 30 minutos, el trabajador libera el turno solo con el mismo `changeAppointmentStatus` de siempre — así todo lo que ya reacciona a una cancelación (recordatorios, lista de espera) sigue andando sin tocar nada (`HU-063`, 2026-12-05). Solo queda la factura fiscal (`COB-08`/`09`/`10`), bloqueada por AFIP |
| Trabajador — enganches automáticos (fase 5) | ✅ un turno que queda "attended" descuenta el stock del tratamiento solo, además de devengar la comisión que ya disparaba solo desde antes (`HU-012`, deuda cerrada en `HU-055`, 2026-12-04) — idempotente por turno, así la ruta manual y el trabajador no descuentan dos veces si los dos la llaman. Reprogramar un turno también cancela el recordatorio en cola del horario viejo, no solo cancelarlo (deuda encontrada y cerrada el mismo día, 2026-12-04) |

## En curso

| Quién  | Qué | Desde |
| ------ | --- | ----- |
| Claude | `HU-053` a `HU-063` ya pusheadas a `origin/main`. **Modo de trabajo desde el 2026-12-05 (pedido explícito del usuario, "apurado con terminarlo")**: avanzar historia por historia sin pedir confirmación en cada una; ante un bloqueo real (credenciales que solo el usuario puede dar, una decisión de negocio que no está en los documentos fuente), anotarlo en `pendientes.md` y seguir con la próxima sin esperar respuesta; si aparece un bug, corregirlo en el momento. `HU-064` (adaptador real de correo, SendGrid) lista, probada y documentada en el mismo commit. De `COB` solo queda la factura fiscal (AFIP) — ver `pendientes.md` | 2026-12-05 |

## Auditoría PO+QA (2026-11-29)

Encontrado y ya cerrado el mismo día: **17 de 20 módulos de negocio no verificaban sesión**, solo
confiaban en cabeceras (`x-tenant-id`/`x-user-id`) sin contraseña ni token detrás. Cualquiera podía
operar como cualquier usuario de cualquier negocio. `check-authz` (el control que debía detectarlo)
era un *stub* que siempre pasaba. Ver `ADR-011-guardian-de-sesion.md` y `docs/pendientes.md`.

Cerrado con un guardián de sesión global que exige sesión real (`sessionUser`, ya existía en `iam`)
para todo lo que no sea login, bootstrap, plataforma o portal del paciente.

**Lo que seguía, y era más difícil, también se cerró** (2026-11-30): permiso fino por acción
(`ADR-012-permiso-fino-por-accion.md`). `check-authz` ya no es un *stub*: verifica de verdad que
los 69 endpoints de escritura de 16 módulos declaren su permiso, y dos pruebas nuevas
(`apps/api/src/authz.test.ts`, `iam.test.ts`) confirman contra Postgres real que un usuario sin rol
asignado recibe 403 en todos. Sumado después: permiso fino en 26 lecturas sensibles (ficha
clínica, archivos, dinero, auditoría, retención, facturación — el resto de las lecturas del
negocio sigue abierto, a propósito) y dos roles predefinidos (`recepción`, `profesional`) que se
siembran solos en cada negocio nuevo.

**Con esto, los cuatro hallazgos de esta auditoría están cerrados.**

**Corrección de documentación y cierre de CMS (2026-11-30)**: `docs/cobertura-requisitos.md` tenía
un error — citaba una fila "CMS — contenido" como no construida, pero en el análisis funcional
`CMS` es **Comisiones y honorarios**, no un gestor de contenido (que no es parte del alcance de
AUREA). El módulo real tenía dos huecos genuinos sobre lo construido en `HU-013`: no existía la
comisión al derivador (CMS-02), ni la reversa (CMS-04, el `CHECK` de la columna admitía
`'reversed'` desde el inicio pero ningún código la usaba nunca). Se cerraron junto con dos mejoras
`Should` (honorario por categoría, CMS-06; reporte de comisiones, CMS-07) en `HU-026`.

También encontrado: no hay CI/CD (`.github/` solo tiene la plantilla de PR). `pnpm verify` nunca
corrió automáticamente en ningún commit. Se decide esperar a tener cuenta de Vercel/Render antes de
armarlo (pedido explícito, no es un olvido).

## Bloqueos

Ninguno técnico que frene el diseño. **Un bloqueo operativo**: cada instalación, migración, prueba
y push requiere aprobación manual del sandbox, y eso frena el ritmo.

Docker ya se instaló en esta máquina (2026-11-29). Sigue pendiente Node (20.20.2; el proyecto exige
`>=22`), sin bloquear por ahora: ver `docs/pendientes.md`.

## Riesgos asumidos

Decisiones tomadas: **no se frena el proyecto por estos puntos**. Quedan registrados para que, si
aparecen, se sepa que fueron una elección y no un olvido.

| Riesgo                                                     | Qué se asume                                                                                               | Cuándo se revisa                        |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Propiedad intelectual del código sin definir               | se avanza sin contrato de titularidad; si el cliente reclama autoría, el conflicto es más caro de resolver | antes de vender a un segundo cliente    |
| Validación legal pendiente (6 puntos en `cumplimiento.md`) | se construye con datos ficticios y adaptadores simulados; no se opera con datos reales hasta validar       | antes del primer cliente real           |
| Manual de arquitectura sin revisión de Pablo               | se toma como propuesta vigente y se corrige sobre la marcha con ADR                                        | en la primera revisión técnica conjunta |
| Rama `main` sin protección                                 | repos privados requieren GitHub Pro para proteger ramas; se compensa con PR y disciplina                   | al sumar a Pablo como colaborador       |
| Trabajo directo sobre `main`                               | se saltea la regla 1 de `AGENTS.md` por pedido explícito (velocidad); queda anotado en `pendientes.md`     | antes de sumar colaboradores            |
| Interfaz muy por detrás del backend                        | solo hay login y panel: los módulos de negocio no tienen pantalla todavía                                  | antes de la primera demo a un cliente   |

## Consola de AUREA (superadmin)

Vive en `/admin`, separada de la aplicación del cliente, con su propio token. Hoy permite ingresar,
ver los centros con su dirección, estado y fecha de alta, crear un centro completo (negocio, sucursal y administrador con clave temporal) y abrir su detalle para suspenderlo o reactivarlo con motivo.

El token es por superadmin y se guarda como `sha256`; el secreto global de desarrollo se retiró.

## Interfaz

Nueve pantallas funcionando contra la API, con datos reales y capturas en `docs/capturas/`.

| Pantalla  | Qué resuelve                                                             |
| --------- | ------------------------------------------------------------------------ |
| Panel     | sucursal activa y accesos al trabajo del día                             |
| Agenda    | turnos del día, cambio de estado y vista apilada en pantallas chicas     |
| Pacientes | búsqueda con retardo, alta rápida con aviso de duplicados y ficha        |
| Venta     | paciente, tratamientos, total y cobro con recibo en un solo flujo        |
| Cobros    | antigüedad de deuda en tramos y registro de pago                         |
| Fichas    | plantilla, borrador editable, firma que congela y campos en solo lectura |
| Reportes  | indicadores del mes, serie diaria y cobros por medio                     |
| Ajustes   | configuración de sucursal con el **origen** de cada valor                |
| Caja      | resumen del turno y arqueo con faltante justificado                      |

El portal vive fuera de la navegación interna: se abre con un enlace (`/?portal=<token>`).

Acciones de gestión que ya no necesitan la API: agendar un turno, editar los datos de contacto,
generar el enlace del portal, configurar el consumo de insumos por tratamiento y crear reglas de
comisión generales o por tratamiento.

Prueba de extremo a extremo: `pnpm e2e` recorre **20 verificaciones** —ingreso, ruta en la URL,
alta de turno, edición de paciente, enlace del portal, consumo, comisión, cobro con recibo, ocho
pantallas sin errores y móvil sin desborde— contra los servidores locales.

La vista vive en la URL (`#/agenda`): se puede compartir un enlace a una pantalla y el botón
atrás funciona.

Navegación: seis secciones de uso diario y el resto agrupado en «Más» (con quince, seis quedaban
fuera de vista). Íconos propios en SVG, sin dependencias.

Diseño: tokens en `apps/web/src/estilos.css` (capas `tokens`, `base`, `componentes`), modo oscuro por
`prefers-color-scheme`, tabla que se convierte en tarjetas por consulta de contenedor.

## Próximos pasos

1. **Pruebas de extremo a extremo** — hoy las pantallas se verificaron a mano en el navegador.
2. **Enmienda de ficha firmada en pantalla** — la API lo permite (`/amend`), la interfaz no lo ofrece.
3. **Panel con datos reales** — hoy muestra la sucursal, no indicadores.
4. **Íconos y densidad** — el diseño es correcto pero todavía no tiene iconografía.
5. **Accesibilidad auditada** — falta revisar con lector de pantalla real.
