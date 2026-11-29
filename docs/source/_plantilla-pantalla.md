# Pantalla: <NOMBRE>

| Campo | Valor |
|---|---|
| ID | `<MODULO>-<NN>` (ej: `PAC-03`) |
| Módulo | |
| Ruta observada | |
| Rol que la ve | |
| Fecha de captura | |
| Estado | ⬜ sin documentar · 🟡 parcial · ✅ completa |

## Propósito

Una o dos frases: para qué existe esta pantalla en el trabajo real de la clínica.

## Elementos

| # | Elemento | Tipo | Obligatorio | Validación observada | Notas |
|---|---|---|---|---|---|
| 1 | | texto / fecha / select / check / archivo | sí / no | | |

## Acciones

| # | Acción | A dónde lleva / qué hace | Confirmación | Permiso requerido |
|---|---|---|---|---|
| 1 | | | | |

## Estados

- **Vacío**: qué muestra cuando no hay datos.
- **Carga**: qué pasa mientras espera.
- **Error**: mensajes observados, textuales.
- **Éxito**: mensaje o comportamiento posterior.

## Casos borde observados

Anotar solo los que se vieron o se probaron, no los que se suponen.

- [ ] Campo duplicado (ej: mismo DNI)
- [ ] Fecha inválida o futura
- [ ] Campo opcional vacío
- [ ] Acción repetida (doble clic)
- [ ] Otro: ______

## Requests que dispara

| Método | Endpoint | Payload (campos) | Respuesta (forma) | Cuándo |
|---|---|---|---|---|
| | | | | |

> Guardar el HAR o JSON crudo en `../evidencia/`.

## Datos que muestra

Entidades visibles y campos. Solo **estructura**: nunca valores reales de pacientes.

## Evidencia

- Captura: `../capturas/<modulo>-<pantalla>.png`
- Request: `../evidencia/<archivo>.json`

## Dudas abiertas

- [ ] ______
