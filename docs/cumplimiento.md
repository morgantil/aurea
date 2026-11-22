# Cumplimiento legal y protección de datos

| Campo   | Valor                                                          |
| ------- | -------------------------------------------------------------- |
| Versión | 1.0 — borrador                                                 |
| Fecha   | Noviembre 2026                                                 |
| Estado  | **Requiere validación de un abogado antes del primer cliente** |
| Alcance | Argentina. Si se opera en otro país, este documento se rehace  |

> **Advertencia**: esto no es asesoramiento legal. Es el mapa de obligaciones que el producto tiene
> que poder satisfacer, y la lista de lo que hay que confirmar con un profesional. Cada punto marcado
> **[VALIDAR]** necesita opinión letrada antes de operar con datos reales.

---

## 1. Por qué este documento existe

El sistema guarda **datos de salud**, que la Ley 25.326 califica como **datos sensibles**. Eso
implica un régimen más estricto que el de cualquier otro dato: consentimiento expreso, medidas de
seguridad reforzadas, y límites a la cesión y a la transferencia internacional.

Un producto que no puede demostrar cumplimiento no se le vende a una clínica grande, y uno que
incumple expone a ARBET a sanciones y a la clínica a un reclamo.

---

## 2. Roles: quién responde por qué

| Rol                             | Quién      | Qué implica                                         |
| ------------------------------- | ---------- | --------------------------------------------------- |
| **Responsable del tratamiento** | la clínica | decide para qué se usan los datos; dueña de la base |
| **Encargado del tratamiento**   | ARBET      | trata los datos por cuenta y orden de la clínica    |

Consecuencias prácticas:

- ARBET **no puede usar** los datos de una clínica para fines propios (analítica agregada,
  entrenamiento de modelos, benchmarking) sin autorización expresa y separada.
- Entre ARBET y cada clínica debe existir un **contrato de encargo de tratamiento** que fije
  finalidad, medidas de seguridad, subencargados y destino de los datos al terminar.
- **[VALIDAR]** El contrato debe tipificar la relación y prever la figura del subencargado, porque
  hay proveedores externos (infraestructura, correo, pasarela, modelos de IA).

---

## 3. Registro de bases de datos

La normativa exige inscribir las bases personales en el **Registro Nacional de Bases de Datos
Personales** de la AAIP, por trámite remoto.

| Punto          | Definición                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| Quién inscribe | **la clínica como responsable**; ARBET la asiste y, si corresponde, inscribe su propia base               |
| Qué se declara | finalidad, tipos de datos (incluido "sensibles: salud"), destinatarios, medidas de seguridad, responsable |
| Cuándo         | antes de poner la base en operación                                                                       |
| Actualización  | ante cambio de finalidad, de destinatarios o de medidas                                                   |

**[VALIDAR]** Si ARBET debe inscribir una base propia por ser encargado, o si alcanza con la de cada
clínica. De esto depende cuántos trámites hay: uno por cliente o uno solo.

**Implicancia de producto**: la plataforma debe poder **exportar la declaración** de cada negocio
(finalidad, categorías de datos, destinatarios) para que la clínica la presente. Eso es un requisito
funcional que hoy no está escrito: **agregar a `PLT`**.

---

## 4. Datos sensibles: reglas de tratamiento

| Regla                                  | Cómo se cumple en el sistema                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Consentimiento **expreso** del titular | `REG-12` consentimientos versionados y firmados; `CLI-15` consentimiento por tipo de comunicación |
| Finalidad determinada                  | cada tratamiento declarado en la configuración del negocio                                        |
| Minimización                           | `CLI-02` solo campos necesarios; `CPL-07` minimización en el copiloto                             |
| Exactitud                              | `CLI-02` edición; `REG-08` enmienda con historial                                                 |
| Seguridad                              | cifrado de campos clínicos, control de acceso, auditoría (`AUD-04`)                               |
| Confidencialidad del personal          | perfiles y permisos (`IAM-06`), auditoría de accesos                                              |

**Regla dura del producto**: un usuario sin **relación asistencial** no accede a la ficha aunque
tenga permiso de módulo. Es `RT-14`.

---

## 5. Historia clínica

La Ley 26.529 y su reglamentación imponen contenido mínimo, conservación y derechos del paciente.

| Obligación                                   | Estado en el producto                                      | Acción                                                                            |
| -------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Contenido mínimo obligatorio                 | **no verificado**: el motor de formularios es configurable | definir una plantilla mínima obligatoria del pack y no permitir desactivarla      |
| Conservación por el plazo legal              | `DOC-08` retención, `AUD-07`                               | fijar el plazo y bloquear el borrado antes                                        |
| Acceso del paciente a su historia            | `POR-07` historial                                         | **[VALIDAR]** si el portal debe permitir descarga completa                        |
| Copia a solicitud del paciente               | no existe                                                  | **agregar requisito**: exportación de la historia del paciente en formato legible |
| Identificación del profesional interviniente | `REG-09` cierre con responsable                            | completo                                                                          |
| Enmiendas sin borrar                         | `REG-08`                                                   | completo                                                                          |

**Dos huecos funcionales detectados por este análisis**: plantilla mínima obligatoria y copia de la
historia a solicitud del paciente. Ambos se anotan en `pendientes.md`.

---

## 6. Consentimiento informado y firma

| Punto             | Definición                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| Forma             | documento escrito, con versión identificada y firma del paciente                                                 |
| Evidencia mínima  | quién firmó, cuándo, qué versión exacta, desde qué dispositivo y con qué método                                  |
| Firma electrónica | **[VALIDAR]** si se acepta firma electrónica simple (trazo en pantalla) o se exige firma digital con certificado |
| Conservación      | inmutable, junto al registro clínico                                                                             |

**Decisión de producto ya tomada**: la versión es inmutable y la firma se vincula a esa versión
(`REG-12`). Lo que falta es la definición legal del método aceptado.

---

## 7. Transferencia internacional de datos — el punto crítico

El copiloto y el dictado envían texto clínico a un proveedor de modelos que corre fuera del país.
Eso constituye una **transferencia internacional de datos sensibles**.

| Opción                                                      | Requisito                              | Riesgo                                 |
| ----------------------------------------------------------- | -------------------------------------- | -------------------------------------- |
| Proveedor con **cláusulas contractuales modelo** de la AAIP | contrato firmado con el proveedor      | bajo, si el proveedor las acepta       |
| Proveedor con **procesamiento en el país**                  | ninguna transferencia                  | el más seguro, disponibilidad limitada |
| **Pseudonimización previa**                                 | quitar identificadores antes de enviar | reduce el riesgo, no lo elimina        |
| Desactivar la función                                       | el copiloto no se ofrece               | pierde el diferencial                  |

**Decisión recomendada**: el copiloto es **opt-in por negocio** (`CPL-07` ya lo exige) y no se
habilita sin que la clínica haya aceptado la política de transferencia. Si el proveedor no firma
cláusulas, la función no se enciende para datos reales.

**[VALIDAR]** Qué cláusulas exactas exige la AAIP y si el consentimiento del paciente alcanza o se
requiere otra base legal.

---

## 8. Derechos de los titulares

| Derecho                    | Cómo se ejerce en el producto                                             |
| -------------------------- | ------------------------------------------------------------------------- |
| Acceso                     | `CLI-12` exportación de datos del cliente                                 |
| Rectificación              | `CLI-02` edición con auditoría                                            |
| Supresión                  | `CLI-17` **anonimización**, no borrado, conservando la historia económica |
| Oposición a comunicaciones | `CLI-06`, `CLI-15`, `COM-06` bloqueo efectivo y registrado                |
| Portabilidad               | exportación en formato abierto (`INT-05`)                                 |

**Decisión ya tomada y correcta**: la supresión se resuelve por anonimización. Borrar la historia
económica destruye la trazabilidad contable, que tiene su propia obligación de conservación.

---

## 9. Seguridad de la información (medidas mínimas)

El régimen exige medidas técnicas y organizativas. Se detallan en `docs/seguridad.md`; acá queda el
mapeo a la obligación legal:

| Medida exigida                | Dónde se implementa             |
| ----------------------------- | ------------------------------- |
| Control de acceso             | `IAM-06`, `IAM-07`, `RT-09`     |
| Registro de accesos           | `AUD-04`, `IAM-14`              |
| Cifrado de datos sensibles    | `RT-14`                         |
| Respaldo y recuperación       | manual de arquitectura §10.3    |
| Confidencialidad del personal | contrato + perfiles + auditoría |
| Gestión de incidentes         | `docs/seguridad.md`             |

---

## 10. Brechas de seguridad

| Etapa        | Definición                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| Detección    | alertas de acceso anómalo, verificación de invariantes, revisión de auditoría                             |
| Contención   | revocación de sesiones y tokens, bloqueo de cuenta, aislamiento del negocio afectado                      |
| Evaluación   | qué datos, cuántos titulares, qué riesgo                                                                  |
| Notificación | **[VALIDAR]** plazos y autoridad: el régimen prevé informar a la AAIP y a los afectados cuando hay riesgo |
| Registro     | informe del incidente, conservado                                                                         |
| Revisión     | post-mortem sin culpables, con acciones y plazo                                                           |

**Requisito de producto derivado**: el sistema debe poder responder **en horas**, no en días, "¿qué
datos de qué pacientes accedió quién en este rango?" Eso es `AUD-02` y `AUD-04`, y es la razón por la
que la auditoría es inmutable.

---

## 11. Facturación fiscal

| Obligación                            | Estado                            |
| ------------------------------------- | --------------------------------- |
| Emitir comprobante electrónico        | `COB-08`, `COB-09`                |
| Certificado vigente ante el organismo | `COB-08` con aviso de vencimiento |
| Conservar comprobantes                | retención documental              |
| Puntos de venta por entidad legal     | `ORG-01`, `ORG-09`                |

**[VALIDAR]** Si el comprobante lo emite la clínica con su propio certificado (lo que el diseño
asume) o si ARBET actúa como emisor por cuenta de terceros. Cambia todo el modelo de facturación.

---

## 12. Retención y destrucción

| Tipo de dato                        | Plazo                      | Acción al vencer                           |
| ----------------------------------- | -------------------------- | ------------------------------------------ |
| Historia clínica                    | plazo legal **[VALIDAR]**  | conservar; no se destruye                  |
| Documentos contables y comprobantes | plazo fiscal **[VALIDAR]** | conservar                                  |
| Datos de auditoría                  | 5 años propuesto           | purga programada con constancia (`AUD-07`) |
| Mensajes y comunicaciones           | 2 años propuesto           | purga                                      |
| Datos de un negocio dado de baja    | 90 días de gracia          | exportación y anonimización                |

---

## 13. Checklist antes del primer cliente con datos reales

- [ ] Contrato de encargo de tratamiento firmado con la clínica
- [ ] Base inscripta en el RNBDP (por la clínica, con asistencia de ARBET)
- [ ] Política de privacidad y términos publicados
- [ ] Plantilla mínima de historia clínica definida y no desactivable
- [ ] Copia de historia clínica a solicitud del paciente implementada
- [ ] Definición legal del método de firma aceptado
- [ ] Cláusulas de transferencia internacional firmadas, o copiloto deshabilitado para datos reales
- [ ] Procedimiento de brecha escrito y ensayado
- [ ] Retención y purga configuradas
- [ ] Revisión legal completa **[VALIDAR]**

---

## 14. Lo que este documento agrega al producto

| Hueco detectado                               | Requisito propuesto                              |
| --------------------------------------------- | ------------------------------------------------ |
| Exportar declaración de base para el registro | `PLT-13` · Declaración de tratamiento exportable |
| Plantilla mínima de historia clínica          | `REG-13` · Plantilla mínima obligatoria del pack |
| Copia de historia clínica al paciente         | `POR-09` · Descarga completa de su historia      |
| Registro de incidentes                        | `AUD-09` · Registro de incidentes de seguridad   |

Se anotan en `pendientes.md` para incorporar en la próxima revisión del análisis funcional.
