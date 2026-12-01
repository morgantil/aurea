# HU-030 — Servicios habilitados por profesional

**Módulo**: RRH · **Prioridad**: Must · **Estado**: lista
**Cubre**: RRH-02 (servicios habilitados) del análisis funcional.

## Propósito

Que no se pueda agendar una depilación láser con el profesional que solo hace manicura. Hoy
cualquier profesional puede agendar cualquier servicio: no existe ningún vínculo entre "quién
puede hacer qué".

## El hueco

No hay tabla, ni validación, ni ruta para esto. `createAppointment` acepta cualquier combinación
de `professionalId`/`serviceId` sin mirar si tiene sentido.

## Contrato propuesto

```http
POST /v1/scheduling/professionals/:id/services
{ "serviceId": "…" }
→ 201 { "professionalId": "…", "serviceId": "…" }

DELETE /v1/scheduling/professionals/:id/services/:serviceId
→ 200

GET /v1/scheduling/professionals/:id/services
→ 200 { "services": [ { "serviceId": "…", "name": "…" } ] }
```

## Escenarios

```gherkin
Escenario: profesional sin restricciones declaradas
  Dado un profesional que nunca declaró qué servicios puede hacer
  Cuando se agenda cualquier servicio con él
  Entonces se acepta — la ausencia de configuración no es una restricción sorpresa

Escenario: profesional con servicios habilitados
  Dado un profesional habilitado solo para "Manicura"
  Cuando se agenda "Manicura" con él
  Entonces se acepta

Escenario: servicio no habilitado, sin permiso expreso
  Dado el mismo profesional
  Cuando se agenda "Depilación láser" con él
  Entonces se rechaza y el aviso dice que el servicio no está habilitado

Escenario: servicio no habilitado, con permiso expreso
  Cuando se agenda "Depilación láser" con él y la sesión tiene el permiso de excepción
  Entonces se acepta
```

## Supuestos (regla 2 de `AGENTS.md`)

- **Sin ninguna fila declarada, el profesional puede hacer cualquier servicio** — mismo criterio
  que `HU-027` (sin horario configurado, sin tope de plan sin suscripción): la ausencia de
  configuración nunca es una restricción sorpresa, y además evita romper retroactivamente a todos
  los profesionales que ya existen hoy sin haber declarado nada.
- **Declarar el primer servicio habilitado activa la restricción** para ese profesional en
  adelante — a partir de ahí, solo los servicios declarados se le pueden agendar.
- **Permiso de excepción propio** (`scheduling.service_override`), distinto del sobrecupo de
  `HU-027` (`scheduling.overbook`): uno es sobre el horario, este es sobre la capacidad — son
  conflictos de naturaleza distinta y no tiene sentido que una sesión necesite el mismo permiso
  para las dos cosas.

## Casos límite

| Caso                                           | Qué debería pasar                        |
| ----------------------------------------------- | ----------------------------------------- |
| Habilitar el mismo servicio dos veces            | no falla, queda habilitado una vez        |
| Quitar el único servicio habilitado              | el profesional vuelve a quedar sin restricción |

## Cómo verificar

1. Habilitar un servicio para un profesional.
2. Agendar ese servicio con él: se acepta.
3. Agendar otro servicio con él: se rechaza sin el permiso de excepción.

## Criterios de aceptación

- Un profesional sin servicios declarados acepta cualquier servicio.
- Un profesional con al menos un servicio declarado solo acepta los declarados, salvo permiso
  de excepción.

## Fuera de alcance

- Pantalla propia para gestionar los servicios habilitados (API only).
- RRH-01 (legajo completo) y RRH-08 (baja y desvinculación): historias aparte.
