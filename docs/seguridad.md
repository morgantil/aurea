# Seguridad

| Campo                 | Valor                  |
| --------------------- | ---------------------- |
| Versión               | 1.0                    |
| Fecha                 | Noviembre 2026         |
| Nivel objetivo        | **OWASP ASVS nivel 2** |
| Documento relacionado | `docs/cumplimiento.md` |

> Regla de oro: **un control que no se prueba, no existe.** Todo lo que sigue tiene que tener una
> verificación automática o un procedimiento con fecha, o no cuenta.

---

## 1. Modelo de amenazas

Quién puede atacarnos y por dónde. Ordenado por probabilidad real, no por espectacularidad.

| #   | Adversario                              | Qué quiere                       | Cómo entra                                                 | Control que lo frena                                                      |
| --- | --------------------------------------- | -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | **Empleado curioso**                    | ver la ficha de alguien conocido | sesión válida, permiso de módulo                           | relación asistencial obligatoria + auditoría de accesos + alertas         |
| 2   | **Ex empleado**                         | venganza o datos                 | credenciales no revocadas                                  | baja que revoca accesos (`RRH-08`), revocación de sesiones, 2FA           |
| 3   | **Otra clínica (inquilino)**            | datos de la competencia          | error de aislamiento o IDOR                                | RLS forzada + `test:isolation` + `check-authz`                            |
| 4   | **Atacante externo**                    | datos para vender o extorsionar  | credenciales filtradas, phishing, dependencia comprometida | 2FA, límite de intentos, `pnpm audit`, versiones fijadas                  |
| 5   | **Soporte interno (ARBET)**             | resolver un problema             | impersonación                                              | consentimiento, motivo, duración, banner y auditoría (`IAM-12`, `AUD-05`) |
| 6   | **Proveedor externo**                   | datos por diseño                 | IA, correo, pasarela                                       | minimización, cláusulas, puerto intercambiable                            |
| 7   | **Persona maliciosa con acceso físico** | sesión abierta                   | equipo desatendido                                         | bloqueo de pantalla, expiración de sesión                                 |

**Conclusión que ordena las prioridades**: el riesgo 1 y 2 son los más probables y se combaten con
**gobierno de acceso y detección**, no con firewall. Los riesgos 3 y 4 son los más graves y se
combinan con pruebas automáticas.

---

## 2. Controles por capa

### 2.1 Identidad

| Control             | Implementación                                          | Verificación                   |
| ------------------- | ------------------------------------------------------- | ------------------------------ |
| Hash de contraseña  | argon2id                                                | prueba unitaria del formato    |
| Política            | longitud mínima, lista de comprometidas                 | prueba de rechazo              |
| Segundo factor      | TOTP obligatorio para admin                             | prueba de bloqueo sin 2FA      |
| Sesión web          | `HttpOnly`, `Secure`, `SameSite=Lax`, rotación al login | `check-headers`                |
| Sesiones revocables | listado por dispositivo                                 | prueba de expulsión            |
| Tokens de servicio  | alcance + vencimiento                                   | prueba de revocación inmediata |
| Recuperación        | token de un solo uso, sin revelar existencia            | prueba de no-enumeración       |

### 2.2 Autorización

| Control               | Implementación                                         | Verificación                 |
| --------------------- | ------------------------------------------------------ | ---------------------------- |
| Permiso por endpoint  | declarado en la ruta                                   | `check-authz` falla si falta |
| Alcance               | negocio → sucursal → cartera                           | `test:isolation`             |
| IDOR                  | recurso fuera de alcance → **404**                     | suite de acceso cruzado      |
| Campos de propiedad   | `tenant_id`, `role`, `status` no aceptados del cliente | prueba de mass assignment    |
| Escalada por sucursal | rol distinto por sucursal                              | prueba de matriz de roles    |

### 2.3 Datos

| Control             | Implementación                                           |
| ------------------- | -------------------------------------------------------- |
| Cifrado en tránsito | TLS obligatorio; HSTS                                    |
| Cifrado en reposo   | disco cifrado + cifrado de aplicación en campos clínicos |
| Gestión de claves   | KMS externo, rotación, nunca en la base ni en el repo    |
| Minimización        | solo lo necesario para la finalidad declarada            |
| Retención           | por tipo de dato (`AUD-07`)                              |
| Supresión           | anonimización, no borrado (`CLI-17`)                     |

### 2.4 Archivos

| Control       | Implementación                                                       |
| ------------- | -------------------------------------------------------------------- |
| Tipo real     | validación por contenido, no por extensión                           |
| Tamaño        | límite por tipo y por plan                                           |
| Nombre        | clave opaca; nunca el nombre del usuario                             |
| Servicio      | bucket privado + URL firmada de vida corta                           |
| Malware       | escaneo asíncrono; el archivo queda en cuarentena hasta el veredicto |
| Deduplicación | hash de contenido                                                    |

### 2.5 IA

| Control             | Implementación                                                      |
| ------------------- | ------------------------------------------------------------------- |
| Inyección de prompt | contenido delimitado y marcado como dato; casos de referencia en CI |
| Herramientas        | catálogo cerrado; el modelo no genera SQL                           |
| Escrituras          | ninguna sin confirmación humana                                     |
| Fuga por contexto   | minimización; sin identificadores que no sean necesarios            |
| Costo               | cupo por negocio (`CPL-07`)                                         |
| Registro            | cada llamada con su costo, sin datos clínicos en el log             |

### 2.6 Infraestructura

| Control             | Implementación                                                    |
| ------------------- | ----------------------------------------------------------------- |
| Secretos            | gestor externo; inyectados en runtime                             |
| Roles de base       | `app_rw` sin `BYPASSRLS` ni propiedad de tablas                   |
| Acceso a producción | sin acceso directo a la base; solo por aplicación y con auditoría |
| Red                 | base y almacenamiento sin exposición pública                      |
| Dependencias        | versiones fijadas, `pnpm audit` bloqueante                        |
| Imágenes            | base mínima, usuario no root                                      |

### 2.7 Personas

| Control             | Implementación                                         |
| ------------------- | ------------------------------------------------------ |
| Alta                | verificación de identidad antes de habilitar accesos   |
| Baja                | proceso que revoca sesiones, tokens y reasigna trabajo |
| Revisión de accesos | trimestral: quién tiene qué y si sigue correspondiendo |
| Soporte             | impersonación con consentimiento y auditoría           |

---

## 3. Verificaciones automáticas en CI

| Comando            | Qué falla el build                                             | Estado real                                                                                                                              |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `check-rls`        | tabla de negocio sin RLS o sin clave compuesta                 | real, en `pnpm verify`                                                                                                                   |
| `check-authz`      | endpoint sin permiso declarado o sin prueba de acceso denegado | real, en `pnpm verify`                                                                                                                   |
| `check-headers`    | falta CSP, HSTS, o cookie mal configurada                      | real desde `HU-152`, en `pnpm verify`                                                                                                    |
| `check-secrets`    | credencial o clave detectada en el repositorio                 | real desde `HU-152`, en `pnpm verify` — escanea el árbol actual, no el historial de git                                                  |
| `audit`            | dependencia con vulnerabilidad conocida de severidad alta      | real desde `HU-153`, en `pnpm verify` (`check:audit`)                                                                                    |
| `check-boundaries` | importación entre módulos fuera de su `index.ts`               | real, en `pnpm verify`                                                                                                                   |
| `test:isolation`   | acceso cruzado entre negocios                                  | real, script aparte (`pnpm test:isolation`, necesita base levantada) — corre en el pipeline de CI (`HU-155`), no dentro de `pnpm verify` |

Sin estos siete en verde, no hay merge. Las siete existen y corren de verdad desde `HU-152`
(`check-headers`, `check-secrets`), `HU-153` (`audit`) y `HU-155` (el pipeline de CI que de hecho
las ejecuta en cada push — antes de esa historia no existía ningún `.github/workflows/`, y "en
CI" era aspiracional; `HU-154`, en el medio, agregó el límite de solicitudes de los endpoints de
autenticación, sin relación con este pipeline). `check-headers` manda las cabeceras a mano en
`apps/api/src/server.ts` (hook `onSend`), no con `@fastify/helmet`: sin acceso de red en el
entorno donde se construyó, no se pudo instalar el paquete — ver `HU-152`, Supuestos. **El primer
pipeline real en GitHub Actions todavía no se confirmó ejecutando** (ver `HU-155`, Supuestos):
"agregado y mecánicamente plausible, no confirmado por una corrida real" — y, de hecho, hay una
razón concreta para esperar que la primera corrida salga roja sin que sea culpa de esta ronda de
seguridad: `pnpm lint` ya tenía 29 errores preexistentes (formato de historias viejas, ajeno a
`HU-152`-`HU-155`) antes de que empezara esta ronda — ver `HU-155`, Supuestos, y `pendientes.md`.

---

## 4. Respuesta a incidentes

### 4.1 Severidades

| Nivel          | Definición                                                      | Primera respuesta |
| -------------- | --------------------------------------------------------------- | ----------------- |
| **S1 Crítico** | datos de pacientes expuestos o pérdida de integridad del dinero | inmediata, 24×7   |
| **S2 Alto**    | acceso no autorizado sin evidencia de exfiltración              | mismo día         |
| **S3 Medio**   | degradación de seguridad sin exposición                         | 72 horas          |
| **S4 Bajo**    | hallazgo sin impacto demostrado                                 | próximo ciclo     |

### 4.2 Procedimiento

1. **Detectar y declarar**: cualquier persona puede declarar un incidente. No se busca culpable.
2. **Contener**: revocar sesiones y tokens, suspender el negocio afectado, rotar claves si
   corresponde.
3. **Evaluar**: qué datos, cuántos titulares, qué riesgo real. Se responde con la auditoría.
4. **Notificar**: según `docs/cumplimiento.md` §10, con los plazos que fije el asesor legal.
5. **Corregir**: parche, prueba de regresión, despliegue.
6. **Revisar**: post-mortem escrito en 5 días hábiles, con acciones y responsables.
7. **Registrar**: informe del incidente conservado (`AUD-09`, a incorporar).

### 4.3 Información que la auditoría debe poder responder

- ¿Quién accedió a la ficha de este paciente y cuándo?
- ¿Qué se modificó en este precio y quién lo hizo?
- ¿Desde qué sesiones se ejecutaron acciones en este negocio en este rango?
- ¿Qué exportaciones se hicieron y por quién?

Si alguna de estas no se responde en minutos, la auditoría no está completa.

---

## 5. Checklist antes de producción

- [ ] Las siete verificaciones de CI en verde
- [ ] Prueba de penetración externa contratada y hallazgos críticos resueltos
- [ ] Gestor de secretos en uso, sin secretos en variables de entorno del repositorio
- [ ] Cifrado de campos clínicos con rotación de claves probada
- [ ] Restauración de respaldo ensayada y documentada
- [ ] Revisión de accesos de todos los usuarios
- [ ] Impersonación de soporte auditada y con banner
- [ ] Casos de inyección de prompt ejecutándose en CI
- [ ] Procedimiento de brecha escrito y ensayado con una simulación
- [ ] Registro de incidentes disponible

---

## 6. Lo que este documento agrega al producto

| Hueco detectado                     | Requisito propuesto                        |
| ----------------------------------- | ------------------------------------------ |
| Registro de incidentes de seguridad | `AUD-09`                                   |
| Escaneo de malware en archivos      | `DOC-09` · Cuarentena y veredicto          |
| Revisión periódica de accesos       | `IAM-15` · Revisión de accesos programada  |
| Alertas de acceso anómalo           | `AUD-10` · Detección de patrones de acceso |

Se anotan en `pendientes.md` para la próxima revisión del análisis funcional.
