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

## Resueltos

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
