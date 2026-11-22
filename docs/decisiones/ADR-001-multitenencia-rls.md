# ADR-001 · Multi-tenencia con base compartida y RLS forzada

**Estado**: aceptado · Noviembre 2026
**Decisores**: Pablo Rizzo, ARBET

## Contexto

La plataforma debe atender entre 100 y 1.000 negocios, cada uno con sus sucursales, usuarios y
datos de pacientes. El aislamiento entre negocios es el requisito de seguridad más importante del
producto: una fuga cruzada no es un bug, es el final del negocio.

## Alternativas evaluadas

| Alternativa                               | Por qué se descartó                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Una base por negocio                      | 1.000 bases significan 1.000 migraciones, respaldos y monitoreos. Inmanejable con equipo chico                              |
| Un esquema por negocio                    | mejor que una base por negocio, pero escala mal y complica las migraciones                                                  |
| Base compartida con filtro en el código   | un `WHERE` olvidado expone datos de otra clínica. Es el error que se comete una vez y no se repite porque ya no hay empresa |
| **Base compartida con `tenant_id` + RLS** | el motor aplica el filtro aunque el código lo olvide                                                                        |

## Decisión

Base única compartida. Toda tabla de negocio lleva `tenant_id` con clave primaria compuesta
`(tenant_id, id)` y RLS **habilitada y forzada**. La aplicación conecta con un rol que no es dueño
de las tablas y no tiene `BYPASSRLS`. El contexto se declara por transacción con
`SET LOCAL app.tenant_id`, y `withTenantTx()` es la única forma de abrir una.

Se deja abierta la posibilidad de mover un negocio grande a un esquema propio sin cambiar el código.

## Consecuencias

**Se gana**: una sola migración, un solo respaldo, aislamiento garantizado por el motor, y pruebas
de aislamiento que se ejecutan en cada corrida.

**Se pierde**: el costo de RLS en cada consulta. Se mide con PgBouncer en modo transacción antes de
asumir que es aceptable.

**Obligaciones**: `check-rls` en CI; `test:isolation` con acceso cruzado por tabla; ninguna consulta
fuera de `withTenantTx`.
