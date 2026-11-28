# HU-020 — Ingreso al sistema y panel

**Módulo**: IAM · **Prioridad**: Must · **Pantalla**: raíz y `#/panel`

## Propósito

Que quien tiene permiso entre al negocio correcto y vea de inmediato en qué situación está: qué
facturó, cuántos turnos hay hoy y cuánto le deben.

## Escenarios

```gherkin
Escenario: ingreso con credenciales válidas
  Cuando ingreso con negocio, correo y clave correctos
  Entonces llego al panel
  Y veo la sucursal activa

Escenario: clave incorrecta
  Cuando ingreso con una clave equivocada
  Entonces el error es el mismo que con un usuario inexistente
  Y no se revela si el correo existe

Escenario: el panel muestra la situación del negocio
  Entonces veo facturación del mes con su variación
  Y los turnos de hoy
  Y la deuda pendiente
  Y los atendidos del mes

Escenario: elegir sucursal
  Cuando cambio la sucursal activa
  Entonces los turnos del panel pasan a ser los de esa sucursal

Escenario: cerrar sesión
  Cuando toco "Salir"
  Entonces vuelvo al ingreso y no puedo volver atrás a una pantalla interna
```

## Casos límite

| Caso                   | Qué debería pasar                            |
| ---------------------- | -------------------------------------------- |
| Negocio inexistente    | error sin revelar si existe                  |
| Usuario inactivo       | no entra y se explica que está deshabilitado |
| Sesión vencida         | vuelve al ingreso, no una pantalla vacía     |
| Recarga del panel      | mantiene la sucursal elegida                 |
| Negocio sin sucursales | lo dice y no deja operar                     |

## Cómo verificar

1. Abrir `http://localhost:3000` y entrar con las credenciales de demostración.
2. Comprobar los cuatro indicadores contra los datos reales.
3. Tocar «Salir» y verificar que no se vuelve con el botón atrás.
4. Evidencia: captura del panel.

## Criterios de aceptación

- El error de ingreso no distingue entre usuario inexistente y clave incorrecta.
- Ningún indicador del panel es un valor fijo: todos salen de datos.
- `pnpm e2e` cubre el ingreso y el panel.
