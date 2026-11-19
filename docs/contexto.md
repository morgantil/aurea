# Contexto del producto

> Lo que hay que saber antes de tocar código. Cambia poco; si cambia seguido, está mal escrito.

## Qué es

**AUREA** es una plataforma SaaS para gestionar negocios de servicios que trabajan con turnos,
sesiones y paquetes prepagos. El primer vertical es **estética**, con todo lo que eso implica:
historia clínica, consentimientos, fotos antes y después, y profesionales que atienden sobre
equipamiento.

El núcleo es agnóstico del rubro. La estética es un **pack** encima, no el centro.

## Para quién

Clínicas y centros de 2 a 6 sucursales, con recepción, profesionales, asesoras comerciales y un
dueño que quiere ver números. **No** competimos por el consultorio de un profesional solo.

## Qué problema resuelve

Tres cosas que hoy viven separadas en la mayoría de estos negocios:

1. **La atención** — turnos, ficha, sesiones, sala de espera.
2. **El dinero** — presupuesto, descuentos, cuenta corriente, caja.
3. **Las decisiones** — rentabilidad, retención, alertas.

Y una cuarta transversal: **todo queda auditado**.

## De dónde sale

De un relevamiento exhaustivo de un sistema en uso real (SIAP, de Freemind) sobre una clínica de
4 sucursales, 24.000 pacientes y 157 usuarios. Ese sistema funciona, pero arrastra deuda: no tiene
auditoría, filtra en el navegador, no versiona precios y usa una API de WhatsApp no oficial.

**No lo clonamos: replicamos el comportamiento y lo corregimos.** No se copia código, marca,
textos ni assets.

## Las cinco decisiones que sostienen todo

1. **Paridad funcional primero**, diferenciación después.
2. **El dinero es inmutable**: se corrige con reversas, no se edita.
3. **Aislamiento triple**: negocio → sucursal → cartera.
4. **La IA asiste y orquesta; el sistema calcula.**
5. **Modularidad por facturación**: núcleo + módulos, no un producto único.

## Cómo se gana dinero

Suscripción mensual con **núcleo incluido y módulos facturados aparte**, más una cuota de envíos.
El hosting va incluido en el precio.

## Restricciones

- Mercado: Argentina. Facturación fiscal (ARCA) y pagos por Mercado Pago.
- Datos de salud: régimen legal agravado.
- Equipo chico: dos personas y agentes de IA.
- Todo se construye y se prueba **local** antes de ir a la nube.
