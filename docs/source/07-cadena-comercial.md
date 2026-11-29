# Fase 4 — Cadena comercial → clínica → caja

| Campo | Valor |
|---|---|
| Fecha | 2026-10-24 |
| Fuente | Presupuesto **#570** (paciente 6343), estado **CONVERTIDO**, 22/08/2024 |
| Método | Lectura de un registro **existente**. Sin escrituras |
| Capturas | `capturas/flujos/quote-view.png` |

## La cadena completa, en una sola pantalla

Al abrir un presupuesto convertido (`quote&screen=view`) se ven **cuatro tablas encadenadas**:

```
PRESUPUESTO (ítems)  →  TRATAMIENTOS generados  →  MOVIMIENTOS de cuenta  →  SESIONES
```

Eso es el corazón del producto. Todo lo demás cuelga de acá.

## Estados del presupuesto (observados)

| Estado | Significado | Evidencia |
|---|---|---|
| `PENDIENTE` | creado, sin convertir | #55497, #569 antes |
| `CONVERTIDO` | se convirtió en tratamientos comprados | #570, #569 |
| `ANULADO` | anulado, irreversible | #55497 tras anular |

Clase CSS asociada: `quote-pending` · `quote-success` · `quote-secondary`. Es decir: **verde =
convertido**. "Convertido" es el hito comercial, no "vendido" ni "aprobado".

## Cabecera del presupuesto

| Campo | Ejemplo observado |
|---|---|
| Fecha y hora de emisión | 22/08/2024 10:13 |
| ID | #570 |
| Nombre | Hifu |
| Estado | CONVERTIDO |
| **Asesor** | Roth Carli, Carla |
| **Derivador** | Roth Carli, Carla |
| **Sucursal** | Devoto |
| **Operador** | Hernandez, Iara |
| **Fecha de venta** | 22/08/2024 19:09 |
| **Operador de venta** | Hernandez, Iara |

> Hay **dos pares de personas**: Asesor/Derivador (comercial) y Operador/Operador de venta
> (quien cargó y quien cerró). Y **fecha de emisión ≠ fecha de venta** (acá 10:13 vs 19:09): el
> presupuesto puede vivir horas o meses antes de convertirse.

## Tabla 1 — Ítems del presupuesto

| Concepto | Cantidad | Valor |
|---|---|---|
| HIFU 14D Pantalón de Montar | 1 | $43.500,00 |
| HIFU 14D Glúteos | 1 | $45.500,00 |
| HIFU 14D Subglúteos | 1 | $47.500,00 |
| **Subtotal** | | **$136.500,00** |
| **Promo exilis + hifu de regalo** | | **-$94.000,00** |
| **Total** | | **$42.000,00** |

**Descubrimiento contable importante**: el descuento **no es un porcentaje sobre el total**.
Es una **línea de ítem negativa** con concepto propio ("Promo exilis + hifu de regalo"). Eso
permite descuentos con nombre comercial, auditables y por ítem.

Cada ítem = **procedimiento + zona anatómica + cantidad + valor**. La zona va en el nombre porque
el precio depende de la zona (`HIFU 14D Glúteos` ≠ `HIFU 14D Subglúteos`).

## Tabla 2 — Tratamientos generados al convertir

| ID | Tratamiento | Sesiones | Valor |
|---|---|---|---|
| #2181 | HIFU 14D Pantalón de Montar | 1 | $13.384,62 |
| #2182 | HIFU 14D Glúteos | 1 | $14.000,00 |
| #2183 | HIFU 14D Subglúteos | 1 | $14.615,38 |

**Regla de negocio crítica**: el total con descuento ($42.000) se **prorratea
proporcionalmente** entre los tratamientos. Verificación:

```
13.384,62 + 14.000,00 + 14.615,38 = 42.000,00
```

Proporción: 43.500 / 136.500 × 42.000 = 13.384,62 ✓

Sin esta regla, la caja no cierra y las comisiones por tratamiento salen mal.

## Tabla 3 — Movimientos de cuenta (libro mayor)

| ID | Concepto | Fecha | Tipo | Importe |
|---|---|---|---|---|
| 4410 | #2183 HIFU 14D | 22/08/2024 | **CRÉDITO** | -$14.615,38 |
| 4409 | #2182 HIFU 14D | 22/08/2024 | CRÉDITO | -$14.000,00 |
| 4408 | #2181 HIFU 14D | 22/08/2024 | CRÉDITO | -$13.384,62 |
| 4388 | #2183 HIFU 14D | 22/08/2024 | **DÉBITO** | $14.615,38 |
| 4387 | #2182 HIFU 14D | 22/08/2024 | DÉBITO | $14.000,00 |

Estado final: **Saldo -$0,00** (saldado).

> Modelo de partida doble: **DÉBITO = cargo** (deuda del paciente), **CRÉDITO = pago**. Cada
> tratamiento genera su par. El signo negativo en crédito es la convención de este sistema.
>
> El saldo se calcula por **movimiento**, no por estado: es un libro mayor real, no un campo
> "pagado sí/no".

## Tabla 4 — Sesiones generadas

| ID | Fecha | Tratamiento | Profesional | Tipo |
|---|---|---|---|---|
| 1929 | **31/12/1969** | HIFU 14D Subglúteos | Carla, Roth Carli | Tratamiento |
| 1963 | **31/12/1969** | HIFU 14D Pantalón de Montar | Matias, Acevedo | Tratamiento |
| 1962 | **31/12/1969** | HIFU 14D Glúteos | Carla, Roth Carli | Tratamiento |

### Defecto del original que NO vamos a copiar

`31/12/1969` es el **epoch cero** (timestamp 0). Son sesiones pendientes con la fecha nunca
inicializada, mostrada en crudo. Un sistema serio debe mostrar `—` o la fecha prevista, no una
fecha de 1969.

Además, el profesional cambia por sesión (Carla / Matias): **la sesión tiene profesional propio**,
distinto del que vendió.

## Escala real del negocio (del segmento de bases)

Datos de la clínica al 24/10/2026, útiles para dimensionar el producto:

| Segmento | Cantidad |
|---|---:|
| Mujeres | 23.051 |
| Hombres | 870 |
| Turnos de hoy | 234 |
| Turnos próximos 7 días | 1.799 |
| Presupuestos cerrados | 1.885 |
| Presupuestos pendientes | 676 |
| Clientes con saldo | 1.446 |
| Clientes sin tratamientos en ejecución | 2.966 |
| Sin contacto efectivo | 22.785 |
| VIP | 16 |
| Cumpleaños del día | 34 |
| Altas del día | 20 |

> **~24.000 pacientes** y **234 turnos por día**. Cualquier decisión técnica (base de datos, colas,
> índices) se dimensiona con esto, no con un ejemplo de juguete.

## Implicancias para nuestro producto

| Aprendizaje | Consecuencia |
|---|---|
| Descuento como línea negativa | El modelo de ítems debe permitir valores negativos y concepto libre |
| Prorrateo del descuento | Regla de negocio obligatoria al convertir presupuesto |
| Partida doble (débito/crédito) | La caja se modela como libro mayor, no como campo "pagado" |
| Dos pares de personas (asesor/derivador, operador/operador de venta) | Comisiones y trazabilidad con cuatro roles por operación |
| Fecha de emisión ≠ fecha de venta | La conversión es un evento con fecha propia |
| Zona anatómica en el nombre del ítem | El precio depende de procedimiento + zona |
| Sesión con profesional propio | Recurso asignable por sesión, no por venta |

## Pendiente

- [ ] Cómo se **convierte** un presupuesto (la acción exacta) — probablemente escritura, queda
      para experimento autorizado
- [ ] Estados intermedios: ¿existe aceptado/rechazado además de convertido?
- [ ] Protocolos: cómo se insertan como presupuesto cerrado
- [ ] Puntos de fidelización: origen y consumo
