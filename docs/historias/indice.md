# Historias de usuario — índice

Una historia por archivo. El estado se actualiza al abrir y cerrar la rama.

## Estado

| ID     | Título                                                                                                | Módulo             | Prioridad     | Estado   |
| ------ | ----------------------------------------------------------------------------------------------------- | ------------------ | ------------- | -------- |
| HU-001 | Alta rápida de paciente                                                                               | CLI                | Must          | lista    |
| HU-002 | Turno con varios recursos                                                                             | AGE                | Must          | lista    |
| HU-003 | Presupuesto con descuento y conversión                                                                | VTA                | Must          | lista    |
| HU-004 | Cierre de caja con arqueo                                                                             | FIN                | Must          | lista    |
| HU-005 | Consola de AUREA (superadmin), 6 partes                                                               | PLT                | Must          | borrador |
| HU-006 | Agenda del día y alta de turno                                                                        | AGE                | Must          | lista    |
| HU-007 | Pacientes: búsqueda, alta, edición                                                                    | CLI                | Must          | lista    |
| HU-008 | Fichas: borrador, firma, enmienda                                                                     | HC                 | Must          | lista    |
| HU-009 | Venta de mostrador y cobro                                                                            | VTA                | Must          | lista    |
| HU-010 | Cobros y cuenta corriente                                                                             | FIN                | Must          | lista    |
| HU-011 | Caja: turno, arqueo y cierre                                                                          | FIN                | Must          | lista    |
| HU-012 | Inventario: stock y consumo                                                                           | INV                | Must          | lista    |
| HU-013 | Comisiones y liquidación                                                                              | STAFF              | Must          | lista    |
| HU-014 | Mensajes: plantillas y supresiones                                                                    | COM                | Must          | lista    |
| HU-015 | Reportes del mes                                                                                      | RPT                | Must          | lista    |
| HU-016 | Plan y consumo del negocio                                                                            | BILL               | Must          | lista    |
| HU-017 | Auditoría y retención                                                                                 | AUD                | Must          | lista    |
| HU-018 | Copiloto                                                                                              | COP                | Should        | lista    |
| HU-019 | Ajustes de sucursal                                                                                   | ORG                | Must          | lista    |
| HU-020 | Ingreso y panel                                                                                       | IAM                | Must          | lista    |
| HU-021 | Portal del paciente                                                                                   | PRT                | Must          | lista    |
| HU-026 | Derivador, honorarios y reversa                                                                       | STAFF              | Must/Should   | lista    |
| HU-027 | Horarios, bloqueos y sobrecupo                                                                        | AGE                | Must          | lista    |
| HU-030 | Servicios habilitados por profesional                                                                 | RRH                | Must          | lista    |
| HU-031 | Baja y desvinculación                                                                                 | RRH                | Must          | lista    |
| HU-025 | Legajo del profesional (documento, matrícula, alta)                                                   | RRH                | Must          | lista    |
| HU-032 | Horario propio del profesional                                                                        | RRH                | Must          | lista    |
| HU-035 | Galería de fotos y organización por tipo                                                              | DOC                | Must          | lista    |
| HU-036 | Versionado de archivos                                                                                | DOC                | Could         | lista    |
| HU-037 | Cierre de cuenta con período de gracia y exportación                                                  | PLT                | Should        | lista    |
| HU-038 | Ejecución programada de retención                                                                     | RET                | Should        | lista    |
| HU-039 | Passkeys: login sin contraseña                                                                        | IAM                | Could         | lista    |
| HU-040 | Sesiones y dispositivos                                                                               | IAM                | Must          | lista    |
| HU-041 | Series y recurrencias de turnos                                                                       | AGE                | Should        | lista    |
| HU-042 | Lista de espera                                                                                       | AGE                | Should        | lista    |
| HU-043 | Bloqueos y ausencias del personal                                                                     | RRH                | Must          | lista    |
| HU-044 | Fichaje del personal                                                                                  | HR                 | Should        | lista    |
| HU-045 | Objetivos comerciales                                                                                 | STAFF              | Should        | lista    |
| HU-046 | Evaluación de desempeño                                                                               | HR                 | Could         | lista    |
| HU-047 | Retención: documentos y mensajes vencen                                                               | RETENTION          | Deuda técnica | lista    |
| HU-048 | Comparación antes/después y anotaciones                                                               | DOC                | Should/Could  | lista    |
| HU-049 | Interfaz de agenda avanzada (recursos, series, espera)                                                | AGE                | Must/Should   | lista    |
| HU-050 | Copiloto: cuatro intenciones más                                                                      | CPL                | Should        | lista    |
| HU-051 | Check-in y pantalla de llamado                                                                        | AGE                | Must          | lista    |
| HU-052 | Portal: consentimientos, documentos, fotos, preferencias                                              | POR                | Must/Should   | lista    |
| HU-053 | Pago de saldo con Mercado Pago                                                                        | PAY                | Should        | lista    |
| HU-054 | Adaptador real de Twilio (WhatsApp y SMS)                                                             | COM                | Should        | lista    |
| HU-055 | Enganches automáticos del trabajador (inventario, despacho, recordatorios)                            | COM/INV            | Should        | lista    |
| HU-056 | Webhook de entrega de Twilio (delivered/bounced, supresión)                                           | COM                | Should        | lista    |
| HU-057 | Oferta automática de hueco liberado a la lista de espera (AGE-14)                                     | AGE                | Could         | lista    |
| HU-058 | Alerta al acercarse al cupo de mensajes (COM-09)                                                      | BILL               | Must          | lista    |
| HU-059 | Conciliación con Mercado Pago (COB-07)                                                                | PAY                | Must          | lista    |
| HU-060 | Reembolsos online (COB-06)                                                                            | PAY                | Should        | lista    |
| HU-061 | Bandeja de conversaciones, API (COM-08)                                                               | COM                | Should        | lista    |
| HU-062 | Credenciales de pasarela por negocio y sucursal (COB-01)                                              | PAY                | Must          | lista    |
| HU-063 | Seña al reservar un turno (COB-03)                                                                    | PAY                | Should        | lista    |
| HU-064 | Adaptador real de correo (SendGrid)                                                                   | COM                | Should        | lista    |
| HU-065 | Pantalla de la bandeja de conversaciones (COM-08)                                                     | WEB                | Should        | lista    |
| HU-066 | Revisión del módulo de integraciones (INT)                                                            | INT                | Must          | lista    |
| HU-067 | Adaptador real del modelo para el copiloto                                                            | CPL                | Should        | lista    |
| HU-068 | Prorrateo al cambiar de plan desde la consola (HU-005.3)                                              | PLT                | Should        | lista    |
| HU-069 | Retención, CRM y fidelización — segmentos (RET-01/02)                                                 | RET                | Must/Should   | lista    |
| HU-070 | Seguimientos y sus alertas (RET-03/04)                                                                | RET                | Must/Should   | lista    |
| HU-071 | Campañas (RET-05)                                                                                     | RET                | Should        | lista    |
| HU-072 | Puntos de fidelización (RET-06)                                                                       | RET                | Should        | lista    |
| HU-073 | Membresías (RET-07)                                                                                   | RET                | Could         | lista    |
| HU-074 | Encuestas de satisfacción (RET-08)                                                                    | RET                | Could         | lista    |
| HU-075 | Tablero de retención (RET-09)                                                                         | RET                | Should        | lista    |
| HU-076 | Consumo del mes en el listado de centros (HU-005.1)                                                   | PLT                | Must          | lista    |
| HU-077 | Webhooks salientes (INT-02)                                                                           | INT                | Should        | lista    |
| HU-078 | Importación de clientes desde archivo (INT-04)                                                        | INT                | Should        | lista    |
| HU-079 | Impersonación real en soporte (HU-005.4)                                                              | PLT                | Should        | lista    |
| HU-080 | Desactivar el segundo factor (TOTP) (IAM-03)                                                          | IAM                | Should        | lista    |
| HU-081 | Invitaciones y recuperación de contraseña (IAM-08/09)                                                 | IAM                | Must          | lista    |
| HU-082 | Credenciales de servicio (IAM-13)                                                                     | IAM                | Should        | lista    |
| HU-083 | Aprobaciones para acciones sensibles (IAM-11)                                                         | IAM                | Should        | lista    |
| HU-084 | Auditoría de cambios de negocio (AUD-01/03, RT-08)                                                    | AUD                | Must          | lista    |
| HU-085 | Auditoría de eventos de IAM (IAM-14, AUD-01)                                                          | IAM                | Must          | lista    |
| HU-086 | Numeraciones sin huecos ni repeticiones (ORG-09)                                                      | ORG                | Must          | lista    |
| HU-087 | Cartera y responsable comercial (CLI-08)                                                              | CLI                | Must          | lista    |
| HU-088 | Exportación filtrada de clientes (CLI-12)                                                             | CLI                | Should        | lista    |
| HU-089 | Anonimización de clientes (CLI-17)                                                                    | CLI                | Must          | lista    |
| HU-090 | Uso y métricas por negocio, por período (PLT-09)                                                      | PLT                | Should        | lista    |
| HU-091 | Políticas de cancelación (AGE-15)                                                                     | AGE                | Should        | lista    |
| HU-092 | Automatizaciones por evento (COM-03)                                                                  | COM                | Must          | lista    |
| HU-093 | Alcance "cartera" real en ventas y documentos                                                         | VTA/DOC            | Must          | lista    |
| HU-094 | Catálogo de servicios y precios (retroactiva)                                                         | CAT                | Must          | lista    |
| HU-095 | Cartera en agenda, fichas, mensajería, portal y cuenta corriente                                      | AGE/HC/COM/POR/FIN | Must          | lista    |
| HU-096 | Cifrado de campo del contenido clínico (RT-14)                                                        | HC/RET             | Must          | lista    |
| HU-097 | Alcance "cartera" real en retención y fidelización (`engagement`)                                     | RET                | Must          | lista    |
| HU-098 | Planes prepagos de sesiones del cliente (épica nueva)                                                 | PLN                | Must          | lista    |
| HU-099 | Alcance "cartera" real en el copiloto (`copilot`)                                                     | COP                | Must          | lista    |
| HU-100 | Producción por profesional (REP-07)                                                                   | REP                | Must          | lista    |
| HU-101 | Lotes y vencimientos (INV-05)                                                                         | INV                | Must          | lista    |
| HU-102 | Feriados por país (ORG-03)                                                                            | ORG                | Must          | lista    |
| HU-103 | Categorías y disponibilidad por sucursal (CAT-09/CAT-10)                                              | CAT                | Must          | lista    |
| HU-104 | Costo financiero por medio de pago y rentabilidad por medio de pago (FIN-07/REP-09)                   | FIN/REP            | Must          | lista    |
| HU-105 | Tope de descuento por rol y separación pedir/decidir (VTA-04)                                         | VTA                | Must          | lista    |
| HU-106 | Productos vendibles: categoría, disponibilidad y en paquetes (CAT-02)                                 | CAT                | Must          | lista    |
| HU-107 | Reversa de un cobro con su asiento contrario (FIN-15)                                                 | FIN                | Must          | lista    |
| HU-108 | Versionado de plantillas de ficha (REG-05)                                                            | REG                | Must          | lista    |
| HU-109 | Insumo con proveedor, conservación y bloqueo al estar inactivo (INV-01)                               | INV                | Must          | lista    |
| HU-110 | Pruebas de resistencia a inyección del copiloto (CPL-08)                                              | CPL                | Must          | lista    |
| HU-111 | Un insumo inactivo no interrumpe el consumo automático al atender (fix de HU-109)                     | INV                | Must          | lista    |
| HU-112 | Conciliación con Mercado Pago también por credencial propia (COB-07)                                  | COB                | Must          | lista    |
| HU-113 | Filtro de sucursal transversal en los reportes restantes (REP-02)                                     | REP                | Must          | lista    |
| HU-114 | Asesor y origen en ventas, y los reportes que faltaban (REP-06, ADR-018)                              | REP                | Must          | lista    |
| HU-115 | Campos de firma y calculado en fichas clínicas (REG-02, ADR-019)                                      | REG                | Must          | lista    |
| HU-116 | Registro de errores por negocio (PLT-09, ADR-020)                                                     | PLT                | Must          | lista    |
| HU-117 | Sesión real para la consola de superadmin (PLT-12, ADR-014)                                           | PLT                | Must          | lista    |
| HU-118 | TOTP obligatorio para roles administrativos, con margen (IAM-03, ADR-015)                             | IAM                | Must          | lista    |
| HU-119 | Archivo e imagen en fichas clínicas, cierra REG-02 (ADR-019)                                          | REG                | Must          | lista    |
| HU-120 | Configuración fiscal y comprobante simulado (COB-08, COB-09)                                          | COB                | Must          | lista    |
| HU-121 | Rentabilidad agrupada por servicio y sucursal (REP-08)                                                | REP                | Must          | lista    |
| HU-122 | Alias de negocio en el login                                                                          | IAM                | Should        | lista    |
| HU-123 | Restaurar acceso a la consola de superadmin (regresión de HU-117)                                     | PLT                | Must          | lista    |
| HU-124 | Alta y baja de sucursales desde la consola del negocio (ORG-01/ORG-02)                                | ORG                | Must          | lista    |
| HU-125 | Catálogo de tratamientos: alta, categorías, precio por sucursal y disponibilidad (CAT-01/04/05/09/10) | CAT                | Must          | lista    |
| HU-126 | Lotes y vencimientos de productos desde Inventario (INV-05)                                           | INV                | Must          | lista    |
| HU-127 | País y moneda base del negocio (FIN-16, preparación de arquitectura)                                  | ORG/FIN            | Must          | lista    |

## Épicas identificadas (sin desglosar todavía)

| Épica                     | Historias estimadas | Fase   |
| ------------------------- | ------------------- | ------ |
| Fundación de plataforma   | 6                   | F0     |
| **Consola de AUREA**      | **6 (HU-005)**      | **F0** |
| Identidad y permisos      | 5                   | F0     |
| Organización y sucursales | 4                   | F0     |
| Clientes                  | 6                   | F1     |
| Catálogo y precios        | 4                   | F1     |
| Agenda y turnos           | 8                   | F1     |
| Registros y fichas        | 5                   | F1     |
| Ventas y presupuestos     | 6                   | F2     |
| Planes y sesiones         | 4                   | F2     |
| Finanzas y caja           | 8                   | F2     |
| Cobros y fiscal           | 5                   | F3     |
| Portal del cliente        | 4                   | F3     |
| Retención y CRM           | 5                   | F4     |
| Copiloto                  | 3                   | F4     |
| Inventario y personal     | 5                   | F5     |
| Reportes y API            | 6                   | F5     |

## Convención

- **ID**: `HU-###`, tres dígitos, nunca se reutiliza.
- **Archivo**: `HU-###-slug-en-kebab-case.md`.
- **Rama**: `hu/###-slug`.
- Una historia no se toma si su estado no es `lista`.
