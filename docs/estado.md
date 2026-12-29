# Estado del proyecto

> Único tablero. Se actualiza en cada commit que avance trabajo.
> Si algo no está acá, no está pasando.

**Última actualización**: 2026-12-07

## Dónde estamos

| Campo                  | Valor                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fase                   | **4 — administración**: reportes, planes y personal                                                                                                                                                                        |
| Repositorio de código  | ✅ https://github.com/morgantil/aurea (privado, rama `main`)                                                                                                                                                               |
| Entorno local          | ✅ `pnpm infra:up` levanta Postgres 17, MinIO y Mailpit                                                                                                                                                                    |
| Último hito            | **fase 3 cerrada** — fichas, archivos y comunicación                                                                                                                                                                       |
| Pasos del plan         | **31 de 49** (63 %)                                                                                                                                                                                                        |
| Pruebas                | **828 de 831** en verde (verificado contra base real el 2026-12-05; los 3 fallos son `check:boundaries`, bloqueado por la versión de Node, no por el producto)                                                             |
| Tablas con aislamiento | **105** verificadas por `check-rls` (verificado 2026-12-05)                                                                                                                                                                |
| Permiso fino           | **102** endpoints de escritura (de 112) + **45** lecturas sensibles, verificado por `check-authz` y por prueba (2026-12-05)                                                                                                |
| Roles predefinidos     | `admin`, `recepción`, `profesional` — se siembran solos al dar de alta un negocio (2026-11-30)                                                                                                                             |
| Commits                | 222 tras esta historia (`git rev-list --count HEAD`). Todos pusheados a `origin/main`: dispara auto-deploy del frontend en Vercel; migraciones de producción y variables de entorno siguen pendientes, ver `pendientes.md` |

## Qué está listo

### Fundación (fase 0, cerrada con hito H0)

| Artefacto                                 | Estado                                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Relevamiento del sistema actual           | ✅ 10 documentos + 53 capturas                                                                                                                           |
| Análisis funcional v1.0                   | ✅ **Completo** — 243 requisitos de módulo + 14 reglas transversales (257 entradas)                                                                      |
| Manual de arquitectura v1.0               | ✅ 13 secciones + anexo — pendiente revisión de Pablo                                                                                                    |
| Modelo UX/UI                              | ✅ 11 páginas, 22 módulos                                                                                                                                |
| Flujo de codificación (49 pasos)          | ✅ completo                                                                                                                                              |
| Cumplimiento legal                        | ✅ `docs/cumplimiento.md` — **requiere validación de abogado**                                                                                           |
| Seguridad y modelo de amenazas            | ✅ `docs/seguridad.md` — 7 amenazas, controles por capa, respuesta a incidentes                                                                          |
| Decisiones registradas (ADR)              | ✅ **ADR-001 a 009**                                                                                                                                     |
| Pruebas de concepto (paso 0.2)            | ✅ **4 de 4**: RLS con pooler · formularios · tiempo real · agenda UI                                                                                    |
| Kernel técnico (paso 0.3)                 | ✅ dinero, prorrateo, IDs, contexto, módulos, eventos, idempotencia — **92,8 %**                                                                         |
| Base de datos y multi-tenencia (paso 0.4) | ✅ RLS forzada, outbox, `check-rls` y **16 verificaciones de aislamiento**                                                                               |
| Plataforma (paso 0.5)                     | ✅ alta de negocio por API, estados, módulos, flags, resolución por host, cierre con período de gracia y exportación completa (`HU-037`, 2026-12-02)     |
| Organización (paso 0.6)                   | ✅ entidades legales, sucursales, configuración en cascada y terminología                                                                                |
| Identidad (paso 0.7)                      | ✅ argon2id, 2FA, sesiones revocables (individual y masiva) con listado por dispositivo, permisos con alcance y passkeys (`HU-039`/`HU-040`, 2026-12-02) |
| Auditoría, soporte y cuotas (paso 0.8)    | ✅ bitácora de solo inserción y sesión de soporte con consentimiento                                                                                     |
| Interfaz base (paso 0.10)                 | ✅ login accesible, shell y selector de sucursal (Vite, ADR-009)                                                                                         |
| Observabilidad y trabajador (paso 0.11)   | ✅ id por solicitud, métricas, salud de dependencias y despachador de eventos                                                                            |
| Instalador y PWA (paso 0.13)              | ✅ `pnpm instalar`, manifiesto y service worker; acta en `docs/hito-h0.md`                                                                               |

### Módulos de negocio

| Módulo                                      | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clientes (fase 1)                           | ✅ alta con duplicados, búsqueda con trigramas, etiquetas y consentimiento, ahora con el alta auditada por entidad (`crm.patient.created`) — cierra `HU-001`, que quedaba en `borrador` desde el origen del proyecto aunque el módulo ya estaba completo (2026-12-05)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Catálogo y precios (fase 1)                 | ✅ servicios, precios con vigencia por sucursal y paquetes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Agenda (fase 1)                             | ✅ turnos sin superposición (restricción de exclusión), agenda y disponibilidad que respeta horario de atención, bloqueos y feriados, con sobrecupo por permiso (`HU-027`), reserva atómica de varios recursos a la vez (`AGE-04`/`HU-002`), series y recurrencias (`AGE-12`/`HU-041`), lista de espera (`AGE-13`/`HU-042`, 2026-12-02) — las tres con pantalla propia y alta de recursos (`HU-049`, 2026-12-03) —, y ahora `AGE-14`: al liberarse un turno se ofrece solo por WhatsApp al primero de la lista de espera que coincide en día, franja, profesional y servicio (`HU-057`, 2026-12-04) — cierra las 20 historias de `AGE`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Ventas (fase 2)                             | ✅ presupuesto, descuento con motivo y conversión con prorrateo exacto, ahora con tope de descuento por negocio (`sales.discount.override` para la excepción, estado `pending_authorization` mientras no se autoriza) — cierra `HU-003`, que quedaba en `borrador` desde el origen del proyecto aunque el módulo ya estaba completo (2026-12-05)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Finanzas (fase 2)                           | ✅ libro inmutable de partida doble, cuenta corriente y caja con arqueo, ahora con reapertura controlada (`finance.cash.reopen`, permiso sensible sin rol por defecto) y el cierre/la reapertura auditados por entidad — cierra `HU-004`, que quedaba en `borrador` desde el origen del proyecto aunque el módulo ya estaba completo (2026-12-05)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Cobros (fase 2)                             | ✅ imputación FIFO, recibos numerados y antigüedad de deuda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Fichas clínicas (fase 3)                    | ✅ plantillas, firma inmutable, enmienda versionada y acceso auditado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Archivos (fase 3)                           | ✅ tipos cerrados, enlaces firmados con vencimiento **que ahora sí se sirven** (`HU-034`, 2026-11-30), borrado auditado, galería de fotos por tipo/profesional/tratamiento y versionado (`HU-035`/`HU-036`, 2026-12-02), retención programada (`HU-047`, 2026-12-03) — con pantalla propia: grilla de galería, comparación antes/después y anotaciones que versionan sin tocar la original (`DOC-04`/`DOC-05`/`HU-048`, 2026-12-03) — cierra las ocho historias de `DOC`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Comunicación (fase 3)                       | ✅ cola con reintentos, supresión por consentimiento y bitácora, adaptador real de Twilio para WhatsApp (sandbox) y SMS (`HU-054`, 2026-12-04), despacho que corre solo cada minuto y recordatorios que se cancelan con su turno (`HU-055`, 2026-12-04), `COM-07` completo: el webhook de estado de Twilio marca "delivered"/"bounced" de verdad y un rebote duro suprime la dirección para siempre (`HU-056`, 2026-12-04), `COM-09` completo: el cupo de mensajes del plan ya bloqueaba el envío (desde antes, `billing.assertCanAdd`) y ahora también avisa al llegar al 80 % (`HU-058`, 2026-12-04), adaptador real de correo (SendGrid): cada canal elige su propio proveedor de forma independiente, así que `email` ya no falla cuando Twilio está configurado para WhatsApp/SMS, que era lo que pasaba antes (`HU-064`, 2026-12-05), y ahora `COM-08` completo con pantalla: un mensaje entrante de WhatsApp/SMS se resuelve por teléfono entre todos los negocios, queda en el hilo del paciente/canal correcto dentro de la pantalla de Comunicación y se le puede responder desde ahí con el mismo consentimiento y cupo de siempre (`HU-061`+`HU-065`, 2026-12-05). Las diez historias de `COM` completas — el SMS en vivo sigue bloqueado hasta que exista un número propio en Twilio (credencial pendiente del usuario, no código), ver `pendientes.md`                                                                                                                                                                                                                                                                                                            |
| Reportes (fase 4)                           | ✅ los 6 reportes esenciales de `02-alcance-v1.md`: tablero/ingresos, turnos, servicios, saldos (en Cobros), control de caja, primeras consultas y rentabilidad por sesión                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Planes y suscripciones (fase 4)             | ✅ catálogo, límites por uso **bloqueados de verdad al exceder** (pacientes, sucursales, mensajes, archivos), cambio prorrateado y factura inmutable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Comisiones y personal (fase 4)              | ✅ devengo automático, derivador, honorario por categoría, reversa, liquidación quincenal, pago con asiento contable, reporte y pantalla propia — verificado contra base real (`HU-013`, `HU-026`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Personal — ausencias (fase 4)               | ✅ los bloqueos (vacaciones, licencias) identifican los turnos ya agendados en conflicto, sin cancelarlos (`RRH-04`/`HU-043`, 2026-12-02)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Personal — fichaje (fase 4)                 | ✅ entrada, salida y corrección autorizada que conserva el original (`RRH-05`/`HU-044`, 2026-12-02) — primera historia real del módulo `hr`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Personal — objetivos (fase 4)               | ✅ objetivo comercial por período y profesional, con avance calculado siempre desde las comisiones devengadas no revertidas, nunca cargado a mano (`RRH-06`/`HU-045`, 2026-12-02)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Personal — evaluación (fase 4)              | ✅ evaluación de desempeño por período, con criterios libres (nombre + puntaje 1-5) y evaluador siempre el usuario autenticado — cierra las ocho historias de `RRH` (`RRH-07`/`HU-046`, 2026-12-02)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Retención (fase 4)                          | 🟡 plazos, bloqueo legal, anonimización, exportación y ejecución programada para pacientes (`HU-038`, 2026-12-02), extendida a documentos y mensajes cargados/enviados directo a un paciente (`HU-047`, 2026-12-03) — falta `sales`/`records`/`audit`, cada una bloqueada por una decisión de negocio, no por falta de tiempo (ver supuestos de `HU-047`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Copiloto (fase 4)                           | 🟡 diez consultas determinísticas contra datos reales, con verificación de que el modelo no invente cifras (`HU-050`, 2026-12-03, suma agenda de mañana/inasistencias/stock bajo/comisiones pendientes a las seis de origen); ahora con adaptador real del modelo (Claude vía Anthropic, si hay `ANTHROPIC_API_KEY`) para redactar, igual patrón que `payments`/`comms` (`HU-067`, 2026-12-05) — sigue siendo un MVP de palabras clave, no el catálogo de métricas con permisos y trazabilidad formal que describe el análisis funcional                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Pagos (fase 4)                              | ✅ pago del saldo total desde el portal con Mercado Pago (Checkout Pro), acreditado a la cuenta corriente solo al confirmar el webhook contra el proveedor — nunca a partir de su cuerpo solo —, reutilizando el mismo libro mayor (`finance.registerPayment`, método `online`) y el mismo patrón de resolución de negocio sin sesión que ya usa `portal.authenticate` (`POR-04`/`HU-053`, 2026-12-04 — primera historia real del módulo `payments`, antes un scaffold vacío), `COB-07`: `GET /v1/payments/reconcile` detecta un pago aprobado por Mercado Pago que no quedó reflejado (webhook perdido o fallido), operación de operador de plataforma (`HU-059`, 2026-12-04), `COB-06`: reembolso total o parcial con `finance.refundPayment` (espejo exacto del cobro, asiento compensatorio) y la cuota disponible controlada contra lo ya reembolsado (`HU-060`, 2026-12-04), `COB-01`: cada negocio puede guardar su propia credencial de Mercado Pago (por sucursal si quiere), cifrada en reposo (AES-256-GCM), con el token global como respaldo solo si nunca configuró nada — si configuró y la desactivó, el cobro se rechaza con un mensaje claro en vez de caer a una de prueba (`HU-062`, 2026-12-05), y ahora `COB-03`: reservar un servicio con política de seña (por negocio o por servicio puntual) devuelve el link de pago; si no se paga en 30 minutos, el trabajador libera el turno solo con el mismo `changeAppointmentStatus` de siempre — así todo lo que ya reacciona a una cancelación (recordatorios, lista de espera) sigue andando sin tocar nada (`HU-063`, 2026-12-05). Solo queda la factura fiscal (`COB-08`/`09`/`10`), bloqueada por AFIP |
| Trabajador — enganches automáticos (fase 5) | ✅ un turno que queda "attended" descuenta el stock del tratamiento solo, además de devengar la comisión que ya disparaba solo desde antes (`HU-012`, deuda cerrada en `HU-055`, 2026-12-04) — idempotente por turno, así la ruta manual y el trabajador no descuentan dos veces si los dos la llaman. Reprogramar un turno también cancela el recordatorio en cola del horario viejo, no solo cancelarlo (deuda encontrada y cerrada el mismo día, 2026-12-04)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## En curso

| Quién  | Qué                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Desde      |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Claude | `HU-053` a `HU-065` ya pusheadas a `origin/main`, y `HU-004`, `HU-001`, `HU-003` también, cerradas después de años en `borrador`. `HU-005` (consola de superadmin) avanzó mucho — dos bugs reales corregidos, listado con plan/último acceso/paginado, alta con plan, crear plan, cancelar un alta fallida, centros en riesgo, y ahora (`HU-068`) prorrateo de verdad al cambiar de plan, sincronizado con la suscripción propia del negocio, (`HU-076`) consumo del mes en el listado de centros (las cinco métricas de `billing.usage`, reutilizadas) y (`HU-079`) impersonación real en soporte: `abrirSoporte` ya emite un token de sesión real con el mismo vencimiento que la sesión de soporte, y `sessionUser` (el único lugar por el que pasa todo pedido autenticado) lo revisa — **con esto, `HU-005` queda completa**, ver `docs/historias/HU-005-panel-del-operador.md`. Con eso, `INT`: `HU-066` encontró que `INT-05`/`06` ya estaban satisfechos en otros módulos sin contarse ahí, y un bug de seguridad real (dos lecturas de `integrations` sin ningún permiso), ya corregido; `HU-077` agregó `INT-02` de verdad, sobre el módulo `integrations` que antes existía sin que nada real lo usara. `CPL`: `HU-067` agregó el adaptador real del modelo (Claude vía Anthropic) al puerto que el copiloto ya tenía preparado para esto. **El usuario confirmó, preguntado directamente (2026-12-05)**: AFIP sigue bloqueado (no tiene CUIT/certificado todavía), la política de retención de `audit.log` queda pendiente de consulta legal, y no quiere invertir en la arquitectura completa de `CPL-01` a `CPL-07` por ahora. Pidió arrancar con `RET` (retención y CRM, nueve requisitos en cero) y mantener para después del cierre de esa épica: `HU-005.1` (consumo del mes), `INT-02`/`04` (webhooks e importación) y `HU-005.4` (impersonación real). `HU-069` ya construyó `RET-01`/`RET-02` (segmentos, módulo nuevo `engagement`), `HU-070` agregó `RET-03`/`RET-04` (seguimientos y sus tres alertas, calculadas en el momento), `HU-071` agregó `RET-05` (campañas, que no reinventan el envío de `comms`) y `HU-072` agregó `RET-06` (puntos de fidelización, saldo siempre derivado de movimientos) y `HU-073` agregó `RET-07` (membresías, nivel recalculado por regla contra ese saldo) y `HU-074` agregó `RET-08` (encuestas de satisfacción, generadas solas al atender) y `HU-075` agregó `RET-09` (el tablero, última pieza) — **con esto la épica `RET` queda completa, los nueve requisitos construidos el mismo día**. Siguiendo el orden que el usuario pidió, se retomaron las piezas sueltas que quedaron en pausa: `HU-076` ya resolvió `HU-005.1` (consumo del mes, reutilizando las cinco métricas de `billing.usage` por fila, sin inventar cuál elegir) y `HU-077` ya resolvió `INT-02` (webhooks salientes: suscripción por tipo de evento del outbox existente, firma, reintento con retroceso, registro inspeccionable) y `HU-078` ya resolvió `INT-04` (importación de clientes: valida el archivo completo antes de escribir una sola fila, una fila inválida rechaza todo) y `HU-079` ya resolvió `HU-005.4` (impersonación real: `abrirSoporte` emite un token de sesión real, con el mismo vencimiento que la sesión de soporte) — **con esto, las tres piezas sueltas y `HU-005.4` quedan todas resueltas; no queda ninguna pieza pendiente conocida de las que el usuario había pedido**. **Modo de trabajo desde el 2026-12-05 (pedido explícito del usuario, "apurado con terminarlo")**: avanzar sin pedir confirmación salvo que el propio usuario pida que se le pregunte; ante un bloqueo real, anotarlo en `pendientes.md` y seguir; si aparece un bug, corregirlo en el momento | 2026-12-05 |

## Auditoría PO+QA (2026-11-29)

Encontrado y ya cerrado el mismo día: **17 de 20 módulos de negocio no verificaban sesión**, solo
confiaban en cabeceras (`x-tenant-id`/`x-user-id`) sin contraseña ni token detrás. Cualquiera podía
operar como cualquier usuario de cualquier negocio. `check-authz` (el control que debía detectarlo)
era un _stub_ que siempre pasaba. Ver `ADR-011-guardian-de-sesion.md` y `docs/pendientes.md`.

Cerrado con un guardián de sesión global que exige sesión real (`sessionUser`, ya existía en `iam`)
para todo lo que no sea login, bootstrap, plataforma o portal del paciente.

**Lo que seguía, y era más difícil, también se cerró** (2026-11-30): permiso fino por acción
(`ADR-012-permiso-fino-por-accion.md`). `check-authz` ya no es un _stub_: verifica de verdad que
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

Vive en `/admin`, separada de la aplicación del cliente, con su propio token. Permite ingresar,
ver los centros con su dirección, **plan, último acceso y estado, paginado y ordenable** por
alta/facturación/último acceso; crear un centro completo (negocio, sucursal y administrador con
clave temporal, **ahora con plan desde el mismo formulario**) y abrir su detalle para suspenderlo
o reactivarlo con motivo, asignarle plan, o abrir/cerrar una sesión de soporte. Un alta que falló
se puede **cancelar** (libera el subdominio). El catálogo de planes se puede **crear**, además de
activar/desactivar un plan existente (bloqueado si tiene centros, con el motivo). El resumen
ahora muestra **centros en riesgo** (sin ingreso en 14 días o con factura vencida).

El token es por superadmin y se guarda como `sha256`; el secreto global de desarrollo se retiró.

Corregido el 2026-12-05 (`HU-005`, en curso, no cerrada — ver `pendientes.md`): el administrador
de un centro dado de alta por la consola podía entrar pero no tenía ningún permiso
(`bootstrapAdmin`/`seedDefaultRoles` nunca corrían fuera de la ruta `/v1/iam/users`); y un alta
fallida nunca llegaba a quedar en `failed` de verdad porque el `CHECK` de esa columna nunca
incluyó ese valor — quedaba trabada en `provisioning` para siempre.

## Retención, CRM y fidelización (RET, módulo nuevo `engagement`) — épica completa

Hasta el 2026-12-05, `RET` (que no es el módulo de código `retention` — ver la nota de nombres
en `cobertura-requisitos.md`) tenía cero de sus nueve requisitos construidos; el mismo día quedó
con los nueve. `HU-069` agrega el
primero: segmentos de clientes, dinámicos (reglas sobre saldo, etiquetas, turnos y contacto,
contadas en el momento, nunca guardadas) y los seis predefinidos del análisis funcional (sin
contacto efectivo, con saldo, sin tratamiento en curso, VIP, cumpleaños del período, primeras
consultas), copiables sin alterar el original. `HU-070` suma seguimientos (registro de contacto
con tipo, resultado, responsable y próximo paso; un seguimiento sin resultado no se puede cerrar,
ni siquiera escribiendo directo en la base: hay un `CHECK`) y sus tres alertas —inactividad,
presupuesto sin seguimiento, reclamo abierto— calculadas en el momento contra los datos reales, sin
ningún estado que alguien tenga que cerrar a mano. `HU-071` agrega campañas (segmento, plantilla
y programación): no reinventa el envío — cada destinatario termina en un `comms.message` real,
generado por la misma puerta (`enqueueMessage`) que usa un recordatorio de turno, así que hereda
gratis el consentimiento y la supresión; sus métricas son siempre una consulta contra esos
mensajes, nunca un contador aparte que se pueda desincronizar. `HU-072` agrega puntos de
fidelización: reglas de acumulación y canje por concepto, con vigencia opcional, y un saldo que
siempre es `sum(points)` sobre una tabla de solo inserción — no editable a mano ni por la
aplicación ni por un acceso directo a la base. `HU-073` agrega membresías: niveles con beneficios
cuya condición de permanencia es ese mismo saldo de puntos — el nivel actual tampoco es una
columna aparte, es siempre la fila más reciente de un historial de solo inserción, y solo cambia
cuando se recalcula explícitamente y el resultado es distinto del actual (un recálculo que no
cambia nada no ensucia el historial). `HU-074` agrega encuestas de satisfacción: se generan
solas al atender un turno —enganchadas al mismo lugar donde el trabajador ya devenga la comisión
y descuenta el stock (`apps/worker/src/handlers.ts`)—, cada una ligada a un único turno (única
por `appointment_id`, idempotente si el evento llegara dos veces), y sus resultados agregados son
siempre una consulta contra las respuestas reales. `HU-075` cierra la épica con el tablero de
retención: la recurrencia es, literalmente, el resultado de `reports.retention` para el mismo
período (no una fórmula recalculada aparte); la frecuencia de visita y las cohortes (agrupadas
por el mes de la primera atención real) usan el mismo `status = 'attended'` que ya usan los
reportes de `reports`; y los clientes en riesgo son, sin inventar una métrica nueva, los que ya
muestra la alerta de inactividad de `RET-04`. Sin pantalla propia en toda la épica (API primero,
mismo criterio que `HU-061`).

## Piezas sueltas retomadas tras el cierre de `RET`

`HU-076` cerró `HU-005.1`: el listado de centros de la consola ahora trae, por fila, las cinco
métricas de `billing.usage` (la misma pantalla de plan y consumo que ya ve el propio negocio),
en vez de inventar cuál mostrar — que era justamente la ambigüedad sin resolver.

`HU-077` construyó `INT-02` (webhooks salientes) sobre el módulo `integrations`, que hasta ahora
existía sin que nada real lo usara (`HU-066`). Un negocio se suscribe a uno o más tipos de evento
— los mismos `type` que ya publica `events.outbox_event` en todo el sistema, sin inventar una
segunda lista — y recibe un `POST` firmado (HMAC-SHA256) cada vez que ocurre uno. El reparto es
universal: el despachador del trabajador (`apps/worker/src/dispatcher.ts`) ahora tiene, además
del manejador por tipo de siempre, un punto de entrada que se llama para **cualquier** evento, con
su propia clave de idempotencia — así una suscripción a `scheduling.appointment.status_changed` no
depende de que ese tipo ya tenga un manejador de negocio. Una entrega fallida se reintenta con
retroceso (hasta una hora entre intentos, mismo `backoffMs` que ya usan los adaptadores externos)
y, agotados cinco intentos, queda `failed` — nunca para siempre. Todo inspeccionable por
suscripción. Sin pantalla propia (API primero).

**Hallazgo importante, anterior a esta historia**: al correr `apps/worker` de punta a punta
contra la base real por primera vez en esta sesión, apareció que el rol `aurea_platform` nunca
tuvo permiso sobre `events.inbox_event` (solo sobre `events.outbox_event`) — sin ese permiso,
el despachador no podía marcar **ningún** evento como recibido por **ningún** consumidor, de
ningún módulo. Quinta vez que aparece el mismo olvido de rol de plataforma sin acceso a un
esquema que necesita (antes: portal, payments, comms, comms de nuevo). Corregido
(`packages/db/migrations/0002-events-platform-grant.sql`); verificado viendo al trabajador pasar
de no despachar nada a drenar el backlog acumulado de toda la sesión.

`HU-078` construyó `INT-04` (importación de clientes desde archivo): previsualización y
validación con exactamente las mismas reglas del alta manual (`assertPatientInput` de `crm`,
reutilizada), y la garantía central del requisito — una fila inválida en el archivo rechaza la
importación completa, cero clientes creados — lograda validando el archivo entero antes de
escribir una sola fila, e insertando todas las filas válidas dentro de una única transacción.

Con esto, las tres piezas sueltas que quedaron en pausa tras el cierre de `RET` están resueltas.

`HU-079` cerró lo último que quedaba: `HU-005.4`, impersonación real en soporte. `abrirSoporte`
ya no es solo una bitácora de intención — emite un token de sesión real para el administrador
del centro, con el mismo vencimiento que la sesión de soporte. `iam.session` tiene dos columnas
nuevas, ambas opcionales (`support_session_id`, `expires_at`); `sessionUser` — el único lugar por
el que pasa **todo** pedido autenticado del sistema — ahora también revisa ese vencimiento, así
"la sesión vence sola" se cumple en un solo lugar, no en un reloj aparte. Cerrar la sesión de
soporte antes de tiempo corta el token de inmediato, no espera a que venza solo. El aviso
("el cliente ve un aviso de que hay una sesión abierta") es una consulta
(`GET /v1/support/sessions/active?userId=`, sin necesitar saber de antemano qué operador abrió la
sesión), con un banner nuevo y real en la aplicación del negocio — verificado en el navegador.

Con esto, no queda ninguna pieza pendiente conocida de las que el usuario había pedido seguir
después del cierre de la épica `RET`.

## Hallazgo real en `IAM` y primera corrección (`HU-080`)

Revisando `IAM` a pedido del usuario (2026-12-05), se encontró que la fila de `cobertura-requisitos.md`
decía ✅ 14/14 por error: **nunca se habían construido `IAM-08` (invitaciones), `IAM-09`
(recuperación de contraseña), `IAM-11` (aprobaciones para acciones sensibles) ni `IAM-13`
(credenciales de servicio)** — cuatro de catorce, dos de ellas `Must`. La fila ya quedó
corregida a 🟡 10/14.

De paso, se encontró y cerró una pieza chica: no había forma de **apagar** el segundo factor
(TOTP) una vez confirmado — solo `enrollTotp`/`confirmTotp`, nunca un `disable`. `HU-080` agrega
`disableTotp` y `POST /v1/iam/mfa/disable`, autoservicio igual que los otros dos. Se usó para
sacarle el TOTP a la cuenta de prueba del usuario, pedido explícitamente como "lo deshabilitamos
ahora, lo agregamos después" — queda anotado que `IAM-03` ("TOTP obligatorio para
administrativos") en la práctica nunca forzó la inscripción por rol, solo exige el código a quien
ya confirmó uno; esa brecha no se corrigió en esta historia, a propósito.

Siguen, en el orden que pidió el usuario: `IAM-09`+`IAM-08` (recuperación de contraseña e
invitaciones, ambas reutilizan el envío real de correo de `HU-064`), `IAM-13` (credenciales de
servicio), y por último `IAM-11` (aprobaciones), la de alcance más grande.

## `HU-081` — invitaciones y recuperación de contraseña (`IAM-08`/`09`)

Las dos comparten el mismo mecanismo (enlace de un solo uso por correo, con vencimiento), así
que se construyeron juntas, sobre una sola tabla nueva (`iam.action_token`, con `kind` para
distinguirlas — son el mismo mecanismo, no dos conceptos).

`inviteUser` deja al usuario en `invited` (el estado que `IAM-01` ya tenía en el esquema desde
siempre, sin usarse nunca hasta ahora); reinvitar a uno que sigue `invited` invalida el enlace
anterior y emite uno nuevo; invitar a un correo que ya es de un usuario activo se rechaza.
`requestPasswordReset` responde exactamente igual exista o no el correo — la protección contra
enumeración que pide `IAM-09` literalmente. `redeemPasswordReset` cierra todas las sesiones
abiertas de la cuenta al cambiar la contraseña.

**Decisión de arquitectura real, no solo de esta historia**: `iam` no puede depender de `comms`
para mandar el correo — `comms` ya depende de `iam` (sería circular). `inviteUser`/
`requestPasswordReset` publican un evento con el enlace ya armado (token incluido, en texto
plano — ni más ni menos sensible que lo que ya guarda `comms.message.body` para cualquier
plantilla), y dos manejadores nuevos en `apps/worker` (mismo archivo que ya tenía un manejador
trivial para `iam.user.created`) lo encolan con el puerto de mensajes directo (`getMessagePort`,
no `enqueueMessage`: estos correos son a personal, no a pacientes, así que no hay consentimiento
ni cuenta corriente que mirar).

Siguen, sin bloqueo: `IAM-13` (credenciales de servicio), `IAM-11` (aprobaciones, la de mayor
alcance, al final).

## HU-082 — credenciales de servicio (IAM-13)

Contraparte de entrada de `HU-077`: ahí AUREA llama a un webhook de un tercero con un secreto que
AUREA emite; acá un tercero llama a la API de AUREA con una credencial que AUREA emite (tabla
`iam.service_credential`: `scope`, `expires_at` obligatorio, `revoked_at`, `last_used_at`).

**El alcance no es un sistema nuevo, es el mismo catálogo de permisos que ya usan los roles.**
`scope` es, literalmente, una lista de los mismos strings de `PERMISSIONS` (`domain/iam.ts`) que
ya usa `requirePermission` en toda la API — se valida con `assertKnownPermission`, la misma
función que ya impedía que una ruta declarara un permiso inexistente.

`requirePermission` (el middleware que usan **todos** los módulos de negocio, no solo `iam`)
ahora prueba dos caminos con el mismo `Bearer`: primero si es una sesión real (como siempre,
contra el rol vía `authorizeForUser`); si no, si es una credencial de servicio vigente, y en ese
caso el permiso pedido tiene que estar en su `scope` — sin rol, sin sucursal, plano. Esto hace que
**toda** ruta ya protegida de **todo** módulo quede automáticamente alcanzable por una credencial
de servicio con el permiso correcto, sin que cada módulo tuviera que tocar nada.

El guardián global (`apps/api/src/server.ts`) deja pasar una credencial de servicio igual que una
sesión, pero no fija `x-user-id` — no hay una persona detrás de la llamada.

**Decisión de seguridad explícita**: una credencial no puede incluir en su propio alcance el
permiso que administra credenciales (`iam.service_credential.write`) — si pudiera, una credencial
filtrada se auto-otorgaría más alcance del que se le dio. Se rechaza al crearla.

Sigue, sin bloqueo, `IAM-11` (aprobaciones para acciones sensibles) — la última de las cuatro, y
la de mayor alcance, tal como se había ordenado.

## HU-083 — aprobaciones para acciones sensibles (IAM-11)

Última de las cuatro. El requisito da ejemplos ("eliminar movimientos, otorgar descuentos sobre
el tope, acceder a datos clínicos sin relación asistencial") pero dice "pueden requerir" — no es
una lista cerrada, y cuál acción concreta de qué módulo lo exige es una decisión de producto que
no está tomada. Se construyó el **mecanismo genérico** (`iam.approval_request`: pedir, decidir,
consumir de un solo uso) y se dejó la conexión a una acción real explícitamente fuera de alcance,
anotada como supuesto en la historia y en `pendientes.md` — no es una rebaja silenciosa.

**La pieza que de verdad hace cumplir el criterio de aceptación** ("no se ejecuta por vías
alternativas") es `consumeApproval`: exige que la aprobación exista, esté `approved`, sea para el
`actionType` exacto, y no se haya usado antes — una vez consumida, no sirve más, ni para repetir
la acción ni para ninguna otra. No es una ruta HTTP: es una función que el código de la acción
sensible de cualquier módulo llamaría antes de ejecutarse, de la misma forma en que ya importa
`requirePermission`.

**Separación de funciones real, no solo declarada**: `decideApproval` rechaza si quien decide es
quien pidió — sin esto, pedir y aprobar serían la misma persona y la aprobación no protegería
nada. `iam` no conoce ni valida el catálogo de acciones de otros módulos (`actionType` es texto
libre, `payload` es opaco) — es intencional, el conjunto de acciones posibles le pertenece a cada
módulo, no a `iam`.

Con esto se cierran las cuatro piezas que la revisión de `IAM` encontró sin construir
(`IAM-08`/`09`/`11`/`13`). Queda, sin bloqueo, conectar `IAM-11` a una acción concreta cuando se
decida cuál — ver `pendientes.md`.

## Auditoría de cobertura real (2026-12-06)

El usuario notó que este patrón (lo que dice `cobertura-requisitos.md` no coincide con el código)
ya había pasado 2-3 veces y pidió una auditoría completa en dos frentes: duplicados dentro del
análisis funcional (7 casos encontrados, resueltos con un código canónico por caso — ver la tabla
en `cobertura-requisitos.md`) y cobertura real de los 23 módulos, con 4 agentes en paralelo
verificando cada requisito contra el código y las pruebas automatizadas, no contra lo que decía
cada historia.

**Resultado**: de 23 módulos, solo 6 (`RET`, `CMS`, `RRH`, `COB`, `DOC`, `POR`) estaban como decía
la tabla. Los otros 17 tenían alguna sobre-estimación. Las más graves: `PLN` (planes de sesiones
del cliente) decía ✅ 10/10 y tiene **0/10** — el módulo es un scaffold vacío, la fila describía
por error el cupo de la suscripción SaaS (`PLT-05`), no este requisito. `INV` decía ✅ 8/8 y tiene
~2-3/8 (lotes/vencimientos y compras/recepción no existen). `REP` decía ✅ 12/12 y tiene ~4-5/12
(4 reportes completos del análisis funcional no existen). El número real verificado es **~75 de
257 (29 %)**, no 139/257 (54 %) como decía el resumen — ese 139 nunca se había verificado
requisito por requisito contra el código, solo contra lo que afirmaba cada historia.

Todas las correcciones, fila por fila, están en `cobertura-requisitos.md`. Todo lo que no tenía ya
una entrada quedó anotado en `pendientes.md` (sección "Auditoría de cobertura real"). No se tocó
ningún código en esta auditoría — es trabajo de documentación.

**El usuario confirmó el plan y pidió empezar a construir lo encontrado**, en dos grupos: lo
acotado (sin decisión de producto pendiente) se encara ya, sin pedir confirmación por historia; lo
que necesita una decisión (`RT-11`, `RT-14`, `CAT`, `PLN`) se avisa antes de tocar código.

## HU-084/HU-085 — auditoría conectada a cambios reales de negocio (AUD-01, AUD-03, RT-08, IAM-14)

Primer bloque del grupo "acotado". `audit.record()` existía desde el principio pero solo se usaba
para sesiones de soporte — ningún cambio de negocio real quedaba auditado con su valor anterior y
posterior, que es exactamente lo que pide `RT-08` ("se puede reconstruir la historia de un precio,
un permiso y un consentimiento").

`HU-084` cablea los dos casos directos: `catalog.setPrice` y `crm.setConsent` llaman `record()`
dentro de su propia transacción. `HU-085` resuelve el tercero (`iam.assignRole`, "un permiso") y
`IAM-14` (login/logout) de otra forma, por una razón de arquitectura real: `@aurea/module-audit`
ya depende de `@aurea/module-iam` (para `requirePermission` en sus propias rutas), así que `iam`
llamando a `audit` sería una dependencia circular. El proyecto ya había resuelto este mismo
problema antes (`iam.user.invited` no lo maneja `iam`, lo maneja `apps/worker`, porque `iam`
tampoco puede depender de `comms`) — `HU-085` sigue el mismo camino: `iam.user.logged_in`,
`iam.login.failed` e `iam.role.assigned` ya se publicaban al outbox desde hace tiempo; ahora el
trabajador los consume y llama `recordAccess`.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`, 3 de siempre, por
versión de Node) — y un hallazgo nuevo, sin relación con este trabajo: `pnpm lint` ya fallaba
contra `main` _antes_ de esta sesión (verificado contra el commit previo a la auditoría de
cobertura) por formato de Markdown en ~20 historias viejas (`HU-002`, `HU-027`, `HU-029`,
`HU-030`, entre otras) — tablas y énfasis que el formateador actual reescribiría distinto. No es
nada de este trabajo ni de la auditoría; quedó anotado en `pendientes.md` para resolverlo aparte,
sin mezclarlo con historias de funcionalidad.

## HU-086 — numeraciones sin huecos ni repeticiones (ORG-09)

Segundo bloque del grupo "acotado". `app.sequence` tenía su tabla desde el principio pero cero
código que la usara. `org.nextSequenceValue` la conecta con un solo `INSERT ... ON CONFLICT DO
UPDATE ... RETURNING`, donde el lock de fila del propio `UPDATE` es la garantía de que dos pedidos
concurrentes para la misma sucursal y clave nunca repiten número — no hace falta ningún mecanismo
de lock explícito aparte.

Esto no se quedó en abstracto: ya había un bug real esperando, anotado en `pendientes.md` desde el
2026-11-25 (`finance.nextReceiptNumber` contaba filas con `count(*) + 1`, que dos cajas cobrando a
la vez podían chocar). Ahora usa la secuencia real. `ORG-08` (agrupación de sucursales) se separó
de este bloque: su aceptación exige que un permiso otorgado sobre un grupo se expanda a las
sucursales del grupo, lo que significa tocar la resolución de permisos de `iam`
(`authorize`/`getGrants`), y la migración de `org` todavía no tiene ni la tabla de membresía — se
encara aparte, con más cuidado, no apurado en este bloque.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`).

## HU-087 — cartera y responsable comercial (CLI-08)

Tercer bloque. Hallazgo llamativo: el alcance `"cartera"` ya estaba en el catálogo de permisos de
`iam` desde el principio — `crm.patient.read`/`write` lo declaraban, `authorize()` ya lo resolvía
— pero nada lo hacía cumplir. El propio comentario del dominio ya decía "se resuelve en el
repositorio con el alcance devuelto", y ningún repositorio lo hacía. Mismo patrón que
`audit.recordAccess` antes de `HU-084`: la pieza estaba, pero no se usaba.

`AuthedRequest` ganó `iamEffectiveScope`, para que un handler pueda leer el alcance resuelto de
la propia petición sin tener que buscarlo en el header de respuesta (`x-effective-scope`, pensado
para quien depura, no para el propio código). `crm.patient` ganó `owner_user_id` y lo usa: con
alcance de cartera, un cliente de otro responsable da `404` (no delata que existe), con alcance
de tenant o sucursal se ve todo igual que siempre.

**El mismo hueco sigue en `sales`, `documents`, `engagement` y `copilot`** — todos declaran
permisos con `scope: "cartera"` sin que nada los filtre. No se tocó: no es lo que pide `CLI-08`
literalmente y son cuatro módulos más, no uno. Anotado en `pendientes.md` como lo que destraba
repetirlo ahí cuando se decida.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`).

## HU-088 — exportación filtrada de clientes (CLI-12)

Cuarto bloque, el más rápido: `CLI-12` no tenía ni endpoint. En vez de inventar un formato nuevo,
`GET /v1/crm/patients?format=csv` reutiliza `reports.toCsv` (que ya resolvía exactamente esto para
`REP-03`, ahora exportado desde `@aurea/module-reports`) con el mismo patrón: mismo filtro, mismo
listado que la búsqueda normal, otro formato, con el acceso auditado. Como reutiliza la misma
`searchPatients` de `HU-087`, el alcance de cartera queda respetado sin ningún código extra.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`).

## HU-089 — anonimización de clientes (CLI-17)

Quinto bloque. `changePatientStatus` (baja lógica) ya existía; faltaba la otra mitad del
requisito: ante un pedido de supresión, anonimizar los datos personales sin tocar la historia
económica. `anonymizePatient` solo escribe sobre `crm.patient` — nada más referencia esos campos
personales, así que ventas, pagos y turnos quedan intactos por construcción, no por una
verificación aparte.

**Decisión de privacidad real, no solo de datos**: la bitácora no guarda los valores que se
anonimizan — `record()` recibe `{ anonymizedAt }`, nada de nombre, documento ni contacto.
Guardarlos ahí habría sido reconstruir en la auditoría lo que la propia historia pide borrar.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`).

## HU-090 — uso y métricas por negocio, por período (PLT-09)

Sexto bloque. `billing.usage` (ya usado por la consola desde `HU-076`) es una foto del momento;
`PLT-09` pide un reporte por período. "Usuarios activos" se redefinió para esto como quién inició
sesión en el rango — dato que existe desde que el trabajador audita `iam.user.logged_in`
(`HU-085`), así que esta historia es, en parte, la primera consumidora real de ese trabajo.
`comms`/`copilot` ganaron un conteo acotado por fecha cada uno; `platform.usageReport` los
combina con `billing.usage` (almacenamiento, que no es por período) en
`GET /v1/platform/tenants/:id/usage?from=&to=`.

**"Errores" queda sin construir a propósito**: no hay ningún registro de errores por negocio en
el proyecto. Qué cuenta como error es una decisión de producto, no una conexión de algo que ya
existe — anotado en `pendientes.md`.

**Hallazgo al verificar, no causado por este bloque**: `copilot.test.ts` tiene una prueba
("responde la agenda de mañana, no la de hoy") que falla de forma intermitente, sensible a la
hora del día — confirmado que ya fallaba igual contra `main` antes de este bloque. Anotado en
`pendientes.md`, no se tocó.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` y la prueba intermitente
de arriba, no relacionada).

## HU-091 — políticas de cancelación (AGE-15)

Séptimo y último bloque de esta racha. `AGE-15` pedía "plazo mínimo, seña y penalidad" —
`COB-03` ya resolvía la seña; faltaban las otras dos. `scheduling.cancellation_policy`, mismo
criterio que `payments.deposit_policy` (general o puntual por servicio, la puntual gana).

La penalidad se aplica desde el trabajador, no desde `scheduling`: el manejador de
`scheduling.appointment.status_changed` (rama `cancelled`, ya existía desde `HU-055`/`HU-057`)
ahora también resuelve la política, calcula el aviso real (`startsAt - ahora`) y, si quedó corto,
llama `finance.chargePenalty` (nueva, mismo asiento que `chargeForSale` pero con su propio
`sourceType`). `apps/worker` ganó `@aurea/module-finance` como dependencia — es la primera vez
que el trabajador toca la cuenta corriente directamente.

**Hallazgo al verificar, no causado por este bloque**: tres pruebas más de `reports.test.ts`
(rentabilidad por sesión con insumos, agenda detallada) fallan de forma intermitente, igual que
la de `copilot.test.ts` ya anotada — confirmado que fallan igual contra el commit anterior a
este bloque. Mismo patrón sospechado (sensibilidad a `Date.now()`), anotado en `pendientes.md`,
no se tocó.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` y las cuatro pruebas
intermitentes, no relacionadas con nada de esta racha).

## HU-092 — automatizaciones por evento (COM-03), cierre del bloque "acotado"

Último de la racha de nueve historias (`HU-084` a `HU-092`) que arrancó con la auditoría de
cobertura del 2026-12-06. `COM-03` pedía un motor genérico; lo que había eran automatismos fijos.
`comms.automation_rule` guarda evento + condición simple (un campo del payload = un valor,
deliberadamente no una expresión arbitraria — no hay segundo caso de uso que la pida) + acción
(plantilla y canal). `runAutomations` se reparte con `onEveryEvent`, el mismo mecanismo que ya
usaba `INT-02` para los webhooks salientes: ningún código nuevo de idempotencia, el despachador
ya la garantiza por el índice del manejador. "Activarla no dispara retroactivamente" queda
satisfecho por construcción, sin lógica extra: el despachador solo mira eventos nuevos del
outbox, nunca reprocesa el pasado.

**Con esto se cierra el bloque "acotado"** que el usuario pidió seguir tras la auditoría. Lo que
queda de esa auditoría son los ítems que necesitan una decisión o son más grandes de lo
originalmente estimado: `CLI-09` (timeline, riesgo arquitectónico real), `RT-11`/`RT-14`, `CAT`
(sin historia propia), `PLN` (épica nueva completa), `ORG-08` (toca la resolución de permisos de
`iam`), y el alcance `"cartera"` sin filtrar en `sales`/`documents`/`engagement`/`copilot` — todo
anotado en `pendientes.md`, a la espera de que el usuario decida el próximo paso.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` y las pruebas
intermitentes ya anotadas, ninguna relacionada con esto).

## HU-093 — alcance "cartera" real en ventas y documentos

Siguiendo con el hueco de seguridad que encontró `HU-087`: una revisión exhaustiva del catálogo
completo de permisos (no solo los cuatro módulos que se habían nombrado de memoria) encontró
**14 permisos con `scope: "cartera"` en 9 módulos**. `sales` (crear/convertir presupuesto,
anular venta) y `documents` (subir/ver/listar/borrar) ya quedan resueltos, mismo patrón que
`crm`: `assertPatientInCartera` (exportada por `crm` desde `HU-087`) y `iamEffectiveScope` en la
ruta. En `documents`, solo aplica cuando el dueño del archivo es un paciente — un documento de
proveedor o del propio negocio no tiene cliente al que anclar la regla.

Al implementarlo apareció una falla real: una prueba preexistente de `sales.test.ts` (CA-03,
tope de descuento) usaba un rol con alcance `"cartera"` para operar sobre un paciente que nunca
le había sido asignado — antes no importaba porque "cartera" no se hacía cumplir; ahora sí, y la
prueba daba 500 (`invalid input syntax for type uuid: "undefined"`, porque el presupuesto nunca
se llegaba a crear y la prueba seguía con un id vacío). Se corrigió asignándole el paciente antes,
no bajando la restricción nueva.

**Quedan, de los 14**: cinco más resolubles con el mismo patrón (`scheduling.appointment.write`,
`records.record.*`, `comms.message.send`, `portal.token.write`, `finance.account.read`) y nueve
de `engagement` más `copilot.ask`, que no tienen un único cliente al que anclar "cartera" —
necesitan decidir qué significa ahí antes de construir nada. Todo detallado en `pendientes.md`.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` y las pruebas
intermitentes ya anotadas, ninguna relacionada con esto).

## ADR-013 y HU-094 — AUREA se vende solo para estética, `RT-11` resuelto por decisión, `CAT` en regla

De los ítems que quedaron sin decisión tras el cierre del bloque "acotado" (`HU-092`), el usuario
confirmó explícitamente: **AUREA se vende solo para centros de estética por ahora** (`ADR-013`).
Con esto, `RT-11` (núcleo no agnóstico de rubro) queda **resuelto por decisión, no pendiente** —
no se refactoriza el vocabulario hardcodeado mientras esta decisión esté vigente. Se revisa el día
que el negocio decida vender a un segundo rubro, antes de escribir la primera línea de ese pack.

`HU-094` escribe la historia retroactiva de `CAT` que pedía la regla 12 de `AGENTS.md`: documenta
lo que ya existe (`createService`/`setPrice`/`priceFor`/`listServices`/`createPackage`, precio con
vigencia por sucursal) sin agregar código. Los 6 requisitos restantes de `CAT` (productos
vendibles, actualización masiva de precios, costos/márgenes, reglas impositivas, disponibilidad
por sucursal, categorías) siguen sin construir, cada uno con su propia historia si se decide
hacerlo — no se construyeron "de paso".

Confirmado en la misma conversación: `ORG-08` y `CLI-09` quedan postergados (deuda inerte, sin
costo mientras nadie los use); `PLN` se construye como épica nueva, empezando por su historia;
`RT-14` se encara con el mismo mecanismo de cifrado que ya existe para credenciales de pago
(AES-256-GCM), con un plan concreto a confirmar antes de tocar datos reales; los cinco permisos
de "cartera" restantes (`scheduling.appointment.write`, `records.record.*`,
`comms.message.send`, `portal.token.write`, `finance.account.read`) se cierran con el mismo patrón
de `HU-093`; y en `engagement`, con alcance "cartera" el segmento/resultado se filtra para incluir
solo clientes propios, en vez de no restringir nada o postergar la decisión.

## HU-095 — alcance "cartera" real en agenda, fichas, mensajería, portal y cuenta corriente

Cierra el segundo grupo que dejó pendiente `HU-093`: los 5 permisos restantes con
`scope: "cartera"` resolubles por `patientId` (`scheduling.appointment.write`,
`records.record.write`/`sign`/`amend`/`read`, `comms.message.send`, `portal.token.write`,
`finance.account.read`) ya hacen cumplir el alcance, mismo patrón que `crm`/`sales`/`documents`:
`assertPatientInCartera` antes de escribir o leer, `restrictToOwner` solo cuando
`iamEffectiveScope === "cartera"`. `scheduling`, `records` y `finance` ganaron `@aurea/module-crm`
como dependencia (no la tenían).

Al implementarlo aparecieron dos casos de "revisar después de escribir" (`portal.revokeToken`,
`scheduling.cancelWaitlistEntry`): hacían el `UPDATE` antes de chequear si la fila existía: con el
chequeo de cartera agregado después del `UPDATE`, hubieran mutado la fila de un cliente ajeno
antes de rechazar la respuesta. Se reordenó a `SELECT` primero, `UPDATE` después — ninguno llegó a
producción de test con el orden incorrecto, se encontró escribiendo el código.

`dispatchDue` (el barrido de mensajes ya encolados) y `engagement`/`copilot` quedan fuera, mismo
motivo que en `HU-093`: no hay un único `patientId` al que anclar la regla. Detalle completo en
`pendientes.md`.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries` por versión de Node y las
3 pruebas de `boundaries.test.ts` que dependen del mismo binario, ninguna relacionada con esto).

## HU-096 — cifrado de campo del contenido clínico (RT-14)

`records.record.content` y `records.record_version.content` ya no se guardan como `jsonb` plano:
se cifran con AES-256-GCM, generalizando `payments/credential-encryption.ts` en una primitiva
nueva de `@aurea/kernel` (`field-encryption.ts`, recibe el nombre de la variable de entorno como
parámetro) con clave propia (`RECORDS_ENCRYPTION_KEY`). Decisión explícita del usuario: clave
simple, sin rotación por ahora.

Migración en dos pasos con un backfill en el medio (`0064` agrega la columna nueva, el script
`tools/db/cifrar-fichas-clinicas.mjs` cifra lo que ya existía, `0065` verifica que no quede nada
sin cifrar y recién ahí cierra el esquema) — no fue teórico, el entorno de desarrollo ya tenía 339
fichas y 349 versiones de prueba reales que tuvieron que migrarse. Al firmar o enmendar, la
versión copia el mismo texto cifrado en vez de cifrar de nuevo. `retention.exportPatient` descifra
antes de entregar el export.

De paso, corriendo la suite completa, aparecieron 3 pruebas que fallan según la hora/fecha real
del entorno (no por esta historia, confirmado contra `main` limpio): la de cartera en agenda
(`HU-095`), la de consumo del mes (`HU-076`) y la del copiloto sobre "mañana". Quedan anotadas en
`pendientes.md`, no se tocan acá.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`/`boundaries.test.ts` por
versión de Node, el lint de Markdown de ~20 historias viejas, y las 3 pruebas dependientes del
reloj recién anotadas — ninguna relacionada con esta historia).

## HU-097 — alcance "cartera" real en `engagement` (retención y fidelización)

Cierra el tercer grupo que `HU-093` había dejado explícitamente afuera. A diferencia de
`scheduling`/`records`/etc., los 13 permisos de `engagement` declaran `"cartera"` como su alcance
**por defecto** en el catálogo, no como una opción más — así que el hueco pesaba más acá.

Resuelto por submódulo (detalle completo en la historia y en `pendientes.md`): `follow_up`,
`loyalty`, `membership` y `survey` restringen por `patientId`, mismo patrón que el resto desde
`HU-087`; `segment.segmentMembers` filtra lista y conteo por `owner_user_id` (mismo precedente que
`crm.searchPatients`); el tablero de retención hereda ese filtro solo para "en riesgo", el resto
de sus cifras no cambia. `campaign` queda sin tocar (una campaña apunta a un segmento completo,
no a un cliente). `copilot` sigue pendiente, mismo motivo que antes.

`pnpm verify` completo en verde salvo lo ya conocido (`check:boundaries`/`boundaries.test.ts` por
versión de Node, el lint de Markdown de historias viejas, y las mismas pruebas dependientes del
reloj de `HU-096` — ninguna relacionada con esta historia).

## HU-098 — `PLN` implementado: catálogo de planes y consumo de sesiones

`packages/modules/plans` deja de ser el scaffold vacío que era desde el principio (hallazgo del
2026-12-06). Construidos los 7 requisitos _Must_ de los 10: catálogo de planes con vigencia,
sucursales habilitadas y transferibilidad declarada (`PLN-01`); alta a un cliente por venta o
asignación manual, copiando total de unidades/sucursales/valor de unidad de la definición al
emitir (`PLN-02`/`03`); consumo de sesión vinculado al turno y al profesional que atendió, con
bloqueo por vencimiento y por sucursal no habilitada (`PLN-04`); movimientos de solo inserción
(alta, consumo, reversa) que permiten reconstruir el saldo en cualquier fecha pasada (`PLN-05`);
saldo siempre derivado — nunca una columna — con el bloqueo de fila (`SELECT ... FOR UPDATE`) y la
clave de idempotencia por turno que garantizan que dos consumos simultáneos sobre la última unidad
dejan uno solo exitoso y que reintentar el mismo consumo nunca lo duplica (`PLN-06`); y la
excepción de consumo sin saldo, gateada por un permiso sensible propio
(`plans.consumption.override`) que la ruta exige solo cuando el cuerpo pide la excepción, con la
deuda generada reutilizando `finance.chargePenalty` en vez de un segundo mecanismo de cargo a
cuenta corriente (`PLN-09`).

`kind` en `plans.plan_movement` es `text` sin `CHECK` a propósito: agregar vencimiento,
transferencia o congelamiento (`PLN-07`/`08`/`10`, _Should_/_Could_, explícitamente afuera de esta
historia) es código nuevo, no una migración que toque el tipo de columna. El alcance "cartera" se
hizo cumplir desde el primer commit del módulo (no quedó como hueco a resolver después, a
diferencia de `crm`/`sales`/`engagement` en su momento): seis permisos nuevos
(`plans.catalog.read`/`write` tenant-wide, `plans.plan.read`/`write`,
`plans.consumption.override`/`reverse` con alcance de cartera).

`pnpm verify` en verde salvo lo ya conocido (`check:boundaries`/`boundaries.test.ts` por versión
de Node y el lint de Markdown de historias viejas) — ni siquiera aparecieron esta vez las pruebas
dependientes del reloj anotadas desde `HU-096`, por el horario en que corrió la suite.
`check-rls`: 125 tablas con aislamiento correcto (+3 por este módulo). `check-authz`: 135 rutas
mutantes de 145 con permiso declarado (+5, las cinco nuevas de este módulo).

## HU-099 — alcance "cartera" real en el copiloto (`copilot`), último hueco de esta clase

Cierra el último módulo que `HU-093`/`HU-095`/`HU-097` habían dejado pendiente: con el código de
`factsFor` a la vista, la decisión resultó simple — de los 10 intents cerrados del copiloto, solo
`turnos_paciente` y `saldo_paciente` identifican a un cliente (por coincidencia difusa de
nombre); los otros ocho son agregados de todo el negocio, igual criterio que ya excluyó
`comms.dispatchDue` (`HU-095`) y `campaign`/definiciones (`HU-097`). El filtro de cartera se suma
a la misma búsqueda por nombre (`AND ($2::uuid IS NULL OR owner_user_id = $2)`) para que un
cliente ajeno caiga en la misma rama "no encontrado" que ya existía — sin un error que rompiera
la respuesta conversacional. De paso, `GET /v1/copilot/conversations/:id` no tenía ningún
`requirePermission`; ya lo exige.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios (no
hay tablas nuevas y la ruta que ganó el permiso es una lectura no sensible).

## HU-100 — producción por profesional (REP-07), primer reporte faltante de `REP`

`REP` era, junto con `INV`, el módulo peor cubierto (🔴): 4 de sus 12 reportes no existían. Se
construyó el primero, `REP-07`: `GET /v1/reports/professional-production` agrupa los turnos
`attended` del período por profesional y servicio — sesiones, ingreso y detalle por servicio,
con el mismo filtro opcional de sucursal que ya usan `agenda-detail`/`cash-control`, y
exportación a CSV reutilizando `siCsv`/`toCsv`. Una sesión cancelada, ausente o programada no
suma nada, igual criterio que `profitability` (`REP-08`).

Quedó deliberadamente afuera `REP-09` (rentabilidad por forma de pago): pide "costo financiero
por medio de pago", y ese concepto no existe en ningún lado del código (`finance`/`payments`) —
construirlo significaría inventar un modelo nuevo en `finance` antes de poder reportarlo, fuera
de alcance de una historia de reportes. Ver `pendientes.md`. Tampoco se tocó el filtro de
sucursal faltante en reportes ya existentes (`REP-02`, hallazgo transversal de la auditoría del
2026-12-06) ni `REP-11`/`REP-12`.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios (sin
tablas nuevas; la ruta nueva es una lectura no sensible, ya cubierta por `reports.read`).

**Nota de lint (encontrada al empezar HU-101)**: el `pnpm lint` de cierre de `HU-100` había
quedado en la base conocida porque la corrida de `biome --write` no incluyó `cobertura-requisitos.md`
ni `pendientes.md` (solo los archivos de código y la historia nueva) — los dos quedaron con un
error de formato cada uno ya en `main`. Se corrigieron al abrir `HU-101` (ver más abajo).

## HU-101 — lotes y vencimientos (INV-05)

Segundo módulo 🔴 de la auditoría del 2026-12-06 (`INV`, junto a `REP`): `INV-05` es _Must_ y no
existía nada. Se construyó `inventory.lot` (código, cantidad recibida, saldo propio, vencimiento,
días de aviso) y una columna `lot_id` opcional en `inventory.movement` — un movimiento sin lote
sigue existiendo igual que antes. Tres funciones nuevas: `receiveLot` (ingreso, sube el stock
general igual que un movimiento de entrada común), `listLots` (con el estado calculado
`vigente`/`por_vencer`/`vencido` según el aviso previo configurable de cada lote) y `consumeLot`
(consumo de un lote puntual, bloqueado si está vencido salvo `allowExpired: true` + un motivo
explícito — el permiso sensible nuevo `inventory.lot.consume.override` se exige en la ruta solo
cuando se pide esa excepción, mismo criterio que `plans.consumption.override` de `HU-098`).

**Fuera de alcance, con la razón escrita en la historia**: asignar el consumo automático por
tratamiento (`HU-055`) a un lote específico (FEFO) — el requisito no lo pide, solo que un lote
puntual se pueda bloquear si está vencido; y despachar una notificación real cuando un lote entra
en "por_vencer" — eso es un enganche de `comms`, no construido, mismo criterio que ya dejó
`INV-06` sin construir.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 126 tablas (+1, `inventory.lot`).
`check-authz`: 137/147 rutas mutantes con permiso (+2, las dos nuevas de este módulo).

## HU-102 — feriados por país (ORG-03)

Última pieza de `ORG-03` (_Must_): horario por sucursal y calendario propio ya estaban resueltos
desde `HU-027`; faltaba el feriado de todo el negocio, no por sucursal. La tabla ya existía
(`app.holiday`, de la migración original de `org`) pero nunca tuvo código — se construyó el CRUD
sobre ella (`POST`/`GET`/`DELETE /v1/org/holidays`) y se sumó a la consulta de feriados que
`scheduling.conflictContext` ya hacía sobre `scheduling.holiday`: las dos fuentes bloquean juntas,
ninguna reemplaza a la otra, y cubre automáticamente a quien ya usaba esa función (alta,
reprogramación, disponibilidad, series) sin tocar cada uno por separado.

Decisión documentada: un feriado del negocio aplica a todas sus sucursales — `app.branch` no
tiene país propio y agregarlo sería inventar un dato que ningún requisito pidió; el resto del
sistema ya asume un solo país por negocio (`COB`/AFIP, pesos).

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls` sin cambios (tabla reutilizada,
no nueva). `check-authz`: 139/149 rutas mutantes con permiso (+2, las dos nuevas de `org`).

## HU-103 — categorías y disponibilidad por sucursal (CAT-09/CAT-10)

Dos de los tres requisitos _Must_ de `CAT` sin código. `CAT-10`: la tabla `catalog.category` ya
existía desde la migración original sin ningún código de aplicación — se construyó el CRUD sobre
ella. El "permisos por grupo" del texto del análisis queda documentado como fuera de alcance: no
tiene un criterio de aceptación concreto que lo pida, y construirlo sin uno sería inventar un
diseño. `CAT-09`: nueva tabla `catalog.service_branch`, mismo criterio que
`scheduling.professional_service` (HU-030) — sin sucursales declaradas, disponible en todas; con
al menos una, solo en esas. `listServices` filtra por disponibilidad solo cuando se pide una
sucursal puntual, nunca en el catálogo general.

`CAT-02` (productos vendibles) queda para otra historia: es un concepto distinto de
`catalog.service`, con una decisión propia sobre su relación con `inventory.product`.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 127 tablas (+1). `check-authz`:
142/152 rutas mutantes con permiso (+3, las tres nuevas de este cambio).

## HU-104 — costo financiero por medio de pago (FIN-07) y rentabilidad por medio de pago (REP-09)

`FIN-07` ("cada medio define su costo financiero y su disponibilidad por sucursal") era el
bloqueo explícito que `HU-100` había dejado para `REP-09` — sin este concepto, el reporte de
rentabilidad por medio de pago no se podía construir sin inventar un modelo. `finance.account.kind`
ya admitía `'fee'` desde la migración original, sin usarse nunca: misma situación que
`app.holiday` (`HU-102`) y `catalog.category` (`HU-103`).

`registerPayment` ahora, además del asiento del cobro de siempre: (1) rechaza si el medio no está
habilitado en la sucursal (`finance.payment_method_branch`, ausencia = disponible en todas, mismo
criterio que `catalog.service_branch`), y (2) si el medio tiene un costo configurado
(`finance.payment_method_config`, en puntos básicos), asienta el costo como un **segundo asiento
separado** ligado al mismo pago — débito a `fee:<medio>`, crédito a la misma cuenta de
caja/banco. Dos hechos económicos distintos, dos asientos, cada uno balanceado por su cuenta.

`reports.profitabilityByPaymentMethod` (`REP-09`) cruza `finance.payment` con ese asiento de
costo por `source_id` (no por sumar la cuenta `fee:<medio>` del período completo) — un pago
anulado no arrastra su costo al reporte, sin lógica aparte.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 129 tablas (+2). `check-authz`:
145/155 rutas mutantes con permiso (+3).

## HU-105 — tope de descuento por rol y separación pedir/decidir (VTA-04)

`0011-sales-discount-authorization.sql` (`HU-003`) ya había dejado anotado en su propio comentario
que el tope por rol quedaba fuera de alcance. Se construyó: `sales.discount_cap_role` declara un
tope propio por rol, que gana sobre el del negocio (el más alto entre los roles del usuario que
tengan uno configurado) — sin ninguno, sigue rigiendo el tope del negocio, comportamiento
idéntico al de antes de esta historia.

Las otras dos piezas de la aceptación de `VTA-04` que faltaban: `authorizeQuote` ahora rechaza si
quien autoriza es la misma persona que pidió el descuento (`sales.quote.discount_requested_by`,
mismo criterio que `iam.decideApproval`, `HU-083`), y la autorización queda registrada en
`audit.log` con usuario y fecha — antes solo publicaba un evento de dominio, que no es lo mismo
que quedar auditado de forma consultable.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 130 tablas (+1). `check-authz`:
146/156 rutas mutantes con permiso (+1).

## HU-106 — productos vendibles: categoría, disponibilidad y en paquetes (CAT-02)

Último requisito _Must_ sin construir de `catalog`. Vender un producto suelto ya funcionaba
(`sales.quote_line` admite `kind: "product"` como línea libre desde siempre) — lo que faltaba
era la categoría, la disponibilidad por sucursal, y que pudiera formar parte de un paquete.

No se creó un `catalog.product` paralelo: `inventory.product` ya es el producto vendible (nombre,
unidad, costo, precio, y el mismo que se descuenta de stock). Se le agregó `category_id`
(apunta a `catalog.category` por id, sin `FK` real entre esquemas — mismo criterio que
`scheduling.appointment.service_id` hacia `catalog.service`) e `inventory.product_branch`, mismo
patrón exacto que `catalog.service_branch` (`HU-103`). `catalog.package_item.service_id` pasa a
opcional y se agrega `product_id`, con una restricción que exige exactamente uno de los dos por
ítem — un paquete ahora puede mezclar servicios y productos.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 131 tablas (+1). `check-authz`:
148/158 rutas mutantes con permiso (+2).

## HU-107 — reversa de un cobro con su asiento contrario (FIN-15)

Bug de corrección, no un requisito sin construir: `reversePayment` pedía motivo, exigía el
permiso sensible y marcaba el pago como `reversed`, pero nunca asentaba nada — el saldo del
cliente seguía mostrando el cobro como recibido. Ahora asienta su contrario (mismas cuentas que
el cobro, débito y crédito invertidos, mismo patrón que `refundPayment`/`COB-06`) y, si el cobro
tenía costo financiero propio (`FIN-07`, `HU-104`), también reversa ese asiento — sin esto, la
cuenta de caja/banco quedaba con un saldo que no cierra tras anular un cobro con costo.

`pnpm verify` completo en verde salvo lo ya conocido, incluido el invariante de que el libro
nunca queda desbalanceado. `check-rls`/`check-authz` sin cambios (ninguna tabla ni ruta nueva,
corrección dentro de una función existente).

## HU-108 — versionado de plantillas de ficha (REG-05)

`records.template` solo tenía alta y listado — no existía ninguna forma de publicar una
plantilla nueva una vez creada, así que hoy no hay un bug activo (nada edita una plantilla en
producción), pero tampoco estaba construido: un negocio no tenía cómo agregar un campo a su
plantilla sin tocar la base directamente, lo que sí rompería las fichas ya guardadas. Se agregó
`records.template_version` (de solo inserción, mismo `forbid_mutation` que ya usa
`records.record_version`): cada publicación agrega una fila nueva sin tocar ninguna anterior.
`records.template` sigue siendo el estado vigente (lo que lee una ficha nueva); `records.record`
ahora guarda con qué versión se validó (`template_version`), así que "una ficha guardada con la
versión 2 se sigue leyendo igual después de publicar la 3" es verificable:
`GET /v1/records/templates/:id/versions/:n` siempre devuelve esa versión puntual, sin importar
cuántas se publicaron después. Las plantillas creadas antes de esta historia recibieron su
versión 1 retroactiva con los campos que ya tenían.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 132 tablas (+1). `check-authz`:
149/159 rutas mutantes con permiso (+1).

## HU-109 — insumo con proveedor habitual, conservación, y bloqueo al estar inactivo (INV-01)

Faltaban las dos últimas piezas de la definición de `INV-01` (`supplier`, `storage_conditions`,
texto libre en `inventory.product`) y, al revisar el código para agregarlas, se encontró que la
aceptación tampoco se cumplía: `active` solo filtraba listados, nada impedía recibir ni consumir
stock de un insumo desactivado. Se agregó el bloqueo en `moveInTx` —el punto único por el que
pasa cualquier entrada o salida— para los movimientos `in`/`out` reales; un ajuste por conteo
sigue permitido (se asienta como `in`/`out` por dentro, pero no es "comprar" ni "consumir", así
que lleva un `skipActiveCheck` explícito). También se agregó `deactivateProduct`/
`activateProduct`, que no existían: sin ellos, "inactivo" no era algo que se pudiera lograr desde
la API.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls` sin cambios (columnas nuevas,
no tabla). `check-authz`: 151/161 rutas mutantes con permiso (+2).

## HU-110 — pruebas de resistencia a inyección del copiloto (CPL-08)

Sin código de producción nuevo: el mecanismo ya existía (`classify` resuelve contra un conjunto
cerrado de intents, nunca ejecuta texto libre; `assertAllowedQuestion` rechaza intención
destructiva antes de clasificar; `assertGrounded` descarta cualquier cifra que el modelo
"redacte" sin respaldo en los hechos reales) pero no tenía ningún test — el módulo `copilot` no
tenía ningún archivo de prueba de dominio. Se agregó, centrado en los tres mecanismos juntos.

`pnpm verify` completo en verde. `check-rls`/`check-authz` sin cambios (solo pruebas).

## HU-111 — un insumo inactivo no interrumpe el consumo automático al atender

Regresión encontrada en un repaso posterior a `HU-109`: el bloqueo que esa historia agregó en
`moveInTx` rompía el contrato de `consumeForAppointment` (el consumo automático de insumos al
marcar un turno como atendido, `HU-055`), que está deliberadamente diseñado para nunca
interrumpir la atención de un paciente — "si un insumo no alcanza, se informa y se sigue". Un
insumo inactivo en la receta de un tratamiento hacía que `moveInTx` lanzara un error, y
`apps/worker/src/handlers.ts` llama a esa función sin try/catch, después de ya haber devengado
la comisión del profesional: un turno atendido con un insumo desactivado hubiera roto todo el
manejador del evento a mitad de camino.

Mismo tratamiento que el stock insuficiente: se chequea `active` antes de intentar el
movimiento; si está inactivo, se agrega a `missing` y se sigue con el resto de la receta. El
bloqueo de `moveInTx` para llamadas directas (alta manual, recepción de lote, consumo manual de
lote) sigue intacto — solo `consumeForAppointment` necesitaba el chequeo previo.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios.

## HU-112 — conciliación con Mercado Pago también por credencial propia (COB-07)

`reconcilePayments` solo pedía los pagos aprobados de la cuenta compartida de la plataforma —
los de un negocio con su propia credencial (`COB-01`, `HU-062`) nunca entraban, porque viven en
otra cuenta de Mercado Pago. No hacía falta ninguna decisión nueva: `paymentPortForToken` y
`allActiveCredentials` ya existían y ya se usaban juntas en `fetchPaymentAcrossCredentials`;
`reconcilePayments` ahora pide los pagos aprobados a la cuenta compartida **y** a cada
credencial propia activa, antes de buscar huecos — el resto de la lógica no cambió.

**Bug de prueba encontrado y corregido, no del código de producción**: el primer intento de la
prueba creaba la credencial propia para el mismo tenant que usa el resto del archivo, y la
desactivaba al final — pero `resolvePaymentPort` deshabilita el token global para un negocio que
"configuró credenciales alguna vez pero ninguna quedó activa" (`COB-01`), así que esa única
credencial, aunque desactivada, rompía todos los pagos con token global del resto del archivo
(conciliación, reembolsos). Se corrigió usando un tenant propio y descartable solo para esa
credencial, sin tocar el tenant compartido.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`/`check-authz` sin cambios.

## HU-113 — filtro de sucursal transversal en los reportes restantes (REP-02)

Hallazgo transversal de `HU-100`/`HU-104` ("filtro de sucursal solo en 3 de 11 reportes"), hoy
4 de 13 con `HU-112`: `revenueSummary`, `appointmentsSummary`, `topServices`, `retention`,
`dashboard`, `paymentsByMethod`, `firstVisits`, `profitability` y `profitabilityByPaymentMethod`
ganan un `branchId?` opcional, mismo patrón `AND ($N::uuid IS NULL OR branch_id = $N::uuid)` que
ya usaban `cashControl`/`agendaDetail`/`professionalProduction`/`noShowReport`. Las cuatro tablas
que alimentan estos reportes (`sales.sale`, `scheduling.appointment`, `finance.payment`) ya
tenían `branch_id NOT NULL`: no hizo falta ninguna migración ni decisión de producto, solo
repetir el filtro que ya existía cuatro veces. `retention` filtra las dos CTE (anterior y
actual): "retención en una sucursal" exige que la visita anterior y la actual hayan sido ahí.
`firstVisits` filtra la CTE de "primera visita": al filtrar por sucursal, pasa a significar
"primera visita en esa sucursal", no "primera visita del paciente en la vida" — coherente con
cómo ya se comportan el resto de los reportes filtrados.

**Diseño de las pruebas, sin montos fijos**: en vez de fijar importes exactos (lo que ya hace
cada prueba existente de cada reporte), las nuevas pruebas comparan "sin filtro" contra
"filtrado por la sucursal donde ocurrió todo" (tienen que coincidir) y "filtrado por una
sucursal que nunca se usó" (tiene que dar vacío/cero) — así no dependen de qué otras pruebas del
archivo corrieron antes ni de cuánto acumularon. Al escribirlas se encontró que el efectivo
_no_ está aislado a la sucursal de convención del archivo (`BRANCH`): "el control de caja del
período" cobra en efectivo en otra sucursal (`branchPropia`), así que comparar el total de
efectivo sin filtrar contra el filtrado por `BRANCH` es inválido — se corrigió comparando solo la
tarjeta (que sí queda aislada, mismo criterio que ya usaba la prueba de `REP-09`) y, para el
total general, comparando `amountMinor`/`count` sin el `share` (que depende del total de todos
los medios y por eso difiere entre filtrado y sin filtrar).

Para probar `retention` con datos reales (nada en el resto del archivo crea una atención en el
período _anterior_) se insertó una atención de "ayer" y otra de "hoy" directo por SQL, ancladas a
`hoy` (no a `Date.now()`) para no quedar del lado equivocado de la medianoche.

`pnpm verify` completo en verde salvo lo ya conocido — y, al correr esta historia muy cerca de la
medianoche UTC, aparecieron dos fallas adicionales de reloj (`HU-050` del copiloto y `HU-107` de
producción por profesional, cuyo segundo turno cruzó a "mañana") que desaparecen apenas el reloj
real pasa la medianoche; no son de esta historia. `check-rls`/`check-authz` sin cambios (sin
tablas nuevas; los parámetros nuevos son de lectura, ya cubiertos por `reports.read`).

## HU-114 — asesor y origen en ventas, y los reportes que faltaban (REP-06, ADR-018)

`sales.quote`/`sales.sale` ganan `advisor_id`/`origin` (catálogo cerrado: `redes`/`referido`/
`web`/`local`/`otro`), los dos opcionales — se capturan al crear el presupuesto y `convertQuote`
los copia a la venta, no se piden de nuevo al convertir. Dos reportes nuevos resuelven el resto
de `REP-06` ("ventas por período, sucursal, asesor, origen y estado; presupuestos pendientes y
convertidos"): `GET /v1/reports/sales` agrupa `sales.sale` por asesor/origen/estado del período
(filtra por `converted_at`, mismo criterio que `revenueSummary`), con el total general sumando
exactamente los grupos; `GET /v1/reports/quotes` agrupa `sales.quote` por estado (filtra por
`created_at`), separando pendientes (`draft`/`sent`/`accepted`/`pending_authorization`) de
convertidos.

`check-authz` también sumó al catálogo de lecturas sensibles dos rutas de una historia anterior
que habían quedado afuera por descuido (`professional-production`, `payment-method-
profitability`, de `HU-100`/`HU-104`) — el chequeo no fallaba por su ausencia (la lista solo
valida lo que está, no exige que todo lo sensible esté listado), pero corresponde que estén.

`pnpm verify` completo en verde — las fallas de reloj que habían aparecido corriendo `HU-113`
cerca de la medianoche UTC ya no aparecen, confirmando que eran justamente eso. `check-rls`:
132 tablas (sin cambio, solo columnas nuevas). `check-authz`: 68 lecturas sensibles (+4: las dos
de esta historia y las dos que faltaban de antes).

## HU-115 — campos de firma y calculado en fichas clínicas (REG-02, ADR-019)

`TemplateField.type` gana `"signature"`/`"calculated"`. Un campo `calculated` lleva una
`formula` (ej. `"peso/(altura*altura)"` para IMC) que `evaluateFormula` resuelve con un parser
propio chico (`+ - * /`, paréntesis, números y nombres de campo — nunca `eval()`/`Function()`);
`computeCalculatedFields` lo recalcula siempre contra el contenido que se está guardando, en los
tres puntos donde se escribe (`startRecord`, `saveDraft`, `amendRecord`) — lo que el cliente
mande para esa clave se descarta, es un valor derivado. Sin los datos que la fórmula necesita, el
campo queda ausente, no en cero. Un campo `signature` no necesitó ninguna regla nueva: su trazo
entra como texto en el mismo `content` (JSONB) que ya usa cualquier campo, y el
`required`/`unknown` genérico ya lo trata como un campo de texto obligatorio.

**Corrección sobre la marcha**: `ADR-019` asumía que `records` ya capturaba un trazo de firma al
cerrar una ficha (`signRecord`) y que el campo nuevo reutilizaría eso. Al revisar el código,
`signRecord` solo cambia el estado a `signed` con autor y momento — nunca capturó ninguna imagen
ni trazo. El ADR se corrigió (commit aparte, `39f6b7d`) explicando la razón real por la que
"firma" sigue siendo barata: un trazo vectorial es texto, entra en `content` sin storage nuevo,
reutilice o no un mecanismo que ya existía.

`pnpm verify` completo en verde. `check-rls`/`check-authz` sin cambios (sin tablas ni rutas
nuevas — el campo nuevo vive dentro de `content`, ya cubierto por los permisos de `records`).

## HU-116 — registro de errores por negocio (PLT-09, ADR-020)

`platform.error_log` (tenant-aislado por RLS) guarda cada 5xx/excepción no capturada con ruta,
método, código, mensaje y momento. `GET /v1/platform/tenants/:id/usage` gana `errors` con el
conteo del período. Lo escribe un único lugar: el hook `onResponse` global de
`apps/api/src/observability.ts`, para cualquier ruta de cualquier módulo.

**Hallazgo de paso**: `observability.ts` ya tenía, desde antes, el código para loguear la causa y
la traza de un 5xx (`(reply as { error?: Error }).error`) — pero nada en el proyecto asignaba
nunca `reply.error`. Se corrigió en los 23 `routes.ts` que convierten errores a `problem+json`
(uno por módulo, body idéntico en todos: `fallo`/`fail`), agregando la misma línea en cada uno.
Mismo patrón que ya se vio con `audit.recordAccess` y `occupancyRate()`: pieza construida, nunca
conectada.

**`tools/ci/check-rls.mjs` ganó precisión**: excluía el esquema `platform` entero (sus tablas son
globales por diseño), pero `platform.error_log` es una tabla de negocio real que vive ahí por
conveniencia de módulo. Se agregó un allowlist explícito (`PLATFORM_TABLAS_DE_NEGOCIO`) en vez de
inferir por la presencia de `tenant_id` — se probó esa heurística y dio falsos positivos contra
tablas administrativas de `platform` que sí tienen `tenant_id` como referencia, no como
discriminador de RLS (`feature_flag`, `invoice`, `tenant_module`, `tenant_provisioning`,
`tenant_route`), así que se descartó por demasiado riesgosa para tablas que no diseñé en esta
historia.

`pnpm verify` completo en verde salvo lo ya conocido. `check-rls`: 133 tablas (+1,
`platform.error_log`, ahora sí verificada). `check-authz`: sin cambios (ninguna ruta nueva).

## HU-117 — sesión real para la consola de superadmin (PLT-12, ADR-014)

`platform.operator` pasa de un token estático sin vencimiento a contraseña (`password_hash`,
mismo argon2id que cualquier contraseña del sistema) + sesión (`platform.operator_session`,
vence a las 12 h, mismo `SESSION_TTL_MS` que `iam`). `POST /v1/platform/auth/login` emite el
token; `authenticateOperator` ya no mira `operator.token_hash` en absoluto — el viejo camino
queda dado de baja, no las dos formas en paralelo (tal como pidió `ADR-014`). Con esto, **`PLT`
queda en 12/12** (junto con `HU-116`, que cerró `PLT-09` el mismo día).

Esto obligó a tocar los dos archivos de prueba que sembraban un operador insertando el
`token_hash` directo y usándolo como bearer sin pasar por ningún login
(`platform.test.ts`, `payments.test.ts`): ahora siembran `password_hash` y llaman a
`/v1/platform/auth/login` una vez, en su propio `beforeAll` — el resto de cada archivo no
cambió, porque `auth`/`authOperador` sigue siendo el mismo objeto de headers de siempre, solo que
ahora se completa después de loguearse en vez de al definir la constante.

`pnpm verify` completo en verde. `check-rls`: sin cambios (`platform.operator_session` es
administrativa de plataforma, como el resto de ese esquema salvo `error_log`). `check-authz`:
sin cambios (`platform` está exento de ese chequeo completo, por la misma razón de siempre: no
usa `requirePermission`, usa `requireOperator`).

## HU-118 — TOTP obligatorio para roles administrativos, con margen (IAM-03, ADR-015)

`iam.app_user.totp_grace_until` se fija la primera vez que alguien recibe un rol administrativo
(`admin`/`owner`) sin TOTP confirmado — desde `bootstrapAdmin` (primer usuario) y desde
`assignRole` (cualquier alta posterior), nunca se reinicia después. `login` avisa con
`totpEnrollmentDue` mientras corre; vencido sin confirmar, un tercer `preHandler` global en
`apps/api/src/server.ts` (mismo patrón que el cupo de usuarios del plan) bloquea cualquier ruta
salvo inscribirse, confirmar y cerrar sesión — deliberadamente **no** exime desactivar el
segundo factor, para que eso no sea la forma trivial de evadir la regla.

Administradores ya existentes (antes de esta historia) recibieron el mismo margen de 7 días
desde el día del despliegue, por un backfill en la migración — no desde que recibieron el rol
hace tiempo, para no bloquear a nadie el primer día.

`packages/modules/iam/src/domain/iam.test.ts` es el primer archivo de pruebas de dominio de
`iam` (no existía ninguno) — cubre solo la función nueva (`totpEnrollmentOverdue`), no todo el
dominio del módulo.

`pnpm verify` completo en verde, incluida la suite entera (no solo `iam`): el nuevo guardián
corre en cada solicitud autenticada de cualquier módulo, así que hacía falta confirmar que no
rompía nada fuera de `iam` — no rompió nada. `check-rls`/`check-authz` sin cambios (columna
nueva, no tabla; `iam` ya está exento de `check-authz` desde siempre).

## HU-119 — archivo e imagen en fichas clínicas, cierra REG-02 (ADR-019)

El usuario preguntó "¿el resto se puede desarrollar?" sobre lo que había quedado diferido —
reviso de nuevo antes de responder y encontré que `ADR-019` se había equivocado otra vez (como
con la firma en `HU-115`): "no hay ningún proveedor de almacenamiento elegido" era falso.
`documents` ya tiene `StoragePort`/`LocalStorage` completo y `uploadDocument` ya admite
`ownerType: "record"` desde antes de esta historia — el modelo ya contemplaba que una ficha sea
dueña de un archivo.

`records` pasa a depender de `@aurea/module-documents` (una sola puerta, solo su índice
público). `TemplateField.type` gana `"file"/"image"`; `uploadRecordField` valida que la ficha
exista, esté en borrador y que la clave sea de ese tipo, y delega toda la subida (tamaño, tipo,
cupo de almacenamiento del plan, disco) a `documents.uploadDocument` — `records` no implementa
nada de storage. El campo guarda el `documentId`, no el binario; completar el campo usa el
mismo `PUT /v1/records/:id` de siempre, sin ninguna regla de fusión nueva. La lectura reusa
`GET /v1/documents/:id`, ya existente.

Con esto, **`REG-02` queda completo** (los cuatro tipos de campo que faltaban: firma, calculado,
archivo e imagen).

`pnpm verify` completo en verde, incluida la suite entera (1187 pruebas) y `check:boundaries`
(nueva dependencia entre módulos, sin violar ninguna regla). `check-rls`: sin cambios (ninguna
tabla nueva). `check-authz`: 152/162 (+1, la ruta nueva ya declara `requirePermission`).

## HU-120 — configuración fiscal y emisión de comprobante simulado (COB-08, COB-09)

Al revisar si `COB-08/09/10` (facturación fiscal AFIP, hasta ahora dada por completo bloqueada)
se podía desarrollar, se encontró que casi todo el modelo de `COB-08` ya existía sin usarse:
`app.legal_entity.tax_id`/`tax_condition` (identificador fiscal y condición impositiva) y
`app.branch.fiscal_point` (punto de venta, capturado al crear una sucursal, nunca leído por
nada). Solo faltaba el certificado y su vencimiento — se agregó
`app.legal_entity.certificate_expires_at`, con `org.certificateStatus` (mismo patrón que
`inventory.lotStatus`, `HU-101`: `sin_certificado`/`vigente`/`por_vencer`/`vencido`).

`finance` ganó su propio puerto fiscal (`FiscalPort`/`FakeFiscalProvider`, deliberadamente
separado del scaffold genérico `integrations.issueFiscal` — mismo criterio que ya separó a
`payments` de `integrations` para Mercado Pago; ese scaffold además usaba el campo equivocado
del cliente, `document` en vez de `tax_id`, otro motivo más para no reusarlo).
`finance.issueFiscalInvoice` carga la sucursal y su entidad legal, rechaza si el certificado no
está vigente (`PRECONDITION_FAILED`, `COB-08`), y si está bien emite contra el adaptador
simulado y guarda el comprobante en `finance.fiscal_invoice`, vinculado a la venta.

`COB-10` (cola de reintentos, _Should_) y el adaptador real de AFIP (bloqueado: sin CUIT ni
certificado reales) quedan fuera, documentados.

`pnpm verify` completo en verde, suite entera (1195 pruebas). `check-rls`: 134 tablas (+1).
`check-authz`: 154/164 rutas mutantes (+2: el `PUT` de certificado en `org`, el `POST` de emisión
en `finance`) y 70 lecturas sensibles (+2, los dos `GET` de consulta de comprobantes).

## HU-121 — rentabilidad agrupada por servicio y sucursal (REP-08)

El usuario preguntó "¿tenemos bloqueos? ¿podemos avanzar?" — un repaso completo de
`cobertura-requisitos.md` contra las prioridades del análisis funcional encontró que `REP-08`
era el único requisito _Must_ que seguía sin construir y sin ninguna decisión de producto
pendiente: `reports.profitability()` ya calculaba ingreso/costo/margen, pero por sesión
individual, no agrupado. `GET /v1/reports/profitability-by-service` agrupa esa misma consulta
por `branch_id`+`service_id` (mismo join de costo, mismo criterio de "sesión no atendida no
suma"), con el mismo filtro de sucursal que el resto de los reportes desde `HU-113`.

Con esto, **no queda ningún requisito _Must_ construible sin una decisión de producto
pendiente** — lo que sigue (retención de `audit.log`, adaptador real de AFIP, `COB-10`,
`INT-01`/`07`, `CPL-01-07`, y todo lo _Should_/_Could_ restante) está bloqueado por algo externo,
diferido por decisión explícita, o es de prioridad menor.

`pnpm verify` completo en verde (1196 pruebas). `check-rls`: sin cambios (ninguna tabla nueva).
`check-authz`: 71 lecturas sensibles (+1).

## Despliegue de pruebas para colegas (2026-12-12)

Al poner AUREA a prueba de personas reales se encontró que ya había un backend desplegado (Render,
URL en `apps/web/vercel.json`) con una base Neon (`aurea-dev`) cuyas migraciones estaban
desactualizadas — `tools/db/migrate.mjs` no tenía soporte TLS, necesario para conectarse a Neon; se
agregó la variable opcional `POSTGRES_SSL=require` y se aplicaron las 51 migraciones pendientes
(101/101 al día). Se provisionó un operador de plataforma y un negocio de demostración con datos
ficticios, sin comunicaciones (email/WhatsApp) ni Mercado Pago configurados, por pedido explícito
del usuario. Detalle completo en `pendientes.md`.

## HU-122 — alias de negocio en el login

El campo "Negocio" del login pedía el UUID del tenant tal cual — ya lo decía el propio texto de
ayuda: "en producción se resuelve por el dominio". Como el despliegue de pruebas comparte el
dominio de Vercel (sin subdominio por negocio todavía), se adelantó esa resolución al login mismo:
antes de autenticar, llama a `GET /v1/tenant/resolve?host=<lo tipeado>` (ya existía, pensado para
resolver host→tenant) y usa el `tenantId` que devuelva; si no hay ninguna ruta con ese alias, sigue
funcionando como antes (lo tipeado se usa directo como identificador). Se agregó una fila de datos
en `platform.tenant_route` (`host = 'tienda1'`) para el negocio de demostración — no es una
migración, es un dato del entorno de pruebas.

`tsc --noEmit` de `apps/web` en verde. `pnpm verify` completo en verde.

## Bug — el menú «Más» no abría en ancho angosto

Reportado por el usuario probando el sitio real desplegado: "toco más y no hace nada". Causa:
`overflow-x: auto` en `.site-menu` fuerza por spec a `overflow-y: auto` en el mismo elemento,
recortando verticalmente el desplegable `position: absolute` de «Más» (que vivía adentro). Se sacó
ese `<details>` a su propio `<ul>` (`.site-menu-mas`), fuera del contenedor con scroll. Confirmado
con Chromium headless a 768px y 1024px — el desplegable se ve completo en ambos anchos. Detalle en
`pendientes.md`.

## Relevamiento de diseño/UX del 2026-12-12 — dos correcciones más y HU-123

Siguiendo el punteo de `mejoras.md`, se corrigieron dos problemas de la interfaz sin historia
nueva (son arreglos sobre funcionalidad ya construida): el botón «Más» ya no cambia de etiqueta al
elegir una sección secundaria (perdía su apariencia de menú y corría el resto del encabezado), y el
Panel ahora distingue "cargando sucursales" de "no hay ninguna" (antes mostraba el mensaje de vacío
también mientras cargaba). Se sumó un indicador de carga compartido (`Cargando.tsx`, con giro) para
reemplazar los textos planos "Cargando…" en Caja, Auditoría, Ajustes, Cobros, Inventario,
Suscripción y Portal — no reduce la demora real (eso sigue abierto, ver abajo), solo deja claro que
hay algo en curso. Detalle de ambos en `pendientes.md`.

El tercer punto del punteo, la pantalla de superadmin, resultó ser una **regresión**, no una
pantalla faltante: la consola en `/admin` ya existía (completa: centros, planes, facturación), pero
quedó rota en silencio desde HU-117 (2026-12-08, ADR-014), que cambió el login a contraseña real y
nunca actualizó ni `tools/db/operator-add.mjs` (seguía generando el viejo token estático) ni el
formulario de `Admin.tsx` (seguía pidiendo ese token). Ver **HU-123**.

## HU-123 — restaurar acceso a la consola de superadmin (regresión de HU-117)

`tools/db/operator-add.mjs` ahora genera una contraseña real (argon2id, mismos parámetros que
`iam.hashPassword`) y la guarda en `password_hash`, no en el `token_hash` que ya nadie lee.
`Admin.tsx` cambia su formulario de "pegar un token" a correo + contraseña, usando la ruta que ya
existía desde HU-117 (`POST /v1/platform/auth/login`, vía la nueva `loginOperador` en
`api-admin.ts`). Nada cambia en el backend. Verificado localmente: alta de un operador de prueba,
login por API con curl, y login real en el navegador (Chromium headless) mostrando la consola con
datos reales (centros, facturación, planes). `tsc --noEmit` en limpio. Queda pendiente el pushear
(instrucción del usuario: avanzar todo en local por ahora).

## Decisiones de producto, ronda del 2026-12-08

El usuario pidió explícitamente todas las decisiones de producto pendientes, en formato de
opciones. Se repasó `cobertura-requisitos.md`/`pendientes.md` completos y se presentaron en tres
rondas de preguntas; cada una quedó como su propio ADR (`docs/adr/ADR-014` a `ADR-024`), resumen
en `pendientes.md`. De las seis que habilitaban trabajo nuevo, **cinco se construyeron**:
`ADR-014` (sesión real de superadmin, `PLT-12` → `HU-117`), `ADR-015` (TOTP obligatorio con
período de gracia, `IAM-03` → `HU-118`), `ADR-018` (asesor y origen en ventas, `REP-06` →
`HU-114`), `ADR-019` (firma y campo calculado en fichas, `REG-02` → `HU-115`), `ADR-020`
(definición de "error" en el reporte de uso, `PLT-09` → `HU-116`). La sexta, `ADR-017` (API
pública, `INT-01`), se había aprobado para construir ya — al ir a implementarla no había ningún
consumidor concreto, así que el propio ADR se revisó el mismo día y quedó diferida, para no
inventar el alcance (ver más abajo). Quedan diferidas por decisión explícita, no por deuda:
`ADR-016` (historial de uso de credenciales a terceros, `INT-03`), `ADR-017` (API pública,
`INT-01`), `ADR-022` (calendario externo, `INT-07`), `ADR-024` (copiloto con ejecución de
acciones, reconfirma la pausa del 2026-12-05). Dos se resolvieron sin ningún código nuevo:
`ADR-021` (el alcance "cartera" no aplica a acciones agregadas de `engagement`/copiloto) y
`ADR-023` (un lote insuficiente bloquea y pide elegir otro — `consumeLot` ya lo hacía).

Con esto, el ciclo completo de esta ronda de decisiones queda cerrado: nada pendiente de
construir sin una decisión tomada, y nada diferido sin su razón documentada.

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

## HU-124 — alta y baja de sucursales desde la consola del negocio (ORG-01/ORG-02)

Pablo Renzo pidió priorizar, tomando SIAP como referencia: procedimiento/tratamiento, productos
con lote y vencimiento, sucursales, multi-país y multi-moneda. Una auditoría de brechas (SIAP vs
AUREA, en segundo plano) encontró que `ORG-01`/`ORG-02` ya estaban especificados y con backend
completo desde antes, sin ninguna pantalla. Esta historia cierra esa brecha de frontend y,
revisando `deactivateBranch`, encontró además un criterio de `ORG-02` nunca cumplido: desactivar
una sucursal no verificaba turnos futuros (el chequeo solo contaba `app.branch_hours`, con un
comentario ya desactualizado).

Se agregó `hasFutureAppointments` a la API pública de `@aurea/module-scheduling` (nueva
dependencia de `org` sobre `scheduling`, sin ciclo) y `assertCanDeactivateBranch` en el dominio de
`org`; `deactivateBranch` ahora rechaza con `412` si hay un turno `scheduled`/`confirmed`/`in_room`
futuro en esa sucursal. En el frontend, `Ajustes.tsx` suma una sección "Sucursales del negocio"
(lista con estado, alta de sucursal y, si hace falta, de una segunda entidad legal, baja con el
guardia ya mencionado); `App.tsx` refresca el selector de sucursal activa después de cada cambio.

Verificado: `packages/modules/org/src/domain/org.test.ts` (16, incluida la nueva),
`apps/api/src/org.test.ts` (18, incluidas las 2 nuevas contra Postgres real: rechaza con turno
futuro, acepta tras cancelarlo), `pnpm typecheck` (39/39), `pnpm test` (1210/1211 — el único rojo,
`boundaries.test.ts`, es un ciclo preexistente dentro de `comms`, ajeno a este cambio),
`check:rls`, `check:authz` y `check:historias` en verde. Frontend verificado con build local +
Chromium headless + API mockeada (alta, rechazo con turno futuro, mensaje de error visible). `lint`
y `check:boundaries` completos siguen con la misma deuda preexistente ya documentada en HU-123
(formato de historias viejas, ciclo de `comms`), ninguna de origen en este cambio.

## HU-125 — catálogo de tratamientos: alta, categorías, precio por sucursal y disponibilidad (CAT-01/04/05/09/10)

Segundo punto de la cola de Pablo, después de sucursales (`HU-124`). Mismo patrón de brecha: el
módulo `catalog` ya tenía completo y probado crear servicio, categorías, versiones de precio por
sucursal o por todo el negocio y disponibilidad por sucursal, pero la única pantalla que llamaba a
`POST /v1/catalog/services` era la tarjeta de onboarding "Primeros Pasos", que desaparece para
siempre después del primer tratamiento — no había forma de cargar un segundo.

No se tocó nada del backend: todo lo que esta historia expone ya existía. Se agregaron wrappers en
`apps/web/src/api.ts` (`categorias`, `crearCategoria`, `tratamientos`, `crearTratamiento`,
`fijarPrecio`, `habilitarEnSucursal`, `deshabilitarEnSucursal`) y una vista nueva,
`apps/web/src/paginas/Tratamientos.tsx`, con su entrada de menú en `Marco.tsx` — listado agrupado
por categoría con el precio ya resuelto, alta de tratamiento y de categoría, y controles por
servicio para fijar un precio (todo el negocio o una sucursal puntual) y para
habilitar/deshabilitar su disponibilidad en una sucursal.

Quedó fuera de alcance, documentado en la historia: editar/desactivar un servicio ya creado (sin
endpoint hoy), paquetes/protocolos (`CAT-03`, falta el `GET` de listado en el backend — una brecha
mayor que ésta) y la taxonomía de "grupo"/"especialidad" que menciona `CAT-01` sin tener campo en
`ServiceInput` (SIAP la tiene más rica: Especialidades, Grupos, Zonas, Tipos de sesión — requiere
conversación de alcance con Pablo/el usuario).

Verificado: `packages/modules/catalog` (13) y `apps/api/src/catalog.test.ts` (16), sin cambios,
siguen en verde. `pnpm typecheck` (39/39), `pnpm test` (1210/1211 — mismo rojo preexistente de
`boundaries.test.ts`, el ciclo de `comms`, ajeno a este cambio), `check:rls`, `check:authz` y
`check:historias` en verde. Frontend verificado con build local + Chromium headless + API
mockeada (listado agrupado por categoría con precio resuelto, alta de tratamiento con aviso de
éxito). `lint` y `check:boundaries` completos siguen con la misma deuda preexistente ya
documentada en HU-123/HU-124.

## HU-126 — lotes y vencimientos de productos desde Inventario (INV-05)

Tercer punto de la cola de Pablo Renzo, después de sucursales (`HU-124`) y tratamientos
(`HU-125`). Mismo patrón otra vez: `INV-05` (ingreso por lote, aviso previo configurable, estado
vigente/por_vencer/vencido, y un lote vencido exige autorización explícita con motivo) estaba
completo y probado en el backend desde `HU-101`, pero `Inventario.tsx` nunca llamaba a
`receiveLot`/`listLots`/`consumeLot`.

No se tocó nada del backend. Se agregó, dentro de la sección de detalle de un producto
(`seleccionado`) que ya existía en `Inventario.tsx`, una subsección "Lotes": listado con código,
saldo, vencimiento y una etiqueta de estado con color (verde/amarillo/rojo, mismas convenciones
`.etiqueta`/`.estado-*` que ya usaba la agenda), formulario para recibir un lote nuevo, y un
control de consumo por lote que, si está vencido, exige tildar "autorizar igual" y escribir un
motivo antes de intentar la llamada (la API igual exige el permiso `inventory.lot.consume.override`
del lado del servidor; si falta, el error se muestra tal cual, sin ocultarlo).

Verificado: `packages/modules/inventory` (13) y `apps/api/src/inventory.test.ts` (19, incluidos los
5 de "lotes y vencimientos"), sin cambios, siguen en verde. `pnpm typecheck` (39/39), `pnpm test`
(1210/1211 — mismo rojo preexistente de `boundaries.test.ts`), `check:rls`, `check:authz` y
`check:historias` en verde. Frontend verificado con build/dev local + Chromium headless + API
mockeada (lote vigente y vencido distinguidos visualmente, alta de lote con aviso de éxito,
control de "autorizar igual" visible solo en el lote vencido).

## HU-127 — país y moneda base del negocio (FIN-16, preparación de arquitectura)

Último punto de la cola de Pablo Renzo, después de sucursales (`HU-124`), tratamientos (`HU-125`)
y lotes/vencimientos (`HU-126`). A diferencia de esas tres, no era solo falta de pantalla: `FIN-16`
especificaba muy poco y "país" de negocio no existía como configuración en ningún lado. El alcance
se acordó explícitamente con el usuario (ver historia): Argentina/ARS es la única opción válida
hoy, pero se reemplazan todos los hardcodeos de `"ARS"` existentes aunque el valor no cambie — a
pedido explícito del usuario, que además lo convirtió en regla de proyecto
("Nada de hardcodear configuración de negocio", agregada a `AGENTS.md`).

Se agregaron dos claves nuevas de `app.setting` (`org.country`, `finance.currency`, alcance
tenant) con validación de dominio (`assertSettingValue` en `org`). Para evitar un ciclo de
dependencias entre módulos (`org` ya depende de `scheduling` y `billing`), la moneda del negocio se
resuelve una vez por request en un `preHandler` de `apps/api/src/server.ts` (mismo patrón que el
`preHandler` de cupo de usuarios) y se propaga por `x-tenant-currency`; un helper nuevo en
`@aurea/kernel`, `monedaDelTenant(headers)`, reemplaza los ~18 call-sites que hardcodeaban
`parse(monto, "ARS")` en la capa de interfaz de `inventory`, `sales`, `catalog`, `finance`,
`payments`, `billing` y `scheduling`. Frontend: sección nueva "País y moneda del negocio" en
`Ajustes.tsx` (alcance tenant, no por sucursal).

Verificado: `pnpm typecheck` (39/39), `pnpm test` (1218/1219 — 8 pruebas nuevas, mismo rojo
preexistente de `boundaries.test.ts`), `check:rls`, `check:authz`, `check:historias` y
`check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`, ajenos a este cambio).
Frontend verificado con build local + Chromium headless + API mockeada: valor por defecto
(Argentina/ARS, origen "valor por defecto"), guardado explícito con el origen actualizándose al
instante, rechazo de un valor no soportado.

Queda explícitamente fuera (ver historia): reglas impositivas/de facturación por país, habilitar
un segundo país/moneda real, conversión de cambio entre monedas (lo que pide literalmente
`FIN-16`), formateo de montos sensible a la moneda en el frontend. Con esto se cierra la cola de
5 puntos que priorizó Pablo Renzo (sucursales, tratamientos, lotes/vencimientos, y la base de
multi-moneda); multi-país real sigue pendiente de una conversación de alcance aparte (qué reglas
impositivas y de facturación necesita cada país).

## HU-128 — Protocolos y paquetes: listado, detalle, edición y precio cerrado (CAT-03)

Primer ítem trabajado bajo la nueva metodología del backlog (`docs/backlog-siap/`): comparar
contra **SIAP real**, no solo contra el documento de relevamiento. Se relevó en vivo la pantalla
de SIAP (`Administración → Procedimientos y Productos → Protocolos`) antes de escribir la
historia, siguiendo el pedido explícito del usuario tras el caso de `FIN-16` (ver historia).

`catalog.package`/`catalog.package_item` existían desde `HU-106`, pero sin pantalla ni endpoint de
lectura — un paquete creado por API quedaba invisible. Se agregaron dos columnas
(`catalog.package.detail`, `catalog.package_item.unit_price_minor`) y se completó el CRUD que
faltaba: `listPackages`, `getPackage`, `updatePackage` (reemplaza nombre/vigencia/detalle/ítems
en una transacción, mismo criterio que `setPrice` usa para precios). El precio del paquete sigue
siendo independiente de la suma de sus ítems, tal cual SIAP (protocolo = presupuesto no editable).

Rutas nuevas: `GET /v1/catalog/packages`, `GET /v1/catalog/packages/:id` (sin permiso, mismo
criterio que servicios/categorías), `PUT /v1/catalog/packages/:id` (`catalog.package.write`,
reutilizado). Frontend: pantalla nueva `Paquetes.tsx` con listado, alta y edición (tabla de ítems
tipo servicio/producto, con totales de cantidad y valor calculados en pantalla).

Verificado: `packages/modules/catalog` (21 pruebas de dominio, 4 nuevas), `apps/api/src/catalog.test.ts`
(4 pruebas nuevas de CAT-03), `pnpm typecheck` (39/39), `pnpm test` (1227/1227 salvo el mismo rojo
preexistente de `boundaries.test.ts`, confirmado también en `main` sin este cambio), `check:rls`,
`check:authz`, `check:historias` y `check:boundaries` en verde (mismos 2 ciclos preexistentes de
`comms`). Frontend verificado en vivo con API real (no mockeada): tenant de prueba creado por API,
alta de paquete con dos ítems (servicio + producto) y vigencia, edición que quita un ítem y
confirma que el precio cerrado no cambia y el listado refleja la cantidad de ítems nueva.

Queda fuera (ver historia): enlazar un paquete a una venta (`sales.quote_line`), ocultar paquetes
vencidos de algún listado de venta (no existe ese listado todavía), `CAT-06`/`CAT-07`.

## HU-129 — actualización masiva de precios con vista previa obligatoria (CAT-06)

Segundo ítem del backlog `docs/backlog-siap/`. Se relevó en vivo la pantalla de SIAP
(`Administración → Procedimientos y Productos → Actualizar precios`) antes de escribir la
historia: filtros (tipo, especialidad/grupo, sucursal), ajuste fijo o porcentual, cinco modos de
redondeo y una vista previa obligatoria con totales antes de aplicar. Se verificó con los cuatro
ejemplos reales de la propia pantalla (`$1144.99` por modo) que el redondeo es **siempre hacia
arriba (techo)**, nunca al más cercano — un hallazgo no evidente a simple vista.

Dos modelos de persistencia distintos, mismo cálculo: el precio de un **servicio** se versiona
(`catalog.service_price`, mismo mecanismo que `setPrice`: cierra la versión vigente, abre una
nueva); el de un **producto** (`inventory.product.price_minor`) no tiene historial, es un
`UPDATE` directo. `applyAdjustment`/`assertAdjustmentInput`/`RoundingMode` quedaron en
`packages/kernel/src/price-adjustment.ts` (no en `catalog`) porque los necesitan dos módulos sin
relación entre sí; el redondeo usa `decimals(currency)` de `kernel/money.ts` en vez de asumir
centavos, para no romper con una moneda sin decimales como `CLP`.

**Hallazgo durante la implementación** (no visible en SIAP): un precio de servicio con vigencia
desde hoy no es elegible para un ajuste masivo hoy mismo — cerrarlo el mismo día violaría el
invariante `valid_to >= valid_from` que ya protege `setPrice`. En vez de fallar todo el lote, esos
precios simplemente no entran en el filtro (ver historia, sección "Supuestos").

Rutas nuevas: `POST /v1/catalog/price-updates/{preview,apply}` (`catalog.price.write`),
`POST /v1/inventory/price-updates/{preview,apply}` (`inventory.product.write`). Frontend: pantalla
nueva `ActualizarPrecios.tsx` con los mismos campos que SIAP, checkbox de confirmación obligatorio
antes de habilitar "Aplicar cambios".

Verificado: `packages/kernel/src/price-adjustment.test.ts` (7 pruebas de dominio, incluyendo los
ejemplos exactos de SIAP y el caso de moneda sin decimales), `apps/api/src/catalog.test.ts` y
`apps/api/src/inventory.test.ts` (6 pruebas nuevas de CAT-06), `pnpm typecheck` (39/39), `pnpm
test` (1239/1240 salvo el mismo rojo preexistente de `boundaries.test.ts`), `check:rls`,
`check:authz`, `check:historias` y `check:boundaries` en verde (mismos 2 ciclos preexistentes de
`comms`). Frontend verificado en vivo con API real: tenant de prueba por API, ajuste del 10% sobre
un servicio con precio de $1.000 → vista previa muestra $1.100 sin escribir nada, "Aplicar
cambios" versiona el precio (confirmado leyendo `GET /v1/catalog/services` después).

## HU-130 — costos y comisiones por procedimiento (CAT-07)

Relevamiento en vivo de SIAP confirmó que `CAT-07` no es una pantalla aparte: vive dentro del
formulario de edición de "Procedimientos" (`Administración → Procedimientos y Productos →
Procedimientos → Editar`), en una sección llamada "Costos y comisiones" con cuatro campos: costo
profesional fijo (`$`), costo profesional porcentual (`%`), comisión por importe (`$`) y comisión
porcentual (`%`). **El título del backlog ("costos y márgenes") no correspondía**: SIAP no calcula
ni guarda ningún margen en esta pantalla, así que no se construyó ese cálculo — hacerlo hubiera
sido inventar un requisito (regla 2 de `AGENTS.md`). Tampoco corresponde a "ventas sugeridas"
(sección separada de SIAP, en realidad upselling/cross-selling, no precio ni costo).

Los cuatro campos quedaron en `catalog.service` (migración `0012-costos-y-comisiones.sql`), sin
versión y sin variación por sucursal — a diferencia del precio, en SIAP son un valor único por
procedimiento. `createService` los acepta opcionalmente (default `0`, nunca `null`); nueva función
`updateServiceCosts` los actualiza y registra auditoría (`catalog.service.costs.changed`). Nueva
ruta `PATCH /v1/catalog/services/:id/costs` (`catalog.service.write`, el mismo permiso que crear).
`Tratamientos.tsx` ahora tiene los cuatro campos en "Nuevo tratamiento" y una fila de edición por
tratamiento existente, con los mismos textos de ayuda que SIAP.

**Hallazgo adicional**: AUREA no tenía (y sigue sin tener) una función `updateService` genérica —
solo `createService`, `setPrice` y habilitar/deshabilitar por sucursal. Esta historia no la agrega
(deuda aparte, ver `pendientes.md`); sumó `updateServiceCosts`, acotada a los cuatro campos de
costos/comisiones, con el mismo criterio que `setPrice` está acotada solo al precio.

Verificado: `packages/modules/catalog/src/domain/catalog.test.ts` (6 pruebas nuevas de
`assertServiceCostsInput`), `apps/api/src/catalog.test.ts` (5 pruebas nuevas de CAT-07, 28/28 en
el archivo), `pnpm typecheck` (39/39), `pnpm test` (1249/1250 salvo el mismo rojo preexistente de
`boundaries.test.ts`), `check:rls`, `check:authz`, `check:historias` y `check:boundaries` en verde
(mismos 2 ciclos preexistentes de `comms`), `pnpm --filter web build` sin errores.

## HU-131 — anular cobro (nota de crédito) y reapertura de caja en pantalla

El backlog agrupaba "notas de crédito, cierre de período, conciliación de medios de pago,
transferencias entre cajas" bajo un solo ítem `FIN`, sin relevar en vivo. El relevamiento confirmó
que **"notas de crédito" no es una pantalla**: es el reporte `Informes → Notas de Crédito`
(uno de los cuatro "Pilares" diarios de SIAP), que lista líneas de importe negativo contra una
venta — se genera como efecto de anular o reembolsar un cobro, no como una acción propia. "Cierre
de período" es literalmente "Cerrar caja" (`Balance actual → Cerrar caja`, con arqueo) más
"Reabrir periodo anterior". **No se encontró evidencia** de "conciliación de medios de pago" ni
"transferencias entre cajas" en ningún menú, pantalla ni reporte — quedan pendientes de confirmar,
sin construir nada (regla 2 de `AGENTS.md`).

El hallazgo central: el equivalente funcional de "notas de crédito" ya existía en el backend de
AUREA, sin ningún botón. `reversePayment` (`HU-107`) anula un cobro completo con asiento contrario
y ya tenía ruta (`POST /v1/collections/payments/:id/reverse`). `refundPayment` (`HU-060`) hace un
reembolso parcial o total, pero **nunca había tenido ruta HTTP** — la propia historia `HU-060` ya
decía que el botón "queda para cuando se construya". De la misma forma, `reopenCashSession` ya
existía y tenía ruta (`POST /v1/finance/cash/:id/reopen`), pero `Caja.tsx` nunca ofrecía reabrir.

Lo construido: nueva ruta `POST /v1/finance/payments/:id/refund` (permiso nuevo
`finance.payment.refund`, sensible, alcance sucursal) que cablea `refundPayment` por primera vez;
nueva ruta de solo lectura `GET /v1/finance/cash/branch/:branchId/last-closed` (misma lógica que
la de caja abierta) para que la pantalla sepa qué caja ofrecer reabrir; `accountStatement` ahora
expone `source_type`/`source_id`/`payment_status` por movimiento (ya estaban en
`finance.journal_entry`, no hizo falta migración). En `Cobros.tsx`, cada movimiento de cobro
vigente (`kind === "payment"`, `payment_status === "settled"`) muestra "Anular" y "Reembolsar" con
motivo obligatorio; al anular o reembolsar deja de ofrecer los botones sobre ese movimiento. En
`Caja.tsx`, si no hay caja abierta pero sí una cerrada reciente de la sucursal, aparece "Reabrir
caja" con motivo obligatorio antes de la opción de abrir una nueva.

Fuera de alcance, explícito: el reembolso online (`payments.refund.write`/`refundBalancePayment`,
sobre `payments.payment_intent`) no se tocó — vincularlo a una fila del estado de cuenta del
paciente requiere investigar la relación entre esa entidad y `finance.payment`, que no se hizo
esta vez (queda en `pendientes.md`). Reabrir caja solo ofrece la última cerrada de la sucursal, no
una lista — igual que el singular "periodo anterior" de SIAP.

Verificado: 5 pruebas nuevas en `apps/api/src/finance.test.ts` (refund con/sin permiso, sin
motivo/importe, reembolso parcial que corrige el saldo, última caja cerrada disponible para
reabrir), `pnpm typecheck` (39/39), `pnpm test` (1254/1255, el mismo rojo preexistente de
`boundaries.test.ts`), `check:rls`, `check:authz` (161/171 rutas mutantes con permiso, incluye la
nueva), `check:historias` y `check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`),
`pnpm --filter web build` sin errores.

## HU-132 — compras con proveedor y costo, y valorizado de stock por lote (INV-07/INV-08)

Relevamiento en vivo de SIAP (`Utilidades → Módulo de Insumos`) mostró que ambos títulos del
backlog estaban mal planteados, mismo patrón que `HU-130`: no existe "orden de compra" como
documento separado de la recepción (es un único paso: Insumo, Proveedor, Cantidad, Precio
Unitario, Nro de Factura, Vencimiento, Destino), y no existe "costo promedio ponderado" en ningún
lado — el reporte "Valorizado de Stock" valúa cada lote a su propio precio de compra y suma
(costeo por lote).

Lo construido: tabla nueva `inventory.supplier` (maestra mínima de proveedores) y tres columnas
nuevas en `inventory.lot` (`supplier_id`, `unit_cost_minor`, `invoice_number`, las tres
opcionales) en vez de una entidad "compra" paralela — la misma ruta `POST /v1/inventory/lots` ya
existente ahora acepta esos tres campos. Nueva función de solo lectura `stockValuation` (ruta `GET
/v1/inventory/stock/branch/:branchId/valuation`) que suma cada lote con saldo a su propio costo;
un lote sin costo cargado queda afuera. Rutas nuevas `POST`/`GET /v1/inventory/suppliers` (permiso
nuevo `inventory.supplier.write` para el alta). En `Inventario.tsx`: el formulario de "Nuevo lote"
suma proveedor/precio unitario/factura, una sección de alta rápida de proveedores y una tabla de
"Valorizado de stock" de la sucursal.

Fuera de alcance, explícito: orden de compra con aprobación (sin evidencia en SIAP), costo
promedio ponderado (sin evidencia en SIAP), migrar el campo de texto libre
`inventory.product.supplier` (`HU-109`) a la maestra nueva, pantalla de "Entrega" desde depósito
central (AUREA no modela depósito central separado de sucursal).

Verificado: pruebas nuevas en `packages/modules/inventory/src/domain/inventory.test.ts`
(`assertSupplier`) y `apps/api/src/inventory.test.ts` (alta de proveedor, compra con costo sube
stock y aparece en el valorizado, lote sin costo no entra), `pnpm typecheck` (39/39), `pnpm test`
(1259/1260, el mismo rojo preexistente de `boundaries.test.ts`), `check:rls` (135 tablas),
`check:authz` (162/172 rutas mutantes con permiso, incluye la nueva), `check:historias` y
`check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`), `pnpm --filter web build`
sin errores.

## HU-133 — reportes de inventario: consumo por período/sucursal y movimientos (REP-11)

Relevamiento en vivo de SIAP (`Informes → Insumos`) mostró que cuatro de sus cinco reportes de
insumos son la misma tabla por lote filtrada distinto (Comprados/Detallados/Entregados/Retirados);
"Entregado" (entrega desde depósito central) no aplica a AUREA. El quinto, "Valorizado de Stock",
ya estaba resuelto por `HU-132`.

Lo construido: `inventoryConsumption` (`GET /v1/reports/inventory-consumption`, permiso
`reports.read`) suma el consumo de insumos por período y sucursal, valuado al costo vigente del
producto — mismo criterio de costeo que ya usa `profitabilityByService`, no uno nuevo.
`inventoryMovements` (`GET /v1/reports/inventory-movements`) lista todos los movimientos (ingreso,
egreso, ajuste, transferencia) de un período, filtrable por sucursal e insumo. Ambos exportan a
CSV (`REP-03`) y quedan en `Reportes.tsx` como dos secciones nuevas del reporte mensual existente.

Fuera de alcance, explícito: entrega desde depósito central (AUREA no modela depósito central) y
costeo por lote del consumo (usar el costo vigente del producto, no el del lote específico, para
no introducir un tercer criterio de costeo en reportes).

Verificado: 4 pruebas nuevas en `apps/api/src/reports.test.ts` (consumo valuado, listado de
movimientos, exportación CSV de ambos, período sin datos devuelve lista vacía), `pnpm typecheck`
(39/39), `pnpm test` (1263/1264, el mismo rojo preexistente de `boundaries.test.ts`), `check:rls`
(135 tablas), `check:authz` (162/172 rutas mutantes, sin cambios porque son rutas de lectura),
`check:historias` y `check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`),
`pnpm --filter web build` sin errores.

## HU-134 — reportes de clientes: cohortes, riesgo y ranking por facturación (REP-10)

Relevamiento en vivo de SIAP (`Informes → Clientes`) mostró que "Ranking de Clientes" es el
ranking por facturación de `REP-10`, y "Cartera Pasiva" da la regla exacta de "clientes en
riesgo": 360 días sin presupuesto ni contacto, estado activo. "Clientes VIP" es una etiqueta
manual, no un ranking calculado, y no aplica. No hay pantalla de "cohortes" en SIAP, pero se
construye igual por pedido explícito del requisito funcional. Hallazgo importante: SIAP sí
calcula un "ranking por referidos" (visible en la ficha de cada cliente, "Referidor: N de
11522"), pero AUREA no tiene ningún campo que capture quién refirió a quién
(`crm.patient.origin` es texto libre de canal de adquisición, no una referencia a otro
paciente) — se deja fuera de alcance, no se inventa el dato.

Lo construido, los tres sub-requisitos restantes de `REP-10` ("altas" y "recurrencia" ya estaban
resueltos por `firstVisits`/`retention`): `signupCohorts` (`GET /v1/reports/client-cohorts`)
agrupa pacientes por mes de alta y calcula qué porcentaje tuvo al menos un turno atendido después
de su propio mes de alta ("retenido alguna vez", no una curva mes a mes); la cohorte de un
paciente es su mes de alta, fijo para siempre. `clientsAtRisk`
(`GET /v1/reports/clients-at-risk`) usa la misma regla relevada de "Cartera Pasiva": paciente
activo sin turnos ni presupuestos en los últimos 360 días. `revenueRanking`
(`GET /v1/reports/client-revenue-ranking`) suma ventas convertidas por paciente en el período y
ordena de mayor a menor — mismo dato que "Ranking de Clientes" de SIAP. Los tres reutilizan el
permiso `reports.read`, exportan a CSV y aparecen como tres secciones nuevas en `Reportes.tsx`.

Fuera de alcance, explícito: ranking por referidos (no existe el dato de quién refirió a quién;
requiere una historia de captura de datos antes de poder construir el reporte), curva de
retención mes a mes por cohorte (solo "retenido alguna vez" sí/no), umbral configurable de
"clientes en riesgo" (360 días fijo, igual que SIAP).

Verificado: 5 pruebas nuevas en `apps/api/src/reports.test.ts` (cohortes agrupan por mes, cliente
sin actividad aparece en riesgo, cliente con presupuesto convertido no aparece, ranking ordena
por facturación, exportación CSV de los tres reportes), `pnpm typecheck` (39/39), `pnpm test`
(1268/1269, el mismo rojo preexistente de `boundaries.test.ts`), `check:rls` (135 tablas),
`check:authz` (162/172 rutas mutantes, sin cambios porque son rutas de lectura), `check:historias`
y `check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`), `pnpm --filter web
build` sin errores.

## HU-135 — línea de tiempo unificada del cliente (CLI-09)

Relevamiento en vivo de SIAP (ficha de un cliente real) mostró 13 pestañas separadas (Turnos,
Presupuestos, Productos, Balance, Mensajes, Documentos, etc.) y ninguna que unifique todo en una
sola línea de tiempo cronológica. La pestaña más parecida, "Seguimiento", es un muro de notas
manuales escritas a mano por el personal (a veces con una transcripción de WhatsApp pegada a
mano), no un registro automático. El requisito funcional pide explícitamente algo que SIAP no
tiene, así que se construye a partir de datos que ya existen en AUREA, sin relevar nada de SIAP
para el diseño.

Lo construido: `patientTimeline` (`GET /v1/crm/patients/:id/timeline`, permiso
`crm.patient.read`) hace `UNION ALL` de las seis fuentes que pide el requisito —
`scheduling.appointment` (turnos), `sales.sale` (ventas), `finance.payment` (pagos),
`comms.message` (comunicaciones), `documents.document` con dueño directo el paciente
(documentos) y `portal.activity` con `action = 'login'` (accesos) — ordenadas por fecha
descendente y paginadas con `LIMIT`/`OFFSET` en la propia consulta SQL, no en memoria: así se
cumple literalmente el criterio de aceptación ("paginada en servidor; no se carga completa en el
navegador"). Se construyó en el módulo `crm` (no en `reports`): es parte de la ficha del
cliente, no un informe gerencial; la lectura cruzada de esquemas por SQL ya es un patrón
establecido (lo usa `reports.ts`) y no viola "una sola puerta por módulo", que es sobre código
TypeScript, no sobre consultas de solo lectura. Aparece como una nueva sección "Línea de tiempo"
en la ficha del cliente de `Pacientes.tsx`, con un botón "Ver más" que pide la siguiente página.

Fuera de alcance, explícito: filtrar por tipo de evento (mejora, no el requisito literal) y
documentos cuyo dueño no es directamente el paciente (ya están representados por el turno o la
venta de la que cuelgan).

Verificado: 2 pruebas nuevas en `apps/api/src/crm.test.ts` (mezcla los seis tipos de evento en
orden cronológico, la segunda página no repite la primera), `pnpm typecheck` (39/39), `pnpm
test` (1270/1271, el mismo rojo preexistente de `boundaries.test.ts`), `check:rls` (135 tablas),
`check:authz` (162/172 rutas mutantes, sin cambios porque es una ruta de lectura), `check:historias`
y `check:boundaries` en verde (mismos 2 ciclos preexistentes de `comms`), `pnpm --filter web
build` sin errores.

## HU-136 — estado "disconforme" del cliente (CLI-06)

Relevamiento en vivo de SIAP (formulario "Modificar Datos" de un cliente real) mostró que el
desplegable "Estado del Cliente" tiene cinco valores: "Baja comercial", "Disconforme",
"Falleció", "Legales", "Normal" — SIAP distingue "disconforme" de "baja comercial" como dos
estados separados, y AUREA usaba `inactive` para los dos, perdiendo esa distinción.

Lo construido: nuevo valor `dissatisfied` en `PATIENT_STATUSES`
(`packages/modules/crm/src/domain/patient.ts`), migración
`packages/modules/crm/migrations/0055-disconforme.sql` que agrega `'dissatisfied'` al `CHECK` de
`crm.patient.status` sin tocar la migración original (regla 11), y traducción en
`apps/web/src/api.ts` (`textoEstadoPaciente` → "Disconforme"). `canBook` y `canContact` quedan
sin cambios: el análisis funcional solo liga el bloqueo de contacto a "no contactar"
(`do_not_contact`), no a "disconforme" — un cliente disconforme no agenda turno nuevo (como
cualquier estado que no sea `active`/`inactive`) pero sí recibe comunicaciones transaccionales,
igual que hoy un cliente `legal` o `deceased`. De paso se encontró que
`packages/modules/engagement/src/domain/segment.ts` tenía su propia lista de estados válidos
para segmentos, duplicada de `PATIENT_STATUSES` y ya desincronizada una vez; se reemplazó por el
import real de `@aurea/module-crm`.

No se migran datos existentes: no hay forma de inferir, para los clientes ya `inactive`, cuáles
eran "baja comercial" y cuáles "disconforme" en SIAP.

Verificado: 2 pruebas nuevas (`patient.test.ts`, `segment.test.ts`), `pnpm typecheck` (39/39),
`pnpm test` (1272/1273, el mismo rojo preexistente de `boundaries.test.ts`), `check:rls` (135
tablas), `check:authz` (162/172 rutas mutantes, sin cambios porque no agrega rutas), `check:historias`
en verde, `pnpm --filter web build` sin errores. `pnpm lint` falla igual que antes de esta
historia (26 errores preexistentes en ~20 historias viejas, documentado en `pendientes.md` desde
2026-12-06) y `check:boundaries` falla igual que antes (2 ciclos preexistentes de `comms`) — ninguno de los dos lo causó este cambio.

## HU-137 — duplicar presupuesto y enviarlo por correo (VTA-12, VTA-13)

Relevamiento en vivo de SIAP (listado de presupuestos por cliente y detalle de un presupuesto ya
convertido) mostró que "Duplicar" y "E-Mail" están disponibles en los dos lugares, incluso para
un presupuesto ya convertido en venta — no se restringen a borradores.

Lo construido: `duplicateQuote` crea un presupuesto nuevo en `draft` con el mismo cliente,
sucursal, asesor, origen y líneas que el original, sin copiar `validUntil` ni ningún estado de
autorización pendiente — funciona sin importar el estado del original. `sendQuoteByEmail`
encola un mensaje transaccional (`enqueueMessage` de `comms`, reutilizado tal cual: resuelve
consentimiento, destino y supresión por sí solo) con el detalle de líneas y el total formateado
con la moneda del presupuesto. Ambas rutas nuevas (`POST .../duplicate`, `POST
.../send-email`) reutilizan el permiso `sales.quote.create`, ya usado para agregar una línea.

Verificado: 4 pruebas nuevas en `apps/api/src/sales.test.ts` (duplicar copia líneas y total,
enviar por correo encola el mensaje correcto, ambos 404 sobre un presupuesto inexistente),
`pnpm typecheck` (39/39), `pnpm test` (1275/1276, el mismo rojo preexistente de
`boundaries.test.ts`), `check:rls` (135 tablas), `check:authz` (164/174 rutas mutantes, +2 por
las rutas nuevas), `check:historias` en verde. `pnpm lint` y `check:boundaries` fallan igual que
antes de esta historia (deuda preexistente ya documentada, ninguna la causó este cambio).

## HU-138 — integridad encadenada de la bitácora (AUD-06)

Cada fila de `audit.log` ahora lleva su propia huella (`hash`) y la huella de la fila anterior
del mismo negocio (`prev_hash`, reutilizando `fingerprint`/`stableStringify` de `@aurea/kernel`,
ya probado para idempotencia). `record()` encadena cada fila nueva con un `SELECT ... FOR UPDATE`
sobre la última fila del negocio, que serializa deliberadamente las escrituras de bitácora de un
mismo negocio para que dos inserciones concurrentes no bifurquen la cadena. `id` y `created_at`
pasan a generarse en la aplicación (antes `gen_random_uuid()`/`now()` de la base) porque la
huella necesita conocerlos antes de insertar. Las filas de antes de esta migración quedan con
`hash`/`prev_hash` en `NULL`: no se les inventa una huella retroactiva.

El "comando" del criterio de aceptación se construyó en dos formas: `GET /v1/audit/integrity`
(un negocio verifica su propia bitácora) y `pnpm audit:verify-integrity` (recorre todos los
negocios desde una conexión directa, pensado para cron). El script de `tools/` repite el
algoritmo de huella en vez de importarlo — los scripts ahí no resuelven paquetes del workspace
que no declaran como dependencia (mismo motivo que `tools/db/cifrar-fichas-clinicas.mjs`).

Verificado con una prueba que demuestra la detección real: se registra un evento, se verifica que
no hay rupturas, y después se altera esa fila **saltando la aplicación por completo** (conexión
superusuario con `SET session_replication_role = replica`, apagando el disparador que normalmente
bloquea cualquier `UPDATE`) — la siguiente verificación la reporta como alterada.

Verificado: 7 pruebas nuevas en el dominio (`integrity.test.ts`), 1 prueba de integración nueva
en `apps/api/src/audit.test.ts` (9/9 en el archivo), `pnpm typecheck` (39/39), `check:rls` (135
tablas), `check:authz` (164/174 rutas mutantes, 72 lecturas sensibles con permiso, +1 por la
ruta nueva), `pnpm audit:verify-integrity` corrido contra la base real sin rupturas. `pnpm test`
completo: 1284/1286 — el rojo ya conocido de `boundaries.test.ts` más una falla intermitente
preexistente en `scheduling.test.ts` encontrada de paso (confirmada en `main`, sin relación con
este cambio; documentada en `pendientes.md`). `pnpm lint` y `check:boundaries` fallan igual que
antes (deuda preexistente ya documentada).

## HU-139 — retención y purga de la bitácora (AUD-07)

Se reutiliza el módulo `retention` (`HU-038`/`HU-047`): `retention.policy` ya admitía
`entity = 'audit'` desde su diseño original, pero quedaba explícitamente fuera de alcance. Esta
historia lo cierra sin tocar el endpoint de administración de políticas, que ya acepta `audit` tal
cual. No se integra a `sweepRetention`/`expiryReport` (esas recorren registro por registro, con
bloqueos legales y turnos futuros por ítem — no aplica a un corte masivo por fecha sobre toda la
bitácora): se agrega `sweepAuditRetention`, aparte, que lee la política de `audit` (si no hay
ninguna, no hace nada — no hay plazo de fábrica para la propia bitácora) y delega el borrado a
`purgeAuditLogBefore`, nuevo en `@aurea/module-audit`.

`audit.log` sigue siendo de solo inserción: el disparador ahora admite `DELETE` únicamente cuando
la sesión trae `app.audit_purge = 'on'`, marca que solo pone `purgeAuditLogBefore` dentro de su
propia transacción. Antes de borrar nada, esa función deja una fila nueva en la propia cadena
(`AUD-06`) con la constancia de qué se va a purgar — por eso el hueco que deja la purga no es
silencioso. La purga alcanza siempre un prefijo contiguo desde el principio de la cadena (lo más
viejo), así que `verifyChain` no necesita ningún cambio: la fila sobreviviente más vieja queda
como el nuevo comienzo de la cadena, igual que ya trataba a las filas anteriores a la migración de
`AUD-06`. Se agregó la tarea programada `audit.retention_sweep` en el worker, mismo patrón que
`retention.sweep`; no hay botón manual nuevo.

Verificado: 2 pruebas nuevas en el dominio de retención (`retentionCutoff`, `retention.test.ts`),
3 pruebas de integración nuevas en `apps/api/src/audit.test.ts` y 2 en
`apps/api/src/retention.test.ts` (26/26 entre ambos archivos), `pnpm typecheck` (39/39),
`check:rls` (135 tablas), `check:authz` sin cambios (no agrega rutas nuevas). `pnpm test`
completo: 1291/1293 — los mismos dos rojos ya conocidos y documentados (`boundaries.test.ts` y la
falla intermitente de `scheduling.test.ts`, confirmada otra vez sin relación con este cambio).
`pnpm lint` y `check:boundaries` fallan igual que antes (deuda preexistente ya documentada).

## HU-140 — exportación de auditoría (AUD-08)

El criterio de aceptación exige que exportar coincida con la consulta en pantalla para el mismo
filtro — así que ambas comparten código, no solo intención. No existía todavía una búsqueda
combinada de la bitácora (`AUD-02`: por entidad, actor, acción y fecha, con paginación), así que
se construyó como paso previo: `searchLog` (paginada, para pantalla) y `exportLog`/`exportLogCsv`
(completa, hasta 10.000 filas, para exportar) arman su `WHERE` con la misma función
(`buildLogWhere`) — coinciden por construcción. Nuevas rutas `GET /v1/audit/log` y
`GET /v1/audit/export` (CSV), ambas con permiso `audit.read`; la propia exportación queda
auditada. No incluye filtro por sucursal (`AUD-02` lo pide, pero `audit.log` no guarda esa
columna hoy — agregarla tocaría cada llamador de `record()` en todos los módulos, fuera de
alcance de esta historia, documentado en `pendientes.md`). Se repite `toCsv` del módulo
`reports` en vez de importarla: `reports` ya depende de `audit`, así que el sentido inverso
formaría un ciclo entre módulos.

Verificado: 4 pruebas nuevas en el dominio (`export.test.ts`), 3 pruebas de integración nuevas en
`apps/api/src/audit.test.ts` (15/15 en el archivo, incluida la que compara byte a byte la
consulta en pantalla contra la exportación para el mismo filtro), `pnpm typecheck` (39/39),
`check:rls` (135 tablas), `check:authz` (164/174 rutas mutantes, 74 lecturas sensibles con
permiso, +2 por las rutas nuevas). `pnpm test` completo: 1298/1300 — los mismos dos rojos ya
conocidos y documentados (`boundaries.test.ts` y la falla intermitente de `scheduling.test.ts`).
`pnpm lint` y `check:boundaries` fallan igual que antes (deuda preexistente ya documentada). Con
esta historia se cierra el módulo `AUD` completo (8/8).

## HU-141 — fusión de duplicados (CLI-04)

El requisito enumera cuatro categorías (historial, turnos, ventas y documentos): el alcance se
limita exactamente a eso, más `crm.patient_tag` y `crm.consent` por pertenecer al propio módulo
`crm`. Quedan fuera, documentado como supuesto: `finance`, `payments`, `plans`, `portal`, `comms`,
`engagement` y `retention`. Diseño: nunca se borra nada. El paciente secundario no se vacía, se
convierte en alias (`crm.patient.alias_of`); cada tabla movible se repunta con `UPDATE ... SET
patient_id = primario WHERE patient_id = secundario`. En las dos tablas con `UNIQUE` que podrían
chocar (`patient_tag`, `consent`) el `UPDATE` se protege con `NOT EXISTS` contra el equivalente ya
existente en el primario — si choca, la fila del secundario simplemente no se mueve, nunca se
borra. Cada fusión deja una foto exacta de qué se movió (`crm.patient_merge.moved`), lo que permite
deshacerla (`undoMergePatients`) devolviendo solo esas filas, nunca "todo lo que hoy apunta al
primario" (evita reclamar datos nuevos que el primario recibió después de la fusión). Ambas
operaciones quedan en la bitácora (`crm.patient.merged` / `crm.patient.merge_undone`). No se
bloquean turnos/ventas/fichas nuevas contra un alias (el requisito no lo pide y tocaría los
chequeos de `scheduling`/`sales`, que hoy hacen su propia verificación de estado del paciente
directo por SQL) — documentado como fuera de alcance.

Verificado: 4 pruebas nuevas de dominio (`assertMergeable`, `patient.test.ts`, 22/22 en el módulo
`crm`), 4 pruebas de integración nuevas en `apps/api/src/crm.test.ts` (25/25 en el archivo,
incluida la fusión real con ficha firmada, venta, turno y documento, la fusión contra un alias
rechazada con `409`, y la deshacer-fusión completa). `pnpm --filter @aurea/module-crm typecheck`
limpio, `pnpm typecheck` completo (39/39), `check:rls` (136 tablas, +1 por `crm.patient_merge`),
`check:authz` (166/176 rutas mutantes, +2 por las rutas de fusión/deshacer). `pnpm test` completo:
1306/1308 — los mismos dos rojos ya conocidos y documentados (`boundaries.test.ts` y la falla
intermitente de `scheduling.test.ts`). `pnpm lint` y `check:boundaries` fallan igual que antes
(deuda preexistente ya documentada).

## `ORG-08`, `ORG-10`, `REP-12` — diferidos por decisión (`ADR-025`)

Se revisó el SIAP real antes de escribir sus historias: ninguno de los tres existe en producción
(sin agrupación de sucursales, sin panel consolidado multi-sucursal, sin constructor de reportes
— solo un catálogo fijo). Construirlos violaría la regla de no agregar nada que SIAP no tenga.
Pasan de `🔴` a `⚪` en `cobertura-requisitos.md`. No implica código ni rama nueva.

## `CPL` (copiloto de IA) — fuera de la medición de paridad (`ADR-026`)

SIAP no tiene copiloto de IA en absoluto: `CPL-01/02/05/06` no son deuda de clonado, son roadmap
de producto nuevo. Pasan de `🔴` a `⚪` en `cobertura-requisitos.md`, pero a diferencia de los
otros `⚪` (`ADR-016/017/022/025`) siguen abiertos a construirse — solo que no cuentan contra el
objetivo de paridad 1:1. Lo ya construido (`CPL-03/04/07`) sigue como está.

## `COM-05` — diferido por decisión (`ADR-027`)

Se revisó el SIAP real: ningún canal (WhatsApp, email) tiene una ventana de envío configurable
por negocio, solo horarios fijos no configurables por evento. Pasa de `🔴` a `⚪`. El horario de
silencio de marketing que ya existe en el código (`inQuietHours`, 21-9 UTC) queda hardcodeado como
deuda técnica aparte, no resuelta por esta decisión.

## `CLI-14`, `PLN-08`, `PLN-10` — diferidos por decisión (`ADR-028`)

Verificado en el SIAP real: ningún vínculo familiar entre clientes, ninguna transferencia ni
congelamiento de unidades de un plan existe en ninguna pantalla. Pasan de `🔴` a `⚪`. `PLN-07`
(vencimiento) queda en `🟡`, no diferido: SIAP sí tiene los estados "Vencido"/"Suspendido por
vencimiento" como antecedente parcial, aunque manuales.

## `REG-04`, `REG-11`, `FIN-19`, `FIN-20`, `VTA-15` — diferidos por decisión (`ADR-029`)

Verificado en el SIAP real: el constructor de fichas médicas es un listado plano de campos
independientes (sin lógica condicional ni alertas por respuesta); la pantalla de Caja registra
movimientos por método de pago sin conciliación contra banco/proveedor ni transferencia entre
cajas con doble registro; y un presupuesto convertido en venta queda de solo lectura, sin forma de
agregar o quitar líneas. Ninguno tiene equivalente real en SIAP. Pasan de `🔴` a `⚪`. Con esto
queda cerrado el relevamiento completo de los gaps funcionales detectados tras `HU-141`: el único
`🔴` que quedaba era `COB-10`, técnico (no necesitaba relevamiento en SIAP) — resuelto con
`HU-142` el mismo día.

## HU-142 — cola de reintentos fiscales (COB-10)

`issueFiscalInvoice` (`COB-08/09`, `HU-120`) era una llamada sincrónica: si el proveedor fiscal
rechazaba, el error se perdía sin dejar rastro. Ahora un rechazo queda en
`finance.fiscal_invoice_attempt` (intentos, último error), visible por
`GET /v1/finance/sales/:id/fiscal-invoice/status` (`issued`/`rejected`/`none`, nunca 404).
Reintentar es volver a llamar la misma ruta de emisión: el número solo lo asigna el proveedor al
tener éxito, así que no hay forma de duplicarlo. Código nuevo `PROVIDER_REJECTED` (502) para
distinguir "el proveedor rechazó" de "falta certificado" (`PRECONDITION_FAILED`, ya existente).
Con esto se cierra el último `🔴` de la cobertura: ya no queda ninguno (`docs/cobertura-
requisitos.md`).

## HU-143 — paginación por cursor del listado de clientes (RT-10, parcial)

`GET /v1/crm/patients` paginaba con `LIMIT` pero sin forma de pedir una segunda página (ni
`offset` ni cursor). Ahora acepta `?cursor=` y devuelve `nextCursor`, con keyset sobre
`(full_name, id)` — inmune a inserciones entre páginas, a diferencia de un `offset` numérico.
Primitivas nuevas `encodeCursor`/`decodeCursor` en `@aurea/kernel`, reutilizables. Alcance
deliberadamente acotado al listado que el propio requisito usa como ejemplo ("con 50.000
clientes"): el resto de los listados `LIMIT`/`OFFSET` del sistema sigue así, documentado en
`pendientes.md` como continuación de `RT-10`.

## HU-144 — resolución del negocio por host en el pipeline de requests (PLT-02/PLT-03)

`resolveTenantByHost` existía (caché de 30s, invalidada por evento en `changeTenantStatus` y
`closure.ts`) pero solo estaba conectada a `GET /v1/tenant/resolve`, no al guardián de sesión real
que corre en cada request autenticado. Ahora, cuando el host de la petición tiene una ruta
registrada en `platform.tenant_route`, el guardián cruza esa ruta contra el `x-tenant-id`
declarado y rechaza con `403` si no coinciden — ya no alcanza con mandar el header de otro negocio
para operar bajo su identidad. Un host sin ruta registrada (tenants sintéticos de prueba, llamadas
directas por IP) sigue confiando en el header, igual que antes: no rompe nada existente. Con esto
se cierra el último gap técnico pendiente de la lista detectada tras `HU-141` — ya no queda ningún
`🔴` ni `🟡` por motivo técnico sin resolver (`RT-10` sigue `🟡`, pero deliberadamente acotado, no
pendiente de decisión).

## HU-145 — listado general de presupuestos y ventas con filtros (VTA-14)

`GET /v1/sales/quotes` y `GET /v1/sales/sales`: filtran por estado, fecha, sucursal, asesor y
cliente, y el total devuelto (`totalMinor`) es la suma de **todos** los documentos filtrados, no
solo los de la página. Con alcance de cartera, cada vendedor solo ve lo propio (cruce contra
`crm.patient.owner_user_id`, igual criterio que el resto del módulo). Era deuda ya documentada en
`docs/cobertura-requisitos.md` desde la auditoría del 2026-12-26, no un gap nuevo. Con esto quedan
4 requisitos `🟡` parciales en todo el relevamiento (`RT-10`, `PLN-07`, `VTA-11` y nada más).

## HU-146 — vencimiento automático de planes con aviso previo (PLN-07)

`plans.expire` (trabajo programado) pasa `status` a `'expired'` en los planes activos ya vencidos
por fecha, con evento `plans.plan.expired` y bitácora — el bloqueo de consumo por fecha ya
existía (`assertNotExpired`), lo que faltaba era el registro explícito. `plans.send_expiry_notices`
manda un aviso transaccional único por plan, solo si todavía tiene unidades sin consumir. Con esto
quedan 3 requisitos `🟡` parciales en todo el relevamiento (`RT-10` y `VTA-11`, nada más).

## HU-147 — devoluciones de venta (VTA-11)

`POST /v1/sales/sales/:id/returns` registra una devolución total o parcial de una venta ya
cerrada: motivo obligatorio, inserta en `sales.sale_return` (tabla nueva, la venta original no se
toca) y postea un asiento compensatorio en `finance` dentro de la misma transacción (acredita al
paciente, debita ingresos — el reverso exacto de `chargeForSale`). Las devoluciones parciales se
acumulan contra un tope (`total_minor` de la venta menos lo ya devuelto); superarlo o intentar
devolver una venta ya anulada se rechaza con `409`. Permiso nuevo `sales.sale.return` (alcance
`cartera`, catálogo únicamente, mismo criterio que `sales.sale.cancel`). Con esto queda un solo
requisito `🟡` parcial en todo el relevamiento: `RT-10` solamente.

## HU-148 — paginación por cursor en los listados de mayor crecimiento (RT-10, continuación)

Inventario de los listados restantes del sistema (fuera de `crm.patient`, resuelto por `HU-143`,
y de `sales`, resuelto por `HU-145`): cuatro crecen sin tope natural — una fila por acción
auditable (`audit.searchLog`), por sesión de login (`iam.listSessions`), por liquidación de
profesional (`staff.listSettlements`), por intento de entrega de webhook
(`integrations.listWebhookDeliveries`). Los cuatro pasan a cursor, reutilizando
`encodeCursor`/`decodeCursor` de `HU-143`. `audit.searchLog` pierde el `total` exacto que tenía:
calcularlo sobre una tabla sin tope es el mismo costo que `RT-10` pide evitar. Bug real encontrado
y corregido en el camino: construir el cursor con `new Date(...).toISOString()` trunca la
precisión de microsegundos de Postgres a milisegundos, lo que podía excluir filas con el mismo
`created_at` (p. ej. varias filas insertadas en la misma transacción) de la página siguiente — se
corrigió llevando el valor crudo como texto (`::text`) en vez de recodificarlo en JS. `RT-10`
sigue `🟡`: el resto de los listados con `LIMIT` fijo (seguimientos, facturas, listas de espera,
aprobaciones) tienen un techo natural por paciente/sucursal/período, documentados en
`pendientes.md` como la próxima continuación, no como huecos nuevos.

## HU-149 — moneda del negocio en la capa de aplicación, no un literal

Encontrado durante auditoría de calidad: `HU-127` había resuelto el hardcodeo de moneda solo en la
capa de interfaz (`monedaDelTenant(request.headers)`); la capa de aplicación, más abajo, seguía
cayendo en un literal `"ARS"` vía `?? "ARS"` (o, en `payments`, directamente sin mirar el
parámetro). El riesgo real: un cargo y un cobro del mismo cliente podían terminar en dos cuentas
corrientes distintas (`patient:<id>:USD` vs. `patient:<id>:ARS`) si el negocio no fuera ARS. Se
sacaron todos los valores por default de `finance` (`ensureAccount`, `postJournal`,
`chargeForSale`, `chargePenalty`, `registerPayment`, `patientAccountCode`, `branchCashCode`,
`collections.reversePayment`) — `currency` pasa a ser obligatoria y se traza desde cada llamador.
Dos llamadores no tienen `request.headers` (webhook de Mercado Pago, portal del paciente, y
también el trabajo de penalidad por cancelación del worker): se agregó
`resolveSettingsAnonimo` en `org` (misma lectura de `app.setting` que `resolveSettings`, sin exigir
usuario autenticado) para esos casos. `billing.subscribe` y `platform.crearPlan` también
perdieron su fallback a `"ARS"` — el primero ahora usa la moneda del plan, el segundo la exige
como campo obligatorio (el panel de super admin ya la pide). No es parte de los 257 requisitos de
paridad SIAP de `docs/cobertura-requisitos.md` — es una corrección de una regla ya vigente de
`AGENTS.md`, no un requisito nuevo.

## HU-150 — edición general y baja de un procedimiento del catálogo

Encontrado durante auditoría de calidad: el módulo de catálogo tenía alta de procedimiento, edición
de precio, de costos/comisiones y de disponibilidad por sucursal, pero ningún camino para corregir
el nombre o la duración de un procedimiento ya creado, ni para dejar de ofrecerlo sin borrarlo.
`PATCH /v1/catalog/services/:id` cierra el hueco con el mismo patrón que
`scheduling.professionals/:id` (RRH-01/RRH-08): si el body trae `active`, es alta/baja; si no, es
edición de `name`/`durationMinutes`/`categoryId` (los mismos campos editables de `createService`
menos los que ya tienen su propia pantalla: código, precio, costos y sucursales). La baja usa la
columna `catalog.service.active`, que ya existía desde `0008-catalog.sql` sin que ningún endpoint
de escritura la usara — no hizo falta migración nueva. A diferencia de dar de baja a un
profesional, dar de baja un servicio no desvincula turnos ya agendados: el turno ya tiene su precio
y duración resueltos. Mismo permiso que el resto de las mutaciones del servicio
(`catalog.service.write`), sin permiso nuevo. No es parte de los 257 requisitos de paridad SIAP de
`docs/cobertura-requisitos.md`. Detalle completo en
`docs/historias/HU-150-catalog-service-editar-baja.md`.

## HU-151 — edición general y baja de una plantilla de comunicación

Encontrado durante auditoría de calidad: el módulo de comunicación tenía alta y listado de
plantillas, pero ningún camino para corregir `subject`/`body`/`kind` de una plantilla ya creada, ni
para dejar de usarla sin borrarla. `PATCH /v1/comms/templates/:id` cierra el hueco con el mismo
patrón que `catalog.service/:id` (HU-150) y `scheduling.professionals/:id`: si el body trae
`active`, es alta/baja; si no, es edición de `kind`/`subject`/`body` — no `code` ni `channel`, que
identifican la plantilla (`enqueueMessage` la busca por esa clave, con `UNIQUE (tenant_id, code,
channel)` en la tabla). La baja usa la columna `comms.template.active`, que ya existía desde
`0015-comms.sql` sin que ningún endpoint de escritura la tocara — no hizo falta migración nueva;
`listTemplates` suma `includeInactive`, mismo criterio que `catalog.listServices`. A diferencia de
dar de baja un servicio del catálogo, acá sí hay efecto hacia adelante: una plantilla inactiva deja
de ser encontrada por `enqueueMessage`, que ya filtraba por `active`. Mismo permiso que el resto de
las mutaciones de la plantilla (`comms.template.write`), sin permiso nuevo. El módulo `comms` no
usaba `@aurea/module-audit` hasta ahora; se agrega la dependencia (sin ciclo nuevo) para auditar
`comms.template.updated` y `comms.template.status.changed`. No es parte de los 257 requisitos de
paridad SIAP de `docs/cobertura-requisitos.md`. Detalle completo en
`docs/historias/HU-151-comms-plantillas-editar-baja.md`.

## HU-152 — cabeceras HTTP de seguridad y detección de secretos en CI

Encontrado durante auditoría de seguridad: `docs/seguridad.md` §3 listaba `check-headers` y
`check-secrets` como verificaciones bloqueantes de CI, pero ninguna de las dos existía (ni el
script, ni nada en la API que mandara una sola cabecera de seguridad). Se agregó un hook `onSend`
en `apps/api/src/server.ts` que manda `X-Content-Type-Options`, `X-Frame-Options`,
`Content-Security-Policy: default-src 'none'` (es una API JSON pura, nunca sirve HTML) y
`Strict-Transport-Security` en toda respuesta — escrito a mano, no con `@fastify/helmet`, por
falta de acceso de red en este entorno para instalar el paquete (ver la historia, Supuestos).
`tools/check-headers.mjs` levanta el servidor real y lo verifica; `tools/check-secrets.mjs`
escanea `git ls-files` buscando claves de AWS, cabeceras de clave privada, archivos `.env*`
rastreados y credenciales "que parecen reales" asignadas a variables sospechosas, descartando los
valores de prueba del propio repo y las credenciales de demo ya documentadas en
`docs/runbook.md`/`docs/qa/protocolo.md`. De paso se encontró y corrigió un hallazgo real:
`scripts/forma-detalle.mjs` tenía un token de sesión hardcodeado, ahora recibido por argumento
como ya hacía `scripts/forma-centros.mjs`. Ambos chequeos quedan dentro de `pnpm verify`. No es
parte de los 257 requisitos de paridad SIAP de `docs/cobertura-requisitos.md`. Detalle completo en
`docs/historias/HU-152-seguridad-cabeceras-http-y-secretos-en-ci.md`.

## HU-153 — `pnpm audit` dentro de `pnpm verify`

Encontrado durante auditoría de seguridad: `docs/seguridad.md` daba por hecho que `pnpm audit`
era una verificación bloqueante de CI; no corría en ningún lado. Se agregó `check:audit`
(`pnpm audit --audit-level=high`) a `pnpm verify`. Al momento de esta historia no hay ninguna
vulnerabilidad conocida sobre el lockfile actual, en ningún nivel de severidad — no hizo falta
arreglar nada ni documentar una excepción. No es parte de los 257 requisitos de paridad SIAP.
Detalle completo en `docs/historias/HU-153-seguridad-pnpm-audit-en-verify.md`.

## HU-154 — límite de solicitudes en los endpoints de autenticación

Encontrado durante auditoría de seguridad: solo existía el bloqueo de _cuenta_ tras cinco intentos
fallidos (`iam.login`), nada que frenara a alguien probando contraseñas contra muchas cuentas
distintas, o golpeando por volumen `password-reset`/`invite`. Se agregó
`apps/api/src/rate-limit.ts`: 10 solicitudes por minuto, por IP y por ruta, sobre las seis rutas
de autenticación sin sesión. `login`/`passkey/verify` solo cuentan un `401` real (contraseña o
segundo factor equivocados), no cualquier respuesta que no sea éxito — contar también "requiere
segundo factor" (`412`) o "cuenta ya bloqueada" (`403`) rompía la batería de aceptación existente
sin ser, en rigor, la señal de fuerza bruta que este control tiene que frenar. Escrito a mano, no
con `@fastify/rate-limit`, mismo motivo que `HU-152` (sin acceso de red para instalarlo). No es
parte de los 257 requisitos de paridad SIAP. Detalle completo en
`docs/historias/HU-154-seguridad-rate-limit-endpoints-de-autenticacion.md`.

## HU-155 — pipeline de CI real (GitHub Actions)

Encontrado durante auditoría de seguridad: `docs/seguridad.md` hablaba de verificaciones que
"bloquean el merge" sin que existiera ningún `.github/workflows/` — todo corría manual. Se agregó
`.github/workflows/verify.yml`: un job con Postgres 17-alpine de servicio, que inicializa
extensiones/roles (`infra/postgres/init.sql`), migra el esquema y corre `pnpm verify` completo, en
cada push a `main` y cada pull request. Cada paso se probó por separado contra un Postgres real en
este entorno, pero **la corrida completa dentro de GitHub Actions todavía no se confirmó** —
revisar la primera corrida real antes de confiar en que este pipeline protege algo (detalle en la
historia, Supuestos). Hallazgo colateral importante: validando esto se encontró que `pnpm lint`
(`biome check .`) ya tenía **29 errores preexistentes**, ajenos a toda esta ronda de seguridad
(formato de tablas Markdown en historias viejas) — esto casi garantiza que la primera corrida del
pipeline nuevo salga roja por una razón que no tiene nada que ver con `HU-152`-`HU-155`. No se
corrigió acá (sería otra historia, con sus propios archivos). No es parte de los 257 requisitos de
paridad SIAP. Detalle completo en `docs/historias/HU-155-seguridad-pipeline-de-ci.md`.

## Lint en verde: los 29 errores preexistentes de `pnpm lint` (chore, sin historia)

Encontrado durante la auditoría de seguridad (`HU-155`, ver arriba): `pnpm lint` tenía 29 errores
preexistentes, ninguno nuevo de esta ronda — formato de tablas Markdown en historias viejas
(`HU-002`, `HU-026`, `HU-027`, `HU-029`, `HU-030`, entre otras) más un orden de imports distinto
al que pide `biome` en `patient.ts` y `finance/index.ts`. Se corrigieron con
`biome check --write .` (28 de 29, automático) más un ajuste manual en
`apps/web/src/paginas/Inventario.tsx`: un `useEffect` que depende de `refresco` solo como
disparador de recarga (no lo lee en el cuerpo) necesitaba el mismo guard `void refresco;` que ya
se usa en otros dos efectos de `apps/web/src/paginas/Ajustes.tsx` para la misma situación. Ningún
cambio altera comportamiento — son formato de Markdown, orden de imports y un comentario/guard
explicativo. No es una historia (no agrega ni cambia funcionalidad de negocio), por eso no tiene
entrada en `docs/historias/`; es la corrección que `HU-155`/`pendientes.md` ya habían marcado como
prioridad alta para que el pipeline de CI nuevo no salga rojo por un motivo ajeno a seguridad.
`pnpm verify` completo quedó en verde (solo persiste el fallo conocido y preexistente del ciclo
`comms` en `boundaries.test.ts`, y dos fallos intermitentes de tests ya presentes en `main` antes
de este cambio — confirmado corriendo la misma suite en `main` limpio).

## Próximos pasos

1. **Pruebas de extremo a extremo** — hoy las pantallas se verificaron a mano en el navegador.
2. **Enmienda de ficha firmada en pantalla** — la API lo permite (`/amend`), la interfaz no lo ofrece.
3. **Panel con datos reales** — hoy muestra la sucursal, no indicadores.
4. **Íconos y densidad** — el diseño es correcto pero todavía no tiene iconografía.
5. **Accesibilidad auditada** — falta revisar con lector de pantalla real.
6. **Multi-país real** — habilitar un segundo país/moneda implica definir con Pablo/el usuario las
   reglas impositivas y de facturación de ese país (fuera de alcance de `HU-127`).
7. **Vender un paquete** — `sales.quote_line` no enlaza paquetes todavía; es una historia aparte
   si se decide construir (ver `HU-128`).
8. **Edición genérica de servicio** — nombre, código, categoría y duración no tienen ruta de
   edición (solo creación). Deuda detectada durante `HU-130`.
9. **Siguiente ítem del backlog** — revisar `docs/backlog-siap/pendientes-priorizados.md` para el
   próximo módulo.

## HU-156 — activar/desactivar módulos de un negocio desde el panel (PLT-06)

Encontrado durante auditoría del panel de administración: `POST /v1/platform/tenants/:id/modules`
ya existía y estaba probado, pero la consola no tenía pantalla para llamarlo. Se agregó
`GET /v1/platform/modules` (exponía `MODULE_CATALOG`, que solo vivía en el dominio) y una sección
"Módulos" en `DetalleCentro.tsx` con un toggle por módulo del catálogo, mismo patrón de
carga/error/aviso que el resto de esa pantalla. No es parte de los 257 requisitos de paridad SIAP
de `docs/cobertura-requisitos.md`. Detalle completo en
`docs/historias/HU-156-panel-activar-desactivar-modulos.md`.

## HU-157 — feature flags desde el panel (PLT-07)

Encontrado durante auditoría del panel: la API de flags estaba menos terminada de lo que parecía.
No existía `GET /v1/platform/flags` (no había forma de listar lo cargado) y `setFlag` insertaba
sin `ON CONFLICT`, así que volver a setear el mismo flag violaba la unicidad de
`(key, tenant_id)` en vez de actualizarlo. Se corrigieron los dos huecos y se agregó la pantalla:
tabla de flags (alternar) + alta con alcance global o por negocio. No es parte de los 257
requisitos de paridad SIAP. Detalle completo en
`docs/historias/HU-157-panel-feature-flags.md`.

## HU-158 — cierre de cuenta y exportación desde el panel (PLT-11, Should)

Encontrado durante auditoría del panel: `request-closure`, `cancel-closure` y `export` (PLT-11,
`HU-037`) ya existían y estaban probados contra la API, sin pantalla. Se agregó una sección en el
detalle del negocio con confirmación escrita (escribir el nombre del centro) para pedir el
cierre, sin confirmación para cancelarlo (deshace, no destruye) y con checkbox de confirmación
para exportar (descarga un `.json`). Único cambio de backend: `GET /v1/platform/tenants/:id` ahora
también devuelve `closes_at`. No es parte de los 257 requisitos de paridad SIAP. Detalle completo
en `docs/historias/HU-158-panel-cierre-exportacion.md`.

## HU-159 — listar errores individuales por negocio desde el panel (PLT-09)

Encontrado durante auditoría del panel: `platform.error_log` solo tenía `recordError` (insertar) y
`countErrors` (agregado para el reporte de consumo) — no había forma de ver cuáles fueron los
errores, solo cuántos. Se agregó `listErrors` con paginación por cursor sobre
`(occurred_at, id)` DESC (mismo patrón que `audit.searchLog`, `HU-148`: timestamp también
`::text` en el cursor para no perder precisión), `GET /v1/platform/tenants/:id/errors`
(`requireOperator`) y una sección "Errores" en el detalle del negocio con "Ver más errores". No es
parte de los 257 requisitos de paridad SIAP. Detalle completo en
`docs/historias/HU-159-panel-errores-por-negocio.md`.
