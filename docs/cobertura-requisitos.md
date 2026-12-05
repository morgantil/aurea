# Cobertura de requisitos: qué está construido y qué no

**Actualizado**: 2026-12-05 (`HU-064`) · **Fuente**: `docs/source/AUREA-Analisis-Funcional-v1.0.md`

> **Corrección (2026-11-30)**: la fila `CMS` de esta tabla decía por error "CMS — contenido" y la
> marcaba como 🔴 no existe. En el análisis funcional real, `CMS` = **Comisiones y honorarios**, no
> un gestor de contenido — un gestor de contenido **no es parte del alcance de AUREA**. El módulo
> real ya estaba construido desde `HU-013` y se completó en `HU-026`. Queda corregido abajo.

## El número real

El documento tiene **257 requisitos** repartidos en **23 módulos**, no 185 como se venía repitiendo.
La diferencia es un dato viejo que se quedó en `docs/pendientes.md`.

Los identificadores se extraen así, para no depender de la memoria de nadie:

```bash
grep -oE '^\*\*[A-Z]{2,4}-[0-9]{2} · [^*]+' docs/source/AUREA-Analisis-Funcional-v1.0.md | wc -l
```

## Estado por módulo

Método: se toma el código del módulo, se busca su carpeta en `packages/modules/` y sus endpoints en
`src/interface/routes.ts`, y se coteja con `docs/historias/`.

| Módulo                     | Reqs | Estado | Evidencia                                                                                                                         |
| -------------------------- | ---- | ------ | --------------------------------------------------------------------------------------------------------------------------------- |
| RT — reglas transversales  | 14   | ✅     | RLS forzado, dinero en centavos, idempotencia, eventos, auditoría                                                                 |
| PLT — plataforma SaaS      | 12   | ✅     | alta, ruta, resolución por host, estados, límites, flags, consola, suspensión, cierre de cuenta con período de gracia y exportación completa (2026-12-02, `PLT-11`/`HU-037`) |
| IAM — identidad y permisos | 14   | ✅     | usuarios, contraseña, segundo factor (TOTP), permisos por acción, passkeys (2026-12-02, `IAM-04`/`HU-039`), sesiones por dispositivo con IP/último uso, revocación individual y masiva, cookie `Secure` en producción (2026-12-02, `IAM-05`/`HU-040`) |
| ORG — organización         | 10   | ✅     | entidades legales, sucursales, ajustes con origen, terminología                                                                   |
| AUD — auditoría            | 8    | ✅     | auditoría por entidad y usuario, sesiones de soporte                                                                              |
| CLI — clientes             | 17   | ✅     | alta, búsqueda, duplicados, consentimientos, etiquetas, estado                                                                    |
| CAT — catálogo y precios   | 10   | ✅     | servicios, duración, precios con vigencia                                                                                         |
| AGE — agenda               | 20   | ✅     | agenda, alta, solapamiento, profesionales, estados, horario/bloqueos/feriados/sobrecupo (`HU-027`), reserva online que respeta esas mismas reglas (`AGE-17`), reporte de inasistencias filtrable (`AGE-16`), reserva atómica de varios recursos con pantalla propia (`AGE-04`/`HU-002`+`HU-049`, 2026-12-03 — incluye alta de recursos, que no existía), series y recurrencias con pantalla propia (`AGE-12`/`HU-041`+`HU-049`, 2026-12-03), lista de espera con consulta de coincidencias, también con pantalla (`AGE-13`/`HU-042`+`HU-049`, 2026-12-03), check-in con o sin turno y pantalla pública de llamado que se actualiza sola por polling (`AGE-10`/`AGE-11`/`HU-051`, 2026-12-03 — no necesitaban tiempo real, una lectura anterior lo había descartado sin motivo), y ahora `AGE-14`: al liberarse un turno, se ofrece solo por WhatsApp al primero de la lista de espera que coincide en día, franja, profesional (si lo pidió puntual) y servicio (`HU-057`, 2026-12-04 — el bloqueo "mensajería sin definir" ya no aplica desde `HU-054`/`HU-055`/`HU-056`). Las 20 requisitos completos |
| VTA — ventas               | 15   | ✅     | presupuesto, líneas, descuento, conversión, recibo                                                                                |
| PLN — planes y consumo     | 10   | ✅     | plan, topes, consumo, y el cupo bloquea el alta al excederse (corregido, ya no solo avisa)        |
| FIN — finanzas y caja      | 20   | ✅     | cuenta corriente, cobros, antigüedad, caja con arqueo                                                                             |
| COB — cobros y fiscal      | 10   | 🟡     | checkout online con Mercado Pago, estados del pago y webhook idempotente (`COB-02`/`COB-04`/`COB-05`, `HU-053`), conciliación contra lo que informa Mercado Pago, operación de operador de plataforma (`COB-07`/`HU-059`, 2026-12-04), `COB-06`: reembolso total o parcial de un pago online, con el asiento compensatorio y la cuota disponible controlada (`HU-060`, 2026-12-04), `COB-01`: cada negocio puede guardar su propia credencial (por sucursal si quiere, cifrada en reposo), con el token global como respaldo solo si nunca configuró nada (`HU-062`, 2026-12-05), y ahora `COB-03`: reservar un servicio con política de seña configurada (por negocio o por servicio puntual) devuelve el link de pago, y si no se paga en 30 minutos el turno se libera solo (`HU-063`, 2026-12-05). **Falta**: toda la factura fiscal (`COB-08`/`09`/`10`, adaptador simulado, bloqueada por AFIP); la conciliación (`COB-07`) todavía solo cubre la cuenta compartida, no la credencial propia de un negocio |
| REG — registros clínicos   | 12   | ✅     | plantillas, borrador, firma, enmienda con versión                                                                                 |
| DOC — documentos           | 8    | ✅     | alta, listado, descarga por **enlace firmado real** (2026-11-30, `HU-034`), borrado con motivo, registro de acceso (2026-11-30, `HU-029`), organización por tipo y galería de fotos con profesional/tratamiento (2026-12-02, `HU-035`), versionado (2026-12-02, `HU-036`), retención programada (2026-12-03, `HU-047`), y ahora con pantalla: comparación antes/después (`DOC-04`) y anotaciones sobre una foto que versionan sin tocar la original (`DOC-05`), las dos en `HU-048` (2026-12-03). Los ocho requisitos completos |
| COM — comunicación         | 10   | 🟡     | plantillas, envío, supresiones, adaptador real de Twilio para WhatsApp (sandbox) y SMS (`HU-054`, 2026-12-04), despacho que corre solo sin llamar la ruta manual, recordatorios que se cancelan junto con su turno sin importar quién lo cancele (`HU-055`, 2026-12-04), `COM-07` completo: un envío llega de verdad a "entregado" o "rebotado" vía el webhook de estado de Twilio, con supresión permanente de la dirección en un rebote duro (`HU-056`, 2026-12-04), `COM-09` completo: el cupo de mensajes del plan ya bloqueaba el envío al llegar al tope (desde antes de esta sesión, `billing.assertCanAdd`) y ahora también avisa al llegar al 80 % (`HU-058`, 2026-12-04), `COM-08` por API: mensaje entrante de WhatsApp/SMS resuelto por teléfono entre todos los negocios (misma causa que `COB-07`: una sola cuenta de Twilio), hilo por paciente/canal y respuesta desde el sistema con el mismo consentimiento/cupo de siempre (`HU-061`, 2026-12-05 — sin pantalla propia todavía), y ahora adaptador real de correo (SendGrid): `email` ya no falla cuando Twilio está configurado para WhatsApp/SMS — cada canal elige su propio proveedor de forma independiente (`HU-064`, 2026-12-05). **Falta**: número de SMS propio (bloqueado por verificación de teléfono del usuario en Twilio) y la pantalla de la bandeja, ver `pendientes.md`                                                      |
| RET — retención            | 9    | 🟡     | plazos, vencimientos, bitácora, ejecución programada (2026-12-02, `HU-038`) para pacientes, documentos y mensajes cargados/enviados directo a un paciente (2026-12-03, `HU-047`: documentos se purgan con el mismo borrado lógico de siempre, mensajes se eliminan de verdad). **Falta** (deuda técnica propia del módulo, no un requisito del documento fuente): `sales` (archivar sin una decisión de negocio sobre qué reportes deben seguir contándolas), `records` (anonimizar texto libre clínico no es seguro de automatizar) y `audit` (su modelo no es por paciente, necesita un mecanismo distinto) — ver supuestos de `HU-047`. **Nota de nombres**: esta sigla del análisis funcional real es "Retención y CRM" (segmentos, campañas, fidelización) — un backlog grande y distinto que el código de este módulo no toca; ver `HU-038` |
| CMS — comisiones/honorarios | 7    | ✅     | reglas, derivador, cálculo por sesión, reversa, liquidación, honorario por categoría, reporte (`HU-013`, `HU-026`)                |
| INV — inventario           | 8    | ✅     | stock, movimientos, ajuste, receta por tratamiento — el consumo ya se dispara solo al marcar un turno "attended", no solo por la ruta manual (`HU-055`, 2026-12-04) |
| RRH — personal             | 8    | ✅     | legajo (`RRH-01`/`HU-025`), servicios habilitados (`RRH-02`/`HU-030`), horario propio con excepciones (`RRH-03`/`HU-032`), bloqueos y ausencias que identifican turnos en conflicto (`RRH-04`/`HU-043`), baja y desvinculación (`RRH-08`/`HU-031`), fichaje con corrección autorizada (`RRH-05`/`HU-044`, 2026-12-02 — primera historia real del módulo `hr`, antes un scaffold vacío), objetivo comercial por período con avance calculado desde las comisiones devengadas, nunca cargado a mano (`RRH-06`/`HU-045`, 2026-12-02), y evaluación de desempeño por período con criterios libres y evaluador siempre el usuario autenticado (`RRH-07`/`HU-046`, 2026-12-02). Los ocho requisitos completos |
| REP — reportes             | 12   | ✅     | tablero, serie, medios de pago, control de caja, primeras consultas, rentabilidad por sesión, permiso (`reports.read`), exportación a CSV (`REP-03`)             |
| CPL — copiloto             | 8    | 🟡     | diez consultas determinísticas (2026-12-03, `HU-050`: agenda de mañana, inasistencias del mes, stock bajo y comisiones pendientes, sumadas a las seis de origen). **Falta**: catálogo de métricas administrable, herramientas elegidas por el modelo, trazabilidad formal, permisos por alcance, alertas proactivas, dictado a ficha, cuotas por plan (`CPL-01`, `CPL-02`, `CPL-03`, `CPL-04`, `CPL-05`, `CPL-06`, `CPL-07` del análisis funcional) — lo construido es un MVP de palabras clave, no la arquitectura que describe el documento fuente |
| POR — portal del paciente  | 8    | ✅     | reserva, cancelación, reprogramación, saldo, acceso del cliente, consentimientos con firma versionada (`POR-05`), documentos y recetas propios (`POR-06`), historial de fotos que el negocio decide compartir (`POR-07`), preferencias de contacto con baja efectiva (`POR-08`) — las cuatro de 2026-12-03, `HU-052` — y pago del saldo con Mercado Pago, acreditado solo al confirmar el webhook con el proveedor (`POR-04`/`HU-053`, 2026-12-04 — primera historia real del módulo `payments`, antes un scaffold vacío). Los ocho requisitos completos (seña por turno queda fuera de alcance, ver `HU-053`) |
| INT — integraciones        | 7    | 🔴     | puertos definidos, **adaptadores simulados**; webhooks sin consumidores                                                           |

## Resumen

| Estado         | Módulos | Reqs |
| -------------- | ------- | ---- |
| ✅ Cumplido    | 14      | 155  |
| 🟡 Parcial     | 7       | 74   |
| 🔴 No iniciado | 2       | 28   |

**139 de 257 completos (54 %). 229 tienen algo construido (89 %).**

> Nota (2026-11-29): se corrigió el texto de las filas POR y REP contra el código real (ver
> `docs/pendientes.md`), pero esta tabla cuenta por **módulo**, no por requisito individual, así
> que estos dos totales (96/222) no se recalcularon fila por fila. Tratarlos como "al menos esto",
> no como el número exacto del día.
>
> Nota (2026-12-04): `POR` pasó a ✅ (`POR-04`/`HU-053`, pago de saldo con Mercado Pago). El
> resumen de abajo ya venía desactualizado desde antes de este cambio (compará contra las filas de
> arriba) — no se recalculó entero acá, mismo criterio que la nota anterior.
>
> Nota (2026-12-04): `AGE` pasó a ✅ (`AGE-14`/`HU-057`, oferta automática a la lista de espera).
> Mismo criterio: el resumen de abajo no se recalculó entero, compará contra las filas de arriba.
>
> Nota (2026-12-04): `COB` pasó de 🔴 a 🟡 (`COB-07`/`HU-059`, conciliación con Mercado Pago, y la
> fila se corrigió para reflejar que `COB-02`/`04`/`05` ya estaban hechos desde `HU-053` sin que
> esta tabla lo dijera). Mismo criterio: el resumen de abajo no se recalculó entero.

## Cómo completarlo requisito por requisito

Lo que falta es el detalle fino: por cada uno de los 257, decir «cumplido / parcial / falta» y citar
la prueba o el endpoint. Es trabajo de una sesión con el documento abierto al lado, no de memoria.

Procedimiento sugerido para quien lo haga:

1. Extraer los identificadores con el comando de arriba.
2. Para cada uno, buscar su `HU-###` en `docs/historias/`.
3. Si no hay historia, marcar **falta** (regla 12 de `AGENTS.md`).
4. Si hay historia pero el endpoint no existe, marcar **parcial** y anotarlo en `pendientes.md`.

## Lo que este documento no afirma

No dice qué hace SIAP el día de hoy: eso está en `docs/source/01..09`, que es el relevamiento del
original. Acá se mide **AUREA contra sus propios requisitos**, que es una pregunta distinta.
