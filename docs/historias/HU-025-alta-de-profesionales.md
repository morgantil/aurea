# HU-025 — Alta de profesionales

**Módulo**: SCH · **Prioridad**: Must · **Estado**: lista
**Bloquea a**: HU-024 (primeros pasos de un centro nuevo)

## Propósito

Poder dar de alta a un profesional **desde el sistema**. Hoy la tabla existe y se puede listar, pero
no hay ninguna ruta para crear uno: un centro nuevo puede tener tratamientos y aun así **no puede dar
un solo turno**, porque la agenda necesita un profesional al que asignarlo.

## El hueco

Existen `GET /v1/staff/professionals` y la liquidación de comisiones, pero **no hay `POST`**. El único
camino hoy es escribir SQL a mano.

## Contrato propuesto

```http
POST /v1/scheduling/professionals
{ "fullName": "Sofía Ruiz", "branchId": "…" }

201 Created
{ "professionalId": "…", "fullName": "Sofía Ruiz", "branchId": "…", "active": true }
```

Y para corregir o dar de baja:

```http
PATCH /v1/scheduling/professionals/:id
{ "fullName": "Sofía Ruiz Gómez", "active": false }
```

## Escenarios

```gherkin
Escenario: alta mínima
  Cuando completo nombre y sucursal
  Entonces el profesional queda activo en esa sucursal
  Y aparece en la agenda al agendar un turno

Escenario: sin sucursal no se crea
  Cuando no indico sucursal
  Entonces se rechaza con un mensaje que la nombra

Escenario: nombre demasiado corto
  Cuando escribo "S"
  Entonces se rechaza pidiendo nombre y apellido

Escenario: dar de baja
  Dado un profesional activo
  Cuando lo desactivo
  Entonces deja de aparecer para agendar
  Y sus turnos y comisiones anteriores se conservan

Escenario: nombre repetido
  Cuando doy de alta "Sofía Ruiz" y ya existe uno activo con ese nombre en la sucursal
  Entonces se avisa del posible duplicado, igual que con los pacientes
  Y se puede continuar si corresponde
```

## Casos límite

| Caso                                                | Qué debería pasar                                    |
| --------------------------------------------------- | ---------------------------------------------------- |
| Sucursal de otro negocio                            | se rechaza (aislamiento)                             |
| Profesional con turnos futuros, al desactivarlo     | se avisa cuántos turnos quedan asignados             |
| Nombre con acentos                                  | se guarda y se lista tal cual                        |
| Dos profesionales homónimos en sucursales distintas | se permite                                           |
| Profesional desactivado en la agenda                | no aparece para agendar, sí en los turnos históricos |

## Cómo verificar

1. Con un centro nuevo, dar de alta un profesional.
2. Ir a la agenda y comprobar que aparece en el selector.
3. Agendar un turno con él.
4. Desactivarlo y comprobar que ya no se ofrece, pero el turno sigue existiendo.
5. Evidencia: captura del alta y del selector de la agenda.

## Criterios de aceptación

- Un centro sin profesionales no puede dar turnos, y la pantalla lo explica.
- La baja no borra turnos ni comisiones: solo deja de ofrecerlo.
- El nombre repetido **avisa**, no bloquea.

## Fuera de alcance

- Horarios por profesional.
- Especialidades y matrícula.
- Usuario del sistema asociado al profesional (hoy son cosas separadas).
