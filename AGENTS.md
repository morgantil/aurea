# AGENTS.md — Reglas permanentes del proyecto

> Lo lee **todo agente de IA** al iniciar una sesión, y también las personas.
> Es corto a propósito: si algo no está acá, no se puede dar por sabido.
> **No se modifica sin acuerdo explícito de los responsables del proyecto.**

## Qué es este proyecto

AUREA: plataforma SaaS multi-negocio y multi-sucursal. Núcleo agnóstico del rubro, con packs
por vertical (el primero: estética).

- Verdad funcional: `docs/source/` — análisis funcional, manual de arquitectura y modelo UX.
- Estado actual: `docs/estado.md`.
- Decisiones tomadas: `docs/adr/` (un ADR por decisión).

## Cómo arranca una sesión — en este orden

1. `git pull --rebase`
2. Leer `docs/estado.md`
3. Leer la historia que vas a trabajar (`docs/historias/`)
4. Revisar `docs/pendientes.md`: ahí están las trampas que ya conocemos

Si el repo no está limpio o el pull falla, **detenerse y avisar**. No trabajar sobre un estado
incierto.

## Reglas innegociables

1. **Un cambio, una rama, una historia.** La rama se llama `hu/<id>-<slug>`. Lo que aparezca
   fuera de alcance va a `docs/pendientes.md`, no al código.
2. **No inventar requisitos.** Si falta una definición, se pregunta. Si la respuesta no llega, se
   anota el supuesto en la historia y se sigue.
3. **Pruebas primero.** Se escriben los criterios de aceptación como pruebas, se ven fallar y
   después se implementa.
4. **Verde antes de avanzar.** `pnpm verify` completo, no las pruebas que te convienen.
5. **En el mismo commit**: código + historia actualizada + `estado.md` + `pendientes.md`.
6. **Los `.md` son entregable, no un extra.** Un cambio sin su documentación está incompleto.
7. **Antes del push, `git pull --rebase` otra vez.** Los conflictos se resuelven en tu máquina,
   no en el servidor.
8. **`pendientes.md`, `mejoras.md` y la bitácora son de agregado al final.** Nunca reescribas ni
   reordenes lo que escribió otra persona.
9. **Cada documento tiene un dueño.** Si querés cambiarlo, se propone y se espera.
10. **Secretos jamás en el repo.** Ni en código, ni en tests, ni en documentación. `.env.example`
    sí, `.env` no.
11. **Nada destructivo sin leerlo antes.** Migraciones, `reset`, borrados y fuerza de push: se
    leen, se entienden y recién ahí se ejecutan.
12. **Historia antes que código.** Ninguna funcionalidad se implementa sin su historia escrita y
    aprobada: propósito, actores, escenarios y criterios de aceptación. Si la historia no existe,
    lo que se escribe primero es la historia. Vale también para funcionalidad ya construida: la
    deuda se paga escribiéndola, no declarándola conocida.
13. **Si una regla te impide avanzar, se discute la regla.** No se la saltea en silencio. Una
    excepción no registrada es deuda.

## Buenas prácticas que no se negocian

**Contrato primero.** Los esquemas de validación y los criterios de aceptación se escriben antes
que la implementación. El contrato es la especificación ejecutable.

**La lógica de negocio no vive en la interfaz.** La web solo muestra y envía; toda regla vive en
el dominio y se ejecuta por la API. Si una pantalla necesita calcular algo, ese cálculo es un caso
de uso.

**El dominio no conoce frameworks.** Nada de ORM, HTTP o React en la capa de dominio. Es lo que
permite probar las reglas sin levantar nada y cambiar de infraestructura sin tocar el negocio.

**Una sola puerta por módulo.** Un módulo expone su `index.ts`; nadie importa sus archivos
internos. Si dos módulos necesitan hablarse de otra forma, el diseño está mal.

**Proveedores externos detrás de puertos.** Pagos, facturación fiscal, mensajería y modelos de IA
se usan a través de una interfaz propia. En desarrollo se usan adaptadores simulados; en producción
el real. Nunca al revés.

**Nada de hardcodear configuración de negocio.** País, moneda, condición impositiva y cualquier
valor que dependa de qué negocio o qué país es: se lee de la configuración del negocio
(`app.setting` u otro mecanismo explícito), nunca un literal en el código. Vale incluso cuando hoy
solo exista una opción válida — el valor cambia, el lugar de donde se lee no.

**Medir antes de optimizar.** Ninguna decisión de rendimiento sin un número. Los pasos de prueba
de concepto existen para eso: si no hay medición, no hay conclusión.

**Simplicidad deliberada.** Monolito modular antes que microservicios, una base antes que una por
cliente, una cola sobre la base antes que un broker. La complejidad se paga todos los días; el
beneficio tiene que ser visible.

**Los invariantes se prueban, no se esperan.** Si el dinero tiene que cerrar, hay una prueba que
lo verifica en cada corrida. Lo que no se prueba, se rompe.

## Cómo trabaja un agente

1. **Presentar el plan** antes de escribir código: archivos, tablas, pruebas. Esperar aprobación
   cuando la historia lo indique.
2. **Escribir las pruebas** de aceptación y verlas fallar.
3. **Implementar en bloques chicos**, verificando después de cada uno.
4. **Correr la verificación completa.**
5. **Actualizar la documentación viva**: historia, estado, pendientes, eventos y permisos.
6. **Commit convencional** en español: `feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`.
7. **Informe final** con: qué se hizo, qué se probó, qué se decidió, qué quedó pendiente, qué
   riesgos hay y **cómo probarlo localmente**.

## Definición de terminado

Una historia está terminada cuando:

- Sus criterios de aceptación son pruebas automatizadas y están en verde.
- Tiene pruebas de permiso y de aislamiento si toca datos de negocio.
- Los eventos y permisos nuevos están documentados.
- `estado.md` refleja el avance y `pendientes.md` lo que quedó abierto.
- Otra persona puede probarla siguiendo el informe, sin preguntar nada.

## Lo que nunca se hace

- Cambiar una regla de este archivo para que pase una prueba.
- Editar una migración ya aplicada.
- Ocultar un error en la interfaz en lugar de mostrarlo.
- Pedir datos personales que no sean necesarios.
- Optimizar sin medir, o abstraer sin un segundo caso de uso.
