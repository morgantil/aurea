# HU-034 — Enlaces firmados de vida corta para archivos

**Módulo**: DOC · **Prioridad**: Must · **Estado**: lista
**Cubre**: DOC-06 (acceso seguro) del análisis funcional.

## Propósito

Que descargar una foto o un documento funcione de verdad, y que lo haga como pide DOC-06: con un
enlace firmado de vida corta, no sirviendo el archivo directo desde el dominio de la aplicación.

## El hueco: el botón de descargar estaba roto

`getStorage().signedUrl(...)` ya existía y `GET /v1/documents/:id` ya lo devolvía en su respuesta
— pero **nunca existió ninguna ruta que sirviera ese enlace**. `Archivos.tsx` abre ese `url` en una
pestaña nueva (`window.open`); como la ruta no existe, **el botón "Descargar" devolvía 404 siempre**.
Mismo patrón que el resto de los hallazgos de esta sesión: la pieza se construyó, nunca se conectó.

Además, la ruta que sí funcionaba (`GET /v1/documents/:id/content`) servía los bytes
**directamente desde el dominio de la aplicación**, con el permiso como único control — exactamente
lo que DOC-06 pide evitar. Se reemplaza por el enlace firmado.

## Contrato

```http
GET /v1/documents/:id
→ 200 { ..., "url": "/v1/documents/content/<key>?exp=<unix>&sig=<hmac>" }

GET /v1/documents/content/<key>?exp=<unix>&sig=<hmac>
→ sin sesión ni permiso: la firma es la única credencial, y vence
→ 200 (bytes) | 401 si venció o la firma no coincide
```

## Escenarios

```gherkin
Escenario: el enlace firmado descarga el archivo
  Cuando pido los metadatos de un archivo
  Y sigo la url firmada que me devuelve
  Entonces recibo el contenido, sin necesitar sesión en esa segunda llamada

Escenario: un enlace vencido no sirve
  Dado un enlace firmado cuyo vencimiento ya pasó
  Cuando lo pido
  Entonces se rechaza, no se devuelve el archivo

Escenario: una firma inválida no sirve
  Cuando se altera el `sig` o el `exp` del enlace
  Entonces se rechaza
```

## Supuestos (regla 2 de `AGENTS.md`)

- **El registro de acceso (DOC-07) queda al generar el enlace, no al usarlo**: `GET
  /v1/documents/:id` tiene sesión real (sabe quién pide el archivo); la descarga por el enlace
  firmado es deliberadamente anónima — es la naturaleza de un enlace que se abre en una pestaña
  nueva sin las cabeceras de sesión. Pedir el enlace es el hecho auditable.
- **Se quita `GET /v1/documents/:id/content`** (la ruta vieja que servía bytes directo con el
  permiso como control): mantenerla dejaría una segunda puerta que no vence nunca, contradiciendo
  el motivo de esta historia. Nada más la usaba fuera de sus propias pruebas.
- **`StoragePort.verify` pasa a ser parte del puerto**, no un detalle de `LocalStorage`: el
  adaptador real (S3, pendiente) también necesita poder validar — o, más probablemente, nunca
  necesitará esta ruta porque S3 firma sus propios enlaces. De cualquier forma, el puerto declara
  el contrato.

## Cómo verificar

1. Subir un archivo.
2. Pedir `GET /v1/documents/:id`, tomar la `url`.
3. Pedirla sin ninguna cabecera de sesión: el archivo llega igual.
4. Pedirla con el `exp` alterado: se rechaza.

## Criterios de aceptación

- El enlace firmado descarga el archivo sin sesión.
- Un enlace vencido o con firma alterada se rechaza.
- `GET /v1/documents/:id/content` deja de existir.

## Fuera de alcance

- Adaptador S3 real (sigue pendiente, anotado desde antes).
- Vista previa en el navegador sin descargar (queda como lo mismo: abrir el enlace).
