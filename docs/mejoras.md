# Mejoras

> **Append-only**: ideas que no son urgentes pero no queremos perder.
> No es un backlog: nada de acá se construye sin convertirse antes en una historia.
> Cada idea lleva fecha, qué es, por qué vale la pena y qué la haría crecer.

---

## 2026-11-19 · Copiloto analítico

El dueño pregunta en lenguaje natural y recibe el número con su fuente. Convierte el catálogo de
reportes en acceso conversacional.
**Por qué**: es el diferencial frente a las apps de agenda, que ya tienen IA para agendar.
**Cuidado**: el modelo orquesta, el sistema calcula. Una cifra equivocada sobre dinero mata la
confianza.

## 2026-11-19 · Insights proactivos

El sistema avisa sin que le pregunten: caída de ventas por sucursal, pacientes sin contacto hace 90
días, insumos por vencer.
**Por qué**: nadie busca lo que no sabe que existe. Reusa las métricas del copiloto, costo bajo.

## 2026-11-19 · Dictado clínico a ficha

El profesional habla y la ficha se completa contra el esquema del formulario.
**Por qué**: 94 profesionales son los usuarios de mayor volumen; hoy completan a mano y saltean
campos.
**Cuidado**: revisión humana obligatoria y datos de salud fuera del país.

## 2026-11-19 · Reactivación de pacientes

Sobre los segmentos existentes, prioriza a quién escribir y sugiere el mensaje según historial,
saldo y última visita.
**Por qué**: en el caso relevado había más de 22.000 pacientes sin contacto efectivo.

## 2026-11-19 · Priorización de cobranza

Ordena deudores por probabilidad de pago y sugiere canal.
**Por qué**: hoy se cobra por orden alfabético o por memoria.

## 2026-11-19 · Integración con marketplaces en lugar de competir

Booksy y Fresha aportan descubrimiento de clientes. No construirlo: integrarlo.
**Por qué**: es la única cosa que esos productos tienen y nosotros no, y replicarla sería un
producto distinto.

## 2026-11-19 · Constructor de reportes

Los ~100 reportes del sistema de referencia son fijos. Uno configurable permite que cada negocio
arme el suyo.
**Por qué**: el catálogo de reportes es el verdadero módulo de inteligencia del producto.

## 2026-11-19 · App móvil para profesionales

Agenda del día, carga de sesión y consulta de ficha. No es "todas las pantallas en chico".
**Por qué**: los profesionales usan escritorio hoy porque no hay otra cosa.
**Cuándo**: después de la versión 1; la arquitectura se deja preparada desde el inicio.

## 2026-11-19 · Exportación de datos self-service

Que cada negocio pueda bajar todo lo suyo sin pedirlo.
**Por qué**: genera confianza en la venta y es requisito legal al irse.

## 2026-11-19 · Verificación de invariantes visible para el dueño

No solo un job interno: un panel que muestra "los saldos cierran" con la última verificación.
**Por qué**: convierte un control técnico en un argumento de confianza comercial.

## 2026-12-12 · Relevamiento de diseño/UX en el ambiente de pruebas

Primer repaso real del producto desplegado (navegador contra `aurea-web-mocha.vercel.app`, negocio
de demostración), a pedido del usuario tras encontrar el bug del menú «Más» (`pendientes.md`).
Se separan a propósito: lo ya corregido (overflow del menú) no se repite acá; esto es lo que queda
pendiente de decidir y priorizar.

**El botón «Más» cambia de nombre al elegir algo, y deja de leerse como un menú.**
Hoy el disparador pasa de decir "Más" a decir, por ejemplo, "Inventario" (el nombre de la última
sección elegida) — el propio usuario lo probó y lo describió como "se queda con el que
seleccionaste y no podés elegir otro", aunque tocarlo de nuevo sí reabre la lista completa.
**Por qué**: perder la palabra "Más" le quita al botón su única pista de que es un menú con más
opciones, no un atajo fijo a esa sección.
**Además**: como el ancho del botón cambia con el texto, el resto de la cabecera (el botón "Salir")
se corre de lugar en cada selección — en pantallas angostas esto puede hacer que el toque
siguiente caiga en el lugar equivocado.

**Las pantallas secundarias (Inventario, Caja, Ajustes, Cobros, Reportes) tardan 10-15 segundos en
mostrar contenido real, con solo un texto plano de "Cargando…".**
Confirmado con la red real: cada pantalla depende de un encadenamiento de pedidos (primero
sucursales, recién después el dato propio de esa pantalla), y cada pedido contra el backend de
Render (plan gratis, sin mantenerse "despierto") tarda varios segundos. No es que se rompa: es que
no hay ninguna señal de progreso — un usuario nuevo no tiene forma de distinguir "está cargando"
de "se colgó".
**Por qué**: en el ambiente de pruebas con colegas esto importa más que en desarrollo local, donde
nunca se nota porque todo corre en la misma máquina.

**"Sucursal activa" en el Panel dice "Todavía no hay sucursales cargadas para este negocio" también
mientras está cargando**, no solo cuando realmente no hay ninguna. Con el retraso de arriba, un
negocio que sí tiene sucursal ve ese mensaje varios segundos antes de que aparezca la real.
**Por qué**: un mensaje de "no hay datos" que en realidad significa "todavía no llegó la
respuesta" hace parecer vacío a un negocio que no lo está — mismo tipo de problema que el de
«Más», un estado de carga disfrazado de estado final.

**No hay pantalla de superadmin.** La consola de plataforma (alta de negocios, planes, flags,
facturación de plataforma) solo existe como API (`/v1/platform/...`, HU-117) — para cualquier
operación de plataforma hay que armar el `curl` a mano. Pendiente de decidir si se construye una
interfaz web para esto y con qué alcance (ver conversación: el usuario pidió explícitamente poder
entrar como superadmin desde el navegador).
