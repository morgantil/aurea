# Protocolo de prueba para QA

Para una persona **o una IA** que tenga que verificar AUREA. Está escrito para ejecutarse sin
preguntar nada: si algo no se entiende, es un defecto de este documento y hay que reportarlo.

## 1. Preparar el entorno

```bash
pnpm install
docker compose up -d          # base, MinIO y Mailpit
pnpm db:migrate
pnpm db:seed                  # datos de demostración
```

Dos procesos, en terminales separadas:

```bash
pnpm --filter @aurea/api dev  # API en http://127.0.0.1:4000
pnpm --filter @aurea/web dev  # interfaz en http://localhost:3000
```

## 2. Credenciales de prueba

| Quién   | Dato                                   |
| ------- | -------------------------------------- |
| Negocio | `dddddddd-dddd-4ddd-8ddd-dddddddddddd` |
| Usuario | `demo@aurea.local`                     |
| Clave   | `arbet-clinica-2026-ok`                |

Ese negocio trae: tres sucursales (Centro, Norte, Ñandú), la Dra. Sofía Ruiz, turnos del día, una
caja abierta, ventas impagas, una ficha firmada y un insumo de inventario.

**Datos que cambian:** cada corrida de `pnpm e2e` crea un turno en un día futuro, modifica el
teléfono del primer paciente y agrega versiones a la ficha. Si un paso depende de un valor exacto,
verificá primero que no lo haya cambiado una corrida anterior.

## 3. Orden de prueba

1. **Automático primero**: `pnpm e2e`. Son 20 verificaciones. Si esto falla, no sigas probando a
   mano: el problema es de base.
2. **Historias**, una por una, siguiendo `docs/historias/`. Cada historia trae escenarios en
   Gherkin: cada «Entonces» es una verificación.
3. **Exploratorio**: lo que no está en ninguna historia. Es donde aparecen los defectos que nadie
   pensó.

## 4. Qué se considera un defecto

| Tipo              | Ejemplo                                                            |
| ----------------- | ------------------------------------------------------------------ |
| **Producto**      | una acción no hace lo que la historia dice                         |
| **Mensaje**       | el error dice «error» y no explica qué corregir                    |
| **Documentación** | la historia pide algo que la pantalla no puede cumplir, o al revés |
| **Diseño**        | desborde horizontal, texto cortado, contraste insuficiente         |
| **Accesibilidad** | un campo sin etiqueta, un error que no se anuncia, foco perdido    |

Los tres últimos son defectos **aunque la función ande**. Un sistema que funciona y no se entiende
no está terminado.

## 5. Cómo reportar

```markdown
## DEF-### — [título en una línea]

**Severidad**: bloqueante | alta | media | baja
**Dónde**: pantalla y dirección (`#/agenda`)
**Historia**: HU-00X / escenario N (o «sin historia»)

**Pasos**

1. …
2. …

**Esperado**: lo que debería pasar y por qué (cita la historia o la regla)
**Obtenido**: lo que pasó, con el texto exacto del mensaje
**Evidencia**: captura o registro de consola
**¿Se repite?**: sí, siempre / a veces / una vez
```

## 6. Reglas para quien prueba

1. **No arreglar nada.** QA reporta; no cambia código ni datos de demostración.
2. **No inventar requisitos.** Si la historia no dice qué debería pasar, es un defecto de
   documentación: reportalo como tal.
3. **Un defecto, un reporte.** No agrupar cinco cosas en un párrafo.
4. **Verificar el estado vacío.** El camino feliz es el que menos defectos tiene.
5. **Probar el error a propósito**: hora en el pasado, correo mal escrito, campo vacío, doble clic.
6. **Distinguir «no anda» de «no me gusta»**. Lo segundo va como sugerencia, no como defecto.

## 7. Casos que ya se sabe que están abiertos

No los reportes de nuevo; están en `docs/pendientes.md`:

- El enlace del portal se copia a mano: no se envía por correo ni WhatsApp.
- Los mensajes se marcan «enviado» con un adaptador simulado.
- Los límites del plan avisan en pantalla pero no bloquean el alta.
- El consumo de insumos no se dispara solo al marcar un turno como atendido.
- Los listados no tienen paginación.
- La Consola de AUREA (superadmin) todavía no existe.
