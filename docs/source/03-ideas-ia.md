# Ideas de valor agregado e IA

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Origen | Brainstorming posterior a la Fase 8 |
| Estado | Propuesta — no aprobada, no presupuestada |
| Decisión | #7 (**análisis de fotos**) queda **descartado** por el usuario |

---

## Principio rector de la IA en este producto

El valor no está en "tener IA", está en que **el número sea confiable**.

Un dueño de clínica que recibe un dato equivocado sobre plata no vuelve a usar el producto. Por eso:

1. **El modelo no calcula: orquesta.** La lógica vive en una capa de métricas determinística
   (ventas del período, cobranza, saldo, rentabilidad por sesión). El modelo elige qué métrica
   llamar y con qué filtros.
2. **Toda respuesta viene con tres cosas**: el número, la consulta que lo generó y el link al
   reporte equivalente.
3. **Si no hay métrica, no se inventa.** Responde "no lo tengo" y ofrece lo más cercano.
4. **Los permisos se aplican igual que en la UI**: la misma pregunta da respuestas distintas según
   sucursal y cartera del usuario.
5. **Todo queda auditado**: qué preguntó quién, cuándo y qué se respondió.

Esa capa de métricas es la misma que necesitan las ideas 2 y 5. **Se construye una vez.**

---

## Las ideas, en orden de ejecución

### 1. Chat analítico para el administrador
**Qué**: el dueño o gerente pregunta en lenguaje natural y recibe el número con su fuente.
**Ejemplo**: "listame las ventas de los últimos 90 días" → tabla por sucursal, total, comparación
con el período anterior, y link al reporte.
**Valor**: convierte ~100 reportes estáticos en acceso conversacional. Para alguien que no sabe
navegar 100 reportes, es la diferencia entre tener los datos y poder usarlos.
**Esfuerzo**: medio. Depende de la capa de métricas.

### 2. Insights proactivos (el sistema avisa sin que preguntes)
**Qué**: alertas generadas por reglas sobre las mismas métricas.
**Ejemplos**: "las ventas de Devoto bajaron 18% este mes contra el anterior", "1.446 pacientes con
saldo y 312 sin contacto hace más de 90 días", "el insumo X vence en 12 días y hay stock para 30".
**Valor**: es la función que nadie busca y todos agradecen. Bajo esfuerzo porque reusa la capa de
métricas y un cron.
**Esfuerzo**: bajo, una vez que existe la idea 1.

### 3. Dictado clínico → ficha médica
**Qué**: el profesional dicta y el sistema completa los 27 campos del cuestionario de aptitud.
**Valor**: los 94 profesionales son los usuarios de mayor volumen. Ahorra minutos por paciente y
mejora la calidad del registro (hoy se completa a mano y se saltea).
**Esfuerzo**: medio. Requiere revisión humana obligatoria antes de guardar.
**Riesgo**: toca datos de salud → proveedor con retención cero, documentado.

### 4. Reactivación de pacientes
**Qué**: sobre los segmentos existentes, prioriza a quién escribirle y sugiere el mensaje según
historial (tratamiento, última sesión, saldo).
**Valor**: 22.785 pacientes sin contacto efectivo es el activo comercial más grande de la clínica.
**Esfuerzo**: bajo/medio. Reusa segmentos + eventos automáticos + WhatsApp.

### 5. Priorización de cobranza
**Qué**: ordena la lista de deudores por probabilidad de pago y sugiere el canal.
**Valor**: 1.446 pacientes con saldo; hoy se cobra por orden alfabético o por memoria.
**Esfuerzo**: medio. Depende de la capa de métricas.

### 6. Copiloto de recepción
**Qué**: sugiere horarios, detecta sobrecupo, predice ausencias y propone sobreventa controlada.
**Valor**: la recepción es el cuello de botella operativo (234 turnos por día).
**Esfuerzo**: alto. Necesita entender la agenda en detalle (hueco de recon pendiente).

### 7. Análisis de fotos antes/después — ❌ DESCARTADO
**Por qué**: es terreno clínico. Un análisis automatizado de imágenes corporales puede leerse como
diagnóstico o promesa de resultado. El riesgo legal y reputacional supera el valor.
**Si se retoma**: solo como comparación visual asistida para el profesional, nunca como evaluación
ni como insumo de venta al paciente.

---

## Mejoras sin IA que también van en la propuesta

### Arreglar deuda del original
Auditoría de cambios · búsqueda server-side (hoy filtra en el navegador con 24.000 pacientes) ·
roles separados de personas · versionado de precios (quién cambió qué) · unificación de duplicados
automática · app del profesional · WhatsApp oficial.

### Completar lo que falta
Constructor de reportes propio · notificaciones in-app · API y webhooks · facturación ARCA ·
colecciones automáticas · pago online en el portal · firma digital de consentimientos.

---

## Posicionamiento que habilita todo esto

> **"El sistema de estética que te responde y te avisa."**

No "con IA". Que responde. La IA es el medio, no el mensaje.

## Lo que falta investigar antes de comprometer plazos

| Hueco | Impacto |
|---|---|
| Agenda en detalle (día/semana, alta de turno, bloqueos, sobrecupo) | Bloquea la idea 6 y la v1 completa |
| Los ~100 reportes (parámetros y columnas) | Define qué puede responder el chat |
| La acción de convertir presupuesto | Es la regla más crítica del dinero |
| Validaciones y errores | Sin eso no hay casos borde |
| Panel multi-tenant de Freemind | Solo lo ve el proveedor |
| **Precio real que paga Arbet** | Define el techo comercial |
