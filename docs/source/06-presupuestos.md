# Fase 4 — Presupuestos (`quote`) y el límite de la lectura

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Método | Navegación `GET` + lectura de DOM. **Incluye una escritura involuntaria** (ver abajo) |
| Estado | 🟡 Parcial — ciclo de vida y campos capturados; items y protocolos pendientes |

## Advertencia de método (leer antes que nada)

Abrir `do.php?controller=quote&action=new&client=<id>` **no renderiza un formulario vacío:
inserta el registro y después lo muestra**. Se creó el presupuesto **#55497** (vacío, $0,00,
PENDIENTE). Se anuló después, con autorización, porque **el sistema no ofrece "Eliminar": solo
"Anular"**, que es irreversible.

Regla derivada (**D6**): en este sistema, los endpoints `action=new` / `create` / `add` son
escrituras, no vistas. No se navegan.

**Consecuencia para el recon**: los flujos se documentan **abriendo registros existentes**, no
creando nuevos. El sistema ya tiene presupuestos, tratamientos y sesiones reales; alcanza con
observarlos.

## Ciclo de vida observado

```
PENDIENTE ──(Anular)──> ANULADO        [irreversible, no hay borrado]
    │
    └──(ítems, pagos)──> … estados no observados aún
```

Estados vistos: `PENDIENTE`, `ANULADO`. La clase CSS cambia (`quote-pending` → `quote-secondary`).

## Acciones por presupuesto

La tarjeta es un **acordeón** (`button.quote-summary`) que al desplegarse muestra:

| Acción | Ruta | Tipo |
|---|---|---|
| **Ver** | `...&quote_id=<id>&screen=view&back=list&tab=5` | lectura |
| **Editar** | `...&quote_id=<id>&screen=edit&back=list` | vista editable |
| **E-Mail** | `...&quote_id=<id>&action=send_by_mail` | ⚠️ **envía** |
| **Imprimir** | `...&quote_id=<id>&action=print` | genera documento |
| **Seguimiento** | `controller=client&client=<id>&quote_id=<id>&screen=following&tab=15` | deriva a la pestaña Seguimiento con el presupuesto como contexto |
| **Duplicar** | `...&quote_id=<id>&action=duplicate` | ⚠️ **crea** |
| **Anular** | `...&quote_id=<id>&action=…` (confirm JS) | ⚠️ **irreversible** |

> El "Seguimiento" del presupuesto **no es un campo**: es la pestaña de seguimiento del paciente
> filtrada por `quote_id`. El seguimiento se modela como eventos asociados a entidades, no como
> un estado del presupuesto.

## Datos que muestra la tarjeta

`#ID` · Fecha y hora · **Vendedor** · Estado · **Neto** · "Sin ítems cargados" · **Total** ·
**Saldo** · Operador · **Último seguimiento** ("Sin seguimientos")

> Hay cuatro conceptos económicos distintos: **Neto**, **Total**, **Saldo** y **Descuento**.
> No son sinónimos: Neto es antes de modificadores, Total es el final, Saldo es lo que falta pagar.

## Campos del alta (capturados antes de anular)

| Campo | Tipo | Obligatorio |
|---|---|---|
| `presupuesto_nombre` | texto | no |
| `id_personal_asesor` | select | **sí** |
| `id_personal_derivador` | select | no |
| `comentarios` | textarea | no |
| `discount_description` | texto | no |
| `modifier_type` | select | no |
| `discount_value` | número (%) | no |

- **`id_personal_asesor` obligatorio**: todo presupuesto tiene vendedor asignado.
- **`id_personal_derivador`**: confirma el "derivador" que aparecía en el módulo comercial.
  Un presupuesto puede derivarse a otra persona, que probablemente cobra comisión.
- **Descuento con tipo de modificador**: no es un porcentaje suelto, hay una tabla de
  modificadores (descuento, recargo, promoción) con descripción libre.

## Entidades del dominio presupuesto

| Entidad | Evidencia |
|---|---|
| Presupuesto | tarjeta con ID, estado, totales |
| Ítem de presupuesto | "Sin ítems cargados" |
| Protocolo | botón **Nuevo protocolo** → `controller=protocol&screen=client` |
| Seguimiento | último seguimiento + pestaña dedicada |
| Modificador | `modifier_type` + `discount_value` |
| Asesora / Derivador | selects de personal |

Los **protocolos** (57 en admin, con `Desde`/`Hasta`/`Items`/`Valor`) son **paquetes cerrados**
que se insertan como presupuesto no editable. Es la vía rápida de venta: el paquete ya tiene
precio y vigencia.

## Higiene del incidente

| Qué | Estado |
|---|---|
| Presupuesto #55497 | **ANULADO** (era PENDIENTE, $0,00, sin ítems) |
| Emails enviados | ninguno — `Presupuesto pendiente` estaba inactivo |
| Registro en bitácora | `AVANCES.md`, entrada de incidente |
| Regla nueva | D6 en `PLAN-ACCION.md` |

## Pendiente

- [ ] Contenido de un presupuesto **con ítems** (abrir uno existente, no crear)
- [ ] `screen=view` de un presupuesto completo (impresión, totales)
- [ ] `controller=protocol&screen=client`: asignar protocolo (vista)
- [ ] Cómo se pasa de presupuesto a **tratamiento comprado**
- [ ] Estados posteriores a PENDIENTE (¿APROBADO? ¿VENDIDO?)
