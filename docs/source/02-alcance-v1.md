# Fase 8 — Alcance de la versión 1

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Objetivo | Cerrar qué se construye, qué espera y con qué criterio se considera vendible |
| Base | Evidencia de fases 1 a 7. Sin supuestos sobre funcionalidad |

---

## Decisiones tomadas

| # | Decisión | Estado |
|---|---|---|
| E1 | **Vertical**: clínica de estética medicalizada con 2 a 6 sucursales | Tomada (default declarado) |
| E2 | **WhatsApp oficial** (Business API), no la API no oficial de SIAP | Tomada (default declarado) |
| E3 | **ARCA en fase 2**, no en la v1 | Tomada (default declarado) |
| E4 | **Autogestión del paciente incluida** en la v1 | Tomada (default declarado) |
| E5 | **Auditoría desde el día 1** — es nuestro diferencial | Tomada |
| E6 | **Roles separados de usuarios** (no perfiles con nombre de persona) | Tomada |
| E7 | **Precio**: supuesto de USD 300–1.000/mes de referencia | ⚠️ **No verificado** — falta la factura real |

Estas decisiones se pueden revertir, pero cada una cambia el alcance. E1 y E2 son las caras.

---

## El criterio para llamarlo "vendible"

No es "que tenga las pantallas". Es esta prueba:

> **Una clínica puede operar un día completo sin tocar planillas paralelas.**
>
> Un paciente llega → se le asigna turno → se le atiende → se registra la sesión → paga →
> el movimiento entra en la cuenta corriente → se cierra la caja → al final del día el dueño ve
> cuánto se facturó y cuánto queda por cobrar.

Si ese circuito no cierra de punta a punta, no se vende, por más módulos que tenga.

## Anillo 1 — v1.0 (lo que se vende primero)

| # | Módulo | Qué incluye | Por qué entra |
|---|---|---|---|
| 1 | **Tenancy y licencias** | Alta de clínica, módulos activables, cuota de email, subdominio | Sin esto no hay SaaS, hay una app |
| 2 | **Usuarios, perfiles, permisos** | RBAC con permisos atómicos, **roles sin nombre de persona**, scoping por sucursal y cartera | Reemplaza el modelo con deuda del original |
| 3 | **Auditoría** | Quién hizo qué, cuándo, sobre qué entidad; visible para el dueño | **Diferencial**: el original no la tiene |
| 4 | **Sucursales y consultorios** | Sedes, consultorios, equipos con horario propio | La agenda depende de esto |
| 5 | **Pacientes** | Datos, tipos con reglas (falleció/legales/no contactar), tags, origen, ficha médica dinámica, documentos | Corazón operativo |
| 6 | **Agenda y turnos** | Turno por equipo/profesional/consultorio, estados (confirmado/asistido/inasistido/cancelado), sala de espera y pantalla de llamado | Donde transcurre el día |
| 7 | **Presupuesto** | Ítems con cantidad y valor, **descuento como línea negativa**, modificadores, asesor y derivador, estados | La venta |
| 8 | **Conversión con prorrateo** | Presupuesto → tratamientos, repartiendo el total proporcionalmente | Sin esto la caja no cierra |
| 9 | **Tratamientos y sesiones** | Tratamiento comprado, sesiones con profesional, consumo de sesiones | La prestación |
| 10 | **Cuenta corriente y caja** | Partida doble (débito/crédito), saldo por paciente, medios de pago, cierre de caja | El dinero |
| 11 | **Consentimientos** | Plantillas versionadas, firma, asociación al paciente | Requisito legal en estética |
| 12 | **Segmentos y seguimiento** | Segmentos persistidos, seguimientos por tipo, alertas | Retención mínima |
| 13 | **Autogestión** | Reserva online del paciente sobre la disponibilidad real | Diferenciador frente a SIAP |
| 14 | **Reportes esenciales (6)** | Control de caja · Saldos · Agenda detallada · Primeras consultas · Ventas por procedimiento · **Rentabilidad por sesión y por forma de pago** | Lo que el dueño mira |

## Anillo 2 — v1.5 (primeros tres meses post-lanzamiento)

Protocolos como paquete cerrado · Puntos de fidelización · Eventos automáticos (los 24, con
editor de plantillas) · Newsletter y segmentación avanzada · Landing pages y formularios de
contacto · WhatsApp oficial con colas · Insumos con vencimientos · Boxes · Drive y buscador de
fotos con comparador · Fichaje de personal · Comisiones y liquidación por derivador · Los ~100
reportes.

## Anillo 3 — después

Facturación ARCA · Importación masiva de datos · Tienda de servicios · App móvil nativa ·
Integración con marketplaces (Booksy/Fresha) · API pública para terceros.

## Fuera de alcance (y por qué)

| No se hace | Motivo |
|---|---|
| API no oficial de WhatsApp | Riesgo de baneo; heredamos un pasivo, no una función |
| Copiar el stack PHP con dos routers | Heredar deuda técnica sin beneficio |
| `Pagar (legacy)` conviviendo con `Pagar` | Deuda del original; una sola vía de cobro |
| Fechas `31/12/1969` para sesiones sin fecha | Defecto; se muestra vacío o "pendiente" |
| Perfiles con nombre de persona | D7 de producto: rol ≠ persona |
| Copiar marca, textos, logo o assets | Clean-room obligatorio |

## Los cinco defectos que no se replican

| Defecto del original | Nuestra versión |
|---|---|
| Sin auditoría de cambios | Log inmutable, consultable por el dueño |
| Cookie de sesión sin `HttpOnly`/`SameSite` | Sesión endurecida |
| Login sin token CSRF | CSRF por formulario |
| `x-powered-by` con la versión de PHP | Headers saneados |
| Librerías de 2019 (jQuery, Bootstrap 4) | Stack actual |

## Estimación honesta de esfuerzo

Para v1.0 con un equipo chico (2–3 personas) y asistencia de IA:

| Bloque | Estimación |
|---|---|
| Tenancy, licencias, RBAC, auditoría | 3–4 semanas |
| Pacientes + ficha médica dinámica | 3–4 semanas |
| Agenda + turnos + sala de espera | 4–5 semanas |
| Presupuesto + conversión + prorrateo | 3–4 semanas |
| Cuenta corriente + caja | 4–5 semanas |
| Sesiones, tratamientos, consentimientos | 2–3 semanas |
| Autogestión (reserva online) | 2–3 semanas |
| Reportes esenciales | 2–3 semanas |
| **Total v1.0** | **≈ 5–7 meses** |

No es un fin de semana. Decirlo ahora es más barato que descubrirlo en el mes cuatro.

## Riesgos del alcance

| Riesgo | Mitigación |
|---|---|
| Intentar paridad total en v1 | Anillos: v1.0 vende, v1.5 completa |
| Subestimar la migración de datos | El cliente tiene 24.000 pacientes; importar es un proyecto en sí (anillo 3) |
| ARCA aparece como requisito temprano | Confirmar con 3 clínicas antes de fijar la fecha |
| WhatsApp oficial es caro y burocrático | Calcular costo por mensaje antes de prometerlo |
| Datos de salud | Política de privacidad, cifrado, backups, y Ley 25.326 desde el diseño |

## Lo que falta decidir

1. **El precio real de SIAP** (factura de Arbet) — define el techo.
2. ¿Arca entra en el lanzamiento si el primer cliente lo exige? (podría adelantarse a v1.5)
3. ¿La autogestión se vende como módulo aparte o viene incluida? (SIAP la vende como módulo)
4. ¿Quién es el primer cliente de prueba? ¿La propia clínica de Arbet, en paralelo?
