# Fase 1 — Superficie pública

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Alcance | Solo rutas públicas. **Sin credenciales.** |
| Método | 14 requests GET puntuales, redirects manuales, sin crawling |
| Objetivo | Saber qué se ve sin cuenta y qué revela la infraestructura |

## Resumen ejecutivo

1. **No hay framework.** Es una aplicación PHP propia, escrita a mano, con jQuery y
   Bootstrap 4.3.1. No es Laravel, Symfony ni CodeIgniter: no hay cookies de framework ni
   estructura de framework.
2. **Todo lo dinámico pasa por un único despachador**: `/ajaxController.php` con un
   parámetro `case=<nombre>`. Eso hace que la funcionalidad sea **enumerable** una vez
   autenticados — es la mejor noticia de este informe para la Fase 2.
3. **Stack de 2019**: PHP 8.2.33 sobre Apache 2.4.68 (Debian), jQuery 3.4.1, Bootstrap 4.3.1,
   FontAwesome 5.10.2, Selectize 0.12.6, moment 2.29.4.
4. **La recuperación de contraseña es otro backend**: responde con cookie `AWSALBCORS`, o sea
   detrás de un ALB de AWS, distinto del Apache/PHP que sirve el login.
5. **Sin token anti-CSRF en el formulario de login.** Riesgo del original, no lo copiamos.

## Stack observado

| Componente | Versión / detalle | Origen |
|---|---|---|
| Servidor | Apache 2.4.68 (Debian) | header `server` |
| Lenguaje | PHP 8.2.33 | header `x-powered-by` |
| Sesión | `PHPSESSID`, 24 h, `path=/` | `set-cookie` |
| Caché | `no-store, no-cache, must-revalidate` | headers |
| jQuery | 3.4.1 | `/librerias/jquery-3.4.1/` |
| Bootstrap | 4.3.1 (bundle JS + CSS) | `/librerias/bootstrap-4.3.1-dist/` |
| jQuery UI | 1.13.2 | `/librerias/jquery-ui-1.13.2/` |
| FontAwesome | 5.10.2 (local) + 5.6.1 (CDN) — **duplicado** | HTML |
| moment | 2.29.4 + timezone-with-data | `/modulos/agenda/js/` |
| datetimepicker | sin versión en el path | `/js/jquery.datetimepicker.full.min.js` |
| daterangepicker | sin versión en el path | `/js/daterangepicker.js` |
| Selectize | 0.12.6 (desde cdnjs) | HTML |
| Tipografía | Google Fonts: Raleway | HTML |
| Cache busting | `?filever=<timestamp>` en CSS/JS propios | HTML |

**Lectura**: el sitio mezcla librerías locales con CDN, tiene FontAwesome cargado dos veces y
`<head>`/`<body>` anidados dentro del `<body>`. Es código casero con deuda, no un producto
con base ordenada. Implicación para nosotros: **la paridad es de comportamiento, no de
arquitectura** — si copiáramos la arquitectura, heredaríamos el desorden.

## Mapa de puntos de entrada

| Ruta | Método | Respuesta | Nota |
|---|---|---|---|
| `/` | GET | 200 · 6.704 b | Login. Form `POST SetSession.php` |
| `/SetSession.php` | GET | 302 → `HomeCliente.php` | Handler de login; con GET devuelve el login |
| `/HomeCliente.php` | GET | 302 → `/` | Home del cliente, protegido |
| `/ajaxController.php` | GET | 302 → `/` · 0 b | **Despachador AJAX, protegido** |
| `/modulos/password_recovery` | GET | 301 → `.../password_recovery/` | Setea `AWSALBCORS` |
| `/modulos/` | GET | 403 | Listado deshabilitado (bien) |
| `/robots.txt` | GET | 200 · 25 b | `Disallow: /` |
| `/sitemap.xml` | GET | 404 | 404 de Apache, charset iso-8859-1 |
| `/favicon.ico` | GET | 200 · 1.150 b | — |
| `http://` (puerto 80) | GET | sin conexión | Solo HTTPS |

**Patrón de URL**: rutas en la raíz (`SetSession.php`, `HomeCliente.php`, `ajaxController.php`)
mezcladas con un árbol de módulos (`/modulos/<modulo>/`). Es un monolito PHP plano.

## Autenticación y sesión

- Formulario: `<form method="post" action="SetSession.php">`
  - `txtUsuario` — texto, requerido, placeholder `username`
  - `txtClave` — password, requerido
  - `button` — submit
- **No hay campo oculto de CSRF.** El form no incluye token.
- La sesión es `PHPSESSID` con 24 h. En el header observado **no aparece `HttpOnly` ni
  `SameSite`**.
- Los endpoints protegidos redirigen a `/` (302) sin cuerpo, salvo `SetSession.php` que
  devuelve el login renderizado.

> Para nuestro clon: CSRF por formulario, `HttpOnly` + `SameSite=Lax` + `Secure`, y sesión
> rotada al login. Esto no es paridad, es corrección.

## Cookies y terceros

| Tercero | Identificador | Para qué |
|---|---|---|
| Google Analytics | `G-C83Y8V3QFE` | analítica del sitio |
| Tawk.to | propiedad `67856a2eaf5bfec1dbeaf371` | chat de soporte embebido |
| AWS ALB | `AWSALBCORS` (solo en recuperación) | balanceador, backend aparte |
| Google Fonts | Raleway | tipografía |
| cdnjs | Selectize 0.12.6 | librería |

## Funcionalidad inferida — sin login

Esto sale de `prefs.js`, `support.js` y `siap.js`, que son públicos. Es la parte más
provechosa del recon pasivo.

### Despachador AJAX

Todos los JS propios llaman al mismo endpoint:

```
POST /ajaxController.php
body: case=<nombre>&v=<valor>
```

Casos observados hasta ahora:

| `case` | Qué hace | Evidencia |
|---|---|---|
| `receive_email_appointments` | notificaciones por email de turnos | `prefs.js` |
| `receive_email_mentions` | notificaciones por email de menciones | `prefs.js` |
| `receive_email_alerts` | notificaciones por email de alertas | `prefs.js` |
| `receive_whatsapp_alerts` | **notificaciones por WhatsApp** | `prefs.js` |
| `flag_support` | marca de soporte | `support.js` |

### Indicios de funcionalidad

| Indicio | Dónde | Qué sugiere |
|---|---|---|
| `"Todos los consultorios"` como opción 0 | `siap.js` → `buildDropdown` | **multi-consultorio** por clínica |
| `data-exchange`, `data-duracion` en opciones de select | `siap.js` | agenda con duración de turno e intercambio de horarios |
| `moment-timezone-with-data` | login HTML | manejo de zonas horarias en la agenda |
| `jquery.datetimepicker` con `step:10` | `siap.js` | turnos cada 10 minutos |
| `datepicker` `yearRange: 1920:2040` | `siap.js` | fecha de nacimiento de pacientes |
| `calcularDiferenciaDias(f1, f2, excluirFinesDeSemana)` | `siap.js` | cálculo de días hábiles (licencias, vencimientos, reparto) |
| `filterTable`, `sortTable` con parseo de `dd/mm/yyyy` | `siap.js` | tablas de listado con orden y filtro **en cliente** |
| `siap_` prefijo de cookies de JS | `siap.js` | preferencias de UI guardadas en el navegador |
| `data-processing-overlay` | `siap.js` | overlay anti doble submit en formularios |
| `/modulos/drive/files/<hash>.jpg` | login | módulo de archivos propios, nombre hasheado |
| `toggleHidden`, `clipboard` | `siap.js` | mostrar/ocultar secretos y copiar al portapapeles |

### Comentarios del código original (revelan madurez)

- `// Helpers que copiamos de un lugar.` — código heredado sin criterio.
- `// ESTO ES UN PARCHE QUE DEBE SER REPARADO #FIX` — deuda reconocida en el selectize.

## Hipótesis a validar en Fase 2

| # | Hipótesis | Cómo se valida |
|---|---|---|
| H1 | La agenda es el corazón del producto y tiene multi-consultorio y multi-profesional | primer módulo a recorrer |
| H2 | Existe un módulo de archivos con fotos clínicas (antes/después, estudios) | `/modulos/drive/` autenticado |
| H3 | Hay notificaciones por WhatsApp además de email | pantalla de preferencias + `case` names |
| H4 | El listado de `case=` en el JS autenticado nos da el inventario real de acciones | leer JS de cada módulo |
| H5 | La recuperación de contraseña es un servicio separado (¿portal de clientes?) | navegar el flujo sin credenciales |

## Riesgos del original que NO vamos a copiar

| Riesgo | Detalle |
|---|---|
| Sin CSRF | formularios sin token |
| Cookie de sesión sin `HttpOnly`/`SameSite` | expuesta a XSS |
| `x-powered-by` con versión de PHP | información gratis para atacantes |
| Versiones viejas de librerías | jQuery 3.4.1, Bootstrap 4.3.1 (2019) |
| `robots.txt` bloqueando todo | señala que no quieren indexación: respetarlo y no crawlear |
| Lógica de listado en el cliente | filtros y orden en JS: no escala y permite inferir datos |

## Qué no se puede saber sin cuenta

- Inventario real de módulos y pantallas.
- Modelo de datos (entidades, campos, relaciones).
- Roles y permisos.
- Reglas de negocio: solapamiento de turnos, cancelaciones, seña/pago, obra social.
- Si existe facturación, caja, stock de insumos.
- Qué pasa con la historia clínica y las fotos.
- La capa multi-tenant (administración de clínicas): **no está en esta superficie**.

## Evidencia

En `evidencia/`:

| Archivo | Contenido |
|---|---|
| `root.html` | HTML crudo del login |
| `root.headers.json` | headers completos |
| `recovery.headers.json` | 301 + cookie `AWSALBCORS` |
| `robots.txt` | `Disallow: /` |
| `sitemap.html` | 404 de Apache |
| `setsession.html` | respuesta del handler de login |
| `homecliente.headers.json` | 302 a `/` |
| `ajaxcontroller.headers.json` | 302 a `/`, cuerpo vacío |
| `modulos-403.html` | 403 del listado |
| `siap.js` · `prefs.js` · `support.js` | JS propio (fuente de los `case`) |
| `siap.css` | CSS propio, 25 KB |

## Próximo paso

**Fase 2 — inventario completo con credenciales.** Requiere presencia del humano para el
login. Antes de entrar, definir: cómo se guarda la sesión (para no re-loguear en cada paso) y
qué datos de pacientes se tapan en las capturas.
