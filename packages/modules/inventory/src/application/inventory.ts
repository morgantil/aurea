/**
 * Casos de uso de inventario.
 *
 * Regla de implementación: las funciones que se llaman entre sí comparten la **misma transacción**.
 * Abrir una anidada sobre la misma fila bloqueada produce un auto-bloqueo, no un error claro.
 */
import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  type AdjustmentInput,
  applyAdjustment,
  assertAdjustmentInput,
  type CurrencyCode,
  createEvent,
  DomainError,
  type RoundingMode,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import {
  adjustTo,
  applyMovement,
  assertConsumption,
  assertExpiredConsumptionReason,
  assertLot,
  assertProduct,
  assertProductActive,
  assertSupplier,
  fromScaled,
  isLotExpired,
  isLowStock,
  isProductAvailableInBranch,
  lotStatus,
  type MovementKind,
  stockValue,
  toScaled,
} from "../domain/inventory.ts";

export interface InventoryContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createProduct(
  context: InventoryContext,
  input: {
    code: string;
    name: string;
    unit?: string;
    costMinor?: bigint;
    priceMinor?: bigint;
    minStock?: number;
    trackStock?: boolean;
    categoryId?: string;
    supplier?: string;
    storageConditions?: string;
  },
): Promise<{ productId: string }> {
  assertProduct({
    code: input.code,
    name: input.name,
    costMinor: input.costMinor ?? 0n,
    priceMinor: input.priceMinor ?? 0n,
  });

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO inventory.product
         (tenant_id, id, code, name, unit, cost_minor, price_minor, min_stock, track_stock,
          category_id, supplier, storage_conditions, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        context.tenantId,
        id,
        input.code,
        input.name.trim(),
        input.unit ?? "unit",
        input.costMinor ?? 0n,
        input.priceMinor ?? 0n,
        input.minStock ?? 0,
        input.trackStock ?? true,
        input.categoryId ?? null,
        input.supplier ?? null,
        input.storageConditions ?? null,
        context.userId ?? null,
      ],
    );
    return { productId: id };
  });
}

/**
 * Lista de productos. Con `branchId` real (no un filtro de stock), además filtra disponibilidad
 * (CAT-02): un producto con sucursales declaradas en `inventory.product_branch` que no incluyen
 * esta sucursal no aparece — mismo criterio que `catalog.listServices` (HU-103).
 */
export async function listProducts(context: InventoryContext, branchId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, code, name, unit, cost_minor, price_minor, min_stock, track_stock, active,
              category_id, supplier, storage_conditions
         FROM inventory.product WHERE active ORDER BY name`,
    );

    if (!branchId) {
      return rows.map((row: { cost_minor: string; price_minor: string; min_stock: string }) => ({
        ...row,
        costMinor: String(row.cost_minor),
        priceMinor: String(row.price_minor),
        minStock: Number(row.min_stock),
      }));
    }

    const { rows: disponibilidad } = await tx.query(
      "SELECT product_id, branch_id FROM inventory.product_branch",
    );
    const sucursalesPorProducto = new Map<string, string[]>();
    for (const fila of disponibilidad) {
      const lista = sucursalesPorProducto.get(fila.product_id) ?? [];
      lista.push(fila.branch_id);
      sucursalesPorProducto.set(fila.product_id, lista);
    }

    return rows
      .filter((row: { id: string }) =>
        isProductAvailableInBranch(sucursalesPorProducto.get(row.id) ?? [], branchId),
      )
      .map((row: { cost_minor: string; price_minor: string; min_stock: string }) => ({
        ...row,
        costMinor: String(row.cost_minor),
        priceMinor: String(row.price_minor),
        minStock: Number(row.min_stock),
      }));
  });
}

/** Desactiva un insumo (INV-01): a partir de ahí, `moveInTx` le bloquea entradas y salidas. */
export async function deactivateProduct(
  context: InventoryContext,
  productId: string,
): Promise<{ productId: string; active: false }> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE inventory.product SET active = false, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [productId, context.userId ?? null],
    );
  });
  return { productId, active: false };
}

export async function activateProduct(
  context: InventoryContext,
  productId: string,
): Promise<{ productId: string; active: true }> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "UPDATE inventory.product SET active = true, updated_at = now(), updated_by = $2, version = version + 1 WHERE id = $1",
      [productId, context.userId ?? null],
    );
  });
  return { productId, active: true };
}

export async function enableProductBranch(
  context: InventoryContext,
  input: { productId: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO inventory.product_branch (tenant_id, product_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, product_id, branch_id) DO NOTHING`,
      [context.tenantId, input.productId, input.branchId, context.userId ?? null],
    );
  });
}

export async function disableProductBranch(
  context: InventoryContext,
  input: { productId: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "DELETE FROM inventory.product_branch WHERE product_id = $1 AND branch_id = $2",
      [input.productId, input.branchId],
    );
  });
}

export async function listProductBranches(
  context: InventoryContext,
  productId: string,
): Promise<string[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT branch_id FROM inventory.product_branch WHERE product_id = $1 ORDER BY branch_id",
      [productId],
    );
    return rows.map((row: { branch_id: string }) => row.branch_id);
  });
}

interface MoveInput {
  branchId: string;
  productId: string;
  kind: MovementKind;
  quantityScaled: number;
  reason?: string;
  reference?: string;
  allowNegative?: boolean;
  lotId?: string;
  /** Un ajuste por conteo se asienta como `in`/`out` pero no es "comprar" ni "consumir" (INV-01). */
  skipActiveCheck?: boolean;
}

/** Movimiento dentro de una transacción ya abierta. */
async function moveInTx(
  tx: Tx,
  context: InventoryContext,
  input: MoveInput,
): Promise<{ quantity: string; movementId: string }> {
  if (!Number.isInteger(input.quantityScaled) || input.quantityScaled <= 0) {
    throw new DomainError("VALIDATION_FAILED", "la cantidad debe ser positiva");
  }

  // INV-01: un insumo inactivo no se puede consumir (`out`) ni comprar (`in`) — un ajuste o una
  // transferencia sí siguen permitidos, el requisito solo nombra esos dos casos.
  if (!input.skipActiveCheck && (input.kind === "in" || input.kind === "out")) {
    const producto = await tx.query("SELECT active FROM inventory.product WHERE id = $1", [
      input.productId,
    ]);
    assertProductActive(producto.rows[0]?.active ?? true);
  }

  const actual = await tx.query(
    `SELECT id, quantity FROM inventory.stock
      WHERE branch_id = $1 AND product_id = $2 FOR UPDATE`,
    [input.branchId, input.productId],
  );

  const saldoActual = actual.rows[0] ? Math.round(Number(actual.rows[0].quantity) * 1000) : 0;
  const nuevo = applyMovement(
    saldoActual,
    { kind: input.kind, quantityScaled: input.quantityScaled },
    { ...(input.allowNegative !== undefined ? { allowNegative: input.allowNegative } : {}) },
  );

  if (actual.rows[0]) {
    await tx.query(
      "UPDATE inventory.stock SET quantity = $2, updated_at = now(), version = version + 1 WHERE id = $1",
      [actual.rows[0].id, fromScaled(nuevo)],
    );
  } else {
    await tx.query(
      `INSERT INTO inventory.stock (tenant_id, branch_id, product_id, quantity, created_by)
       VALUES ($1,$2,$3,$4,$5)`,
      [
        context.tenantId,
        input.branchId,
        input.productId,
        fromScaled(nuevo),
        context.userId ?? null,
      ],
    );
  }

  const movementId = uuidv7();
  await tx.query(
    `INSERT INTO inventory.movement
       (tenant_id, id, branch_id, product_id, kind, quantity, reason, reference, lot_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      context.tenantId,
      movementId,
      input.branchId,
      input.productId,
      input.kind,
      fromScaled(input.quantityScaled),
      input.reason ?? null,
      input.reference ?? null,
      input.lotId ?? null,
      context.userId ?? null,
    ],
  );

  await publishEvent(
    tx,
    createEvent({
      type: "inventory.stock.moved",
      tenantId: context.tenantId,
      payload: {
        movementId,
        productId: input.productId,
        branchId: input.branchId,
        kind: input.kind,
        quantity: fromScaled(input.quantityScaled),
        resulting: fromScaled(nuevo),
      },
    }),
  );

  return { quantity: fromScaled(nuevo), movementId };
}

/** Registra un movimiento y actualiza el saldo. */
export async function moveStock(
  context: InventoryContext,
  input: Omit<MoveInput, "quantityScaled"> & { quantity: number | string },
): Promise<{ quantity: string; movementId: string }> {
  const escalado = Math.round(Number(input.quantity) * 1000);
  if (!Number.isFinite(escalado) || escalado === 0) {
    throw new DomainError("VALIDATION_FAILED", "la cantidad debe ser distinta de cero");
  }

  return withTenantTx(context, async (tx) =>
    moveInTx(tx, context, {
      branchId: input.branchId,
      productId: input.productId,
      kind: input.kind,
      quantityScaled: Math.abs(escalado),
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.reference ? { reference: input.reference } : {}),
      ...(input.allowNegative !== undefined ? { allowNegative: input.allowNegative } : {}),
    }),
  );
}

/** Ajuste por conteo: deja el stock en el valor contado y registra la diferencia. */
export async function adjustStock(
  context: InventoryContext,
  input: { branchId: string; productId: string; counted: number; reason: string },
) {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "un ajuste de inventario necesita motivo");
  }

  return withTenantTx(context, async (tx) => {
    const actual = await tx.query(
      "SELECT quantity FROM inventory.stock WHERE branch_id = $1 AND product_id = $2 FOR UPDATE",
      [input.branchId, input.productId],
    );
    const saldoActual = actual.rows[0] ? Math.round(Number(actual.rows[0].quantity) * 1000) : 0;
    const conteo = Math.round(input.counted * 1000);
    const ajuste = adjustTo(saldoActual, conteo);

    if (!ajuste) {
      return { quantity: fromScaled(saldoActual), adjusted: false };
    }

    const resultado = await moveInTx(tx, context, {
      branchId: input.branchId,
      productId: input.productId,
      kind: ajuste.direction,
      quantityScaled: ajuste.quantityScaled,
      reason: input.reason,
      reference: "conteo físico",
      skipActiveCheck: true,
    });

    return { quantity: resultado.quantity, adjusted: true };
  });
}

/**
 * Ingreso de stock por lote, con su propio vencimiento (INV-05). Además de crear el lote, registra
 * el movimiento de entrada de siempre — el saldo general de `inventory.stock` sigue siendo la
 * suma de todo, con o sin lote.
 */
export async function receiveLot(
  context: InventoryContext,
  input: {
    branchId: string;
    productId: string;
    code: string;
    quantity: number;
    expiresAt: string;
    noticeDays?: number;
    /** Datos de compra (INV-07/HU-132): opcionales, para no romper el flujo viejo de HU-126. */
    supplierId?: string;
    unitCostMinor?: bigint;
    invoiceNumber?: string;
  },
): Promise<{ lotId: string; quantity: string }> {
  const quantityScaled = toScaled(input.quantity);
  assertLot({ code: input.code, expiresAt: input.expiresAt, quantityScaled });
  if (input.unitCostMinor !== undefined && input.unitCostMinor < 0n) {
    throw new DomainError("VALIDATION_FAILED", "el precio unitario no puede ser negativo");
  }

  return withTenantTx(context, async (tx) => {
    const lotId = uuidv7();
    await tx.query(
      `INSERT INTO inventory.lot
         (tenant_id, id, branch_id, product_id, code, received_qty, remaining_qty, expires_at,
          notice_days, supplier_id, unit_cost_minor, invoice_number, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12)`,
      [
        context.tenantId,
        lotId,
        input.branchId,
        input.productId,
        input.code.trim(),
        fromScaled(quantityScaled),
        input.expiresAt,
        input.noticeDays ?? 30,
        input.supplierId ?? null,
        input.unitCostMinor ?? null,
        input.invoiceNumber ?? null,
        context.userId ?? null,
      ],
    );

    const movimiento = await moveInTx(tx, context, {
      branchId: input.branchId,
      productId: input.productId,
      kind: "in",
      quantityScaled,
      reason: "ingreso por lote",
      reference: input.code.trim(),
      lotId,
    });

    return { lotId, quantity: movimiento.quantity };
  });
}

/** Lotes de un producto, con su estado según el aviso previo configurable de cada uno. */
export async function listLots(context: InventoryContext, productId: string, branchId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, branch_id, code, received_qty, remaining_qty, expires_at::text AS expires_at,
              notice_days
         FROM inventory.lot
        WHERE product_id = $1 AND ($2::uuid IS NULL OR branch_id = $2::uuid)
        ORDER BY expires_at ASC`,
      [productId, branchId ?? null],
    );
    return rows.map(
      (row: {
        id: string;
        branch_id: string;
        code: string;
        received_qty: string;
        remaining_qty: string;
        expires_at: string;
        notice_days: number;
      }) => ({
        lotId: row.id,
        branchId: row.branch_id,
        code: row.code,
        receivedQty: row.received_qty,
        remainingQty: row.remaining_qty,
        expiresAt: row.expires_at,
        noticeDays: row.notice_days,
        status: lotStatus(row.expires_at, row.notice_days),
      }),
    );
  });
}

/**
 * Consume stock de un lote puntual (INV-05). Un lote vencido no se puede consumir sin
 * `allowExpired` y un motivo explícito — la autorización queda registrada en el propio movimiento,
 * que es inmutable.
 */
export async function consumeLot(
  context: InventoryContext,
  input: {
    lotId: string;
    quantity: number;
    reason?: string;
    allowExpired?: boolean;
    expiredReason?: string;
  },
): Promise<{ quantity: string; movementId: string; wasExpired: boolean }> {
  const quantityScaled = toScaled(input.quantity);
  assertConsumption(quantityScaled);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT branch_id, product_id, remaining_qty, expires_at::text AS expires_at
         FROM inventory.lot WHERE id = $1 FOR UPDATE`,
      [input.lotId],
    );
    const lote = rows[0] as
      | { branch_id: string; product_id: string; remaining_qty: string; expires_at: string }
      | undefined;
    if (!lote) throw new DomainError("NOT_FOUND", "el lote no existe", { lotId: input.lotId });

    const vencido = isLotExpired(lote.expires_at);
    if (vencido && !input.allowExpired) {
      throw new DomainError(
        "PRECONDITION_FAILED",
        "el lote está vencido, necesita autorización explícita",
        { lotId: input.lotId, expiresAt: lote.expires_at, conflict: true },
      );
    }
    if (vencido) assertExpiredConsumptionReason(input.expiredReason);

    const remaining = toScaled(lote.remaining_qty);
    if (remaining < quantityScaled) {
      throw new DomainError("PRECONDITION_FAILED", "el lote no tiene saldo suficiente", {
        disponible: lote.remaining_qty,
        solicitado: input.quantity,
      });
    }

    await tx.query(
      "UPDATE inventory.lot SET remaining_qty = $2, updated_at = now(), version = version + 1 WHERE id = $1",
      [input.lotId, fromScaled(remaining - quantityScaled)],
    );

    const movimiento = await moveInTx(tx, context, {
      branchId: lote.branch_id,
      productId: lote.product_id,
      kind: "out",
      quantityScaled,
      reason: vencido
        ? `consumo autorizado sobre lote vencido: ${input.expiredReason}`
        : (input.reason ?? "consumo de lote"),
      reference: input.lotId,
      lotId: input.lotId,
    });

    return {
      quantity: movimiento.quantity,
      movementId: movimiento.movementId,
      wasExpired: vencido,
    };
  });
}

/** Define qué consume un tratamiento. */
export async function setConsumption(
  context: InventoryContext,
  input: { serviceId: string; productId: string; quantity: number },
) {
  const escalado = Math.round(input.quantity * 1000);
  assertConsumption(escalado);

  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO inventory.service_consumption (tenant_id, service_id, product_id, quantity, created_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (tenant_id, service_id, product_id)
       DO UPDATE SET quantity = EXCLUDED.quantity, updated_at = now(),
                     version = inventory.service_consumption.version + 1`,
      [
        context.tenantId,
        input.serviceId,
        input.productId,
        fromScaled(escalado),
        context.userId ?? null,
      ],
    );
    return { serviceId: input.serviceId, productId: input.productId };
  });
}

/**
 * Descuenta el consumo de un turno.
 * Si un insumo no alcanza, se informa y se sigue: no se puede impedir atender a un paciente porque
 * falta una crema.
 *
 * Idempotente por (tenant, turno): desde que el trabajador la puede disparar sola al marcar
 * "attended" (HU-055), además de la ruta manual de siempre, hace falta que llamarla dos veces
 * para el mismo turno no descuente stock dos veces.
 */
export async function consumeForAppointment(context: InventoryContext, appointmentId: string) {
  return withTenantTx(context, async (tx) => {
    const yaConsumido = await tx.query(
      "SELECT 1 FROM inventory.movement WHERE tenant_id = $1 AND kind = 'out' AND reference = $2 LIMIT 1",
      [context.tenantId, appointmentId],
    );
    if (yaConsumido.rows[0]) {
      return { appointmentId, applied: [], missing: [], alreadyConsumed: true as const };
    }

    const turno = await tx.query(
      "SELECT service_id, branch_id FROM scheduling.appointment WHERE id = $1",
      [appointmentId],
    );
    const fila = turno.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });

    const consumos = await tx.query(
      "SELECT product_id, quantity FROM inventory.service_consumption WHERE service_id = $1",
      [fila.service_id],
    );

    const aplicados: { productId: string; quantity: string }[] = [];
    const faltantes: { productId: string; reason: string }[] = [];

    for (const consumo of consumos.rows) {
      // un insumo inactivo se trata igual que stock insuficiente (INV-01): se informa y se
      // sigue, nunca se interrumpe la atención del paciente por esto.
      const producto = await tx.query("SELECT active FROM inventory.product WHERE id = $1", [
        consumo.product_id,
      ]);
      if (producto.rows[0] && !producto.rows[0].active) {
        faltantes.push({
          productId: consumo.product_id,
          reason: "el insumo está inactivo",
        });
        continue;
      }

      const stock = await tx.query(
        "SELECT quantity FROM inventory.stock WHERE branch_id = $1 AND product_id = $2 FOR UPDATE",
        [fila.branch_id, consumo.product_id],
      );
      const saldo = stock.rows[0] ? Math.round(Number(stock.rows[0].quantity) * 1000) : 0;
      const necesario = Math.round(Number(consumo.quantity) * 1000);

      if (saldo < necesario) {
        faltantes.push({
          productId: consumo.product_id,
          reason: `stock insuficiente: hay ${fromScaled(saldo)} y se necesitan ${fromScaled(necesario)}`,
        });
        continue;
      }

      const movimiento = await moveInTx(tx, context, {
        branchId: fila.branch_id,
        productId: consumo.product_id,
        kind: "out",
        quantityScaled: necesario,
        reason: "consumo de tratamiento",
        reference: appointmentId,
      });
      aplicados.push({ productId: consumo.product_id, quantity: movimiento.quantity });
    }

    return {
      appointmentId,
      applied: aplicados,
      missing: faltantes,
      alreadyConsumed: false as const,
    };
  });
}

/** Stock por sucursal con valor a costo y aviso de mínimo. */
export async function stockByBranch(context: InventoryContext, branchId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.id, p.code, p.name, p.unit, p.cost_minor, p.min_stock,
              COALESCE(s.quantity, 0) AS quantity
         FROM inventory.product p
         LEFT JOIN inventory.stock s ON s.product_id = p.id AND s.branch_id = $1
        WHERE p.active AND p.track_stock
        ORDER BY p.name`,
      [branchId],
    );

    return rows.map(
      (row: {
        id: string;
        code: string;
        name: string;
        unit: string;
        cost_minor: string;
        min_stock: string;
        quantity: string;
      }) => {
        const escalado = Math.round(Number(row.quantity) * 1000);
        const minimo = Math.round(Number(row.min_stock) * 1000);
        return {
          productId: row.id,
          code: row.code,
          name: row.name,
          unit: row.unit,
          quantity: fromScaled(escalado),
          minStock: fromScaled(minimo),
          lowStock: isLowStock(escalado, minimo),
          valueMinor: stockValue(BigInt(row.cost_minor), escalado).toString(),
        };
      },
    );
  });
}

/** Movimientos de un producto, para auditar diferencias. */
export async function movements(context: InventoryContext, productId: string, branchId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, branch_id, kind, quantity, reason, reference, created_at
         FROM inventory.movement
        WHERE product_id = $1 AND ($2::uuid IS NULL OR branch_id = $2::uuid)
        ORDER BY created_at DESC LIMIT 100`,
      [productId, branchId ?? null],
    );
    return rows;
  });
}

// ---------------------------------------------------------------- actualización masiva (CAT-06)

export interface ProductPriceUpdateFilters {
  categoryId?: string;
}

interface AffectedProductPrice {
  productId: string;
  productName: string;
  categoryName: string | null;
  priceMinor: bigint;
}

async function affectedProductPrices(
  tx: Tx,
  filters: ProductPriceUpdateFilters,
): Promise<AffectedProductPrice[]> {
  const { rows } = await tx.query(
    `SELECT p.id, p.name, c.name AS category_name, p.price_minor
       FROM inventory.product p
       LEFT JOIN catalog.category c ON c.id = p.category_id
      WHERE p.active AND ($1::uuid IS NULL OR p.category_id = $1)
      ORDER BY p.name`,
    [filters.categoryId ?? null],
  );
  return rows.map(
    (row: { id: string; name: string; category_name: string | null; price_minor: string }) => ({
      productId: row.id,
      productName: row.name,
      categoryName: row.category_name,
      priceMinor: BigInt(row.price_minor),
    }),
  );
}

export interface ProductPriceUpdateRow {
  productId: string;
  productName: string;
  categoryName: string | null;
  currentAmountMinor: string;
  newAmountMinor: string;
}

export interface ProductPriceUpdatePreview {
  rows: ProductPriceUpdateRow[];
  totalCurrentMinor: string;
  totalNewMinor: string;
}

/**
 * Vista previa de un ajuste masivo de precios de venta de productos (CAT-06): no escribe nada.
 * `currency` es la moneda del negocio (`monedaDelTenant`, `HU-127`): `inventory.product` no
 * guarda moneda propia, su precio está siempre en la moneda del tenant.
 */
export async function previewProductPriceUpdate(
  context: InventoryContext,
  filters: ProductPriceUpdateFilters,
  adjustment: AdjustmentInput,
  rounding: RoundingMode,
  currency: CurrencyCode,
): Promise<ProductPriceUpdatePreview> {
  assertAdjustmentInput(adjustment);
  return withTenantTx(context, async (tx) => {
    const afectados = await affectedProductPrices(tx, filters);
    let totalActual = 0n;
    let totalNuevo = 0n;
    const rows = afectados.map((fila) => {
      const nuevo = applyAdjustment(fila.priceMinor, adjustment, rounding, currency);
      totalActual += fila.priceMinor;
      totalNuevo += nuevo;
      return {
        productId: fila.productId,
        productName: fila.productName,
        categoryName: fila.categoryName,
        currentAmountMinor: fila.priceMinor.toString(),
        newAmountMinor: nuevo.toString(),
      };
    });
    return {
      rows,
      totalCurrentMinor: totalActual.toString(),
      totalNewMinor: totalNuevo.toString(),
    };
  });
}

/**
 * Aplica un ajuste masivo al precio de venta de productos (CAT-06): sin historial de precio de
 * producto (a diferencia de los servicios), es un `UPDATE` directo sobre el precio vigente.
 */
export async function applyProductPriceUpdate(
  context: InventoryContext,
  filters: ProductPriceUpdateFilters,
  adjustment: AdjustmentInput,
  rounding: RoundingMode,
  currency: CurrencyCode,
): Promise<{ updated: number }> {
  assertAdjustmentInput(adjustment);

  return withTenantTx(context, async (tx) => {
    const afectados = await affectedProductPrices(tx, filters);

    for (const fila of afectados) {
      const nuevo = applyAdjustment(fila.priceMinor, adjustment, rounding, currency);
      await tx.query("UPDATE inventory.product SET price_minor = $2 WHERE id = $1", [
        fila.productId,
        nuevo,
      ]);
    }

    if (afectados.length > 0) {
      const ajusteSerializable =
        adjustment.kind === "fixed"
          ? { kind: adjustment.kind, amountMinor: adjustment.amountMinor.toString() }
          : adjustment;
      await publishEvent(
        tx,
        createEvent({
          type: "inventory.product.price.bulk-updated",
          tenantId: context.tenantId,
          payload: { count: afectados.length, filters, adjustment: ajusteSerializable, rounding },
        }),
      );
    }

    return { updated: afectados.length };
  });
}

// ------------------------------------------------------------ proveedores y compras (HU-132)

export async function createSupplier(
  context: InventoryContext,
  input: {
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    contact?: string;
    condition?: string;
  },
): Promise<{ supplierId: string }> {
  assertSupplier({ name: input.name });

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO inventory.supplier
         (tenant_id, id, name, address, phone, email, contact, condition, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.address ?? null,
        input.phone ?? null,
        input.email ?? null,
        input.contact ?? null,
        input.condition ?? null,
        context.userId ?? null,
      ],
    );
    return { supplierId: id };
  });
}

export async function listSuppliers(context: InventoryContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, address, phone, email, contact, condition
         FROM inventory.supplier WHERE active ORDER BY name`,
    );
    return rows.map((row: { id: string; name: string }) => ({
      supplierId: row.id,
      name: row.name,
    }));
  });
}

/**
 * Valorizado de stock por lote (INV-08, relevado contra el reporte homónimo de SIAP): cada lote
 * con saldo se valúa a su propio costo unitario, no a un promedio ponderado — SIAP no calcula
 * ninguno. Un lote sin costo cargado (flujo viejo de `receiveLot`, sin datos de compra) no entra:
 * no se puede valuar lo que no tiene precio.
 */
export async function stockValuation(context: InventoryContext, branchId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT l.id AS lot_id, l.branch_id, p.id AS product_id, p.name AS product_name,
              s.id AS supplier_id, s.name AS supplier_name,
              l.unit_cost_minor, l.remaining_qty
         FROM inventory.lot l
         JOIN inventory.product p ON p.id = l.product_id
         LEFT JOIN inventory.supplier s ON s.id = l.supplier_id
        WHERE l.remaining_qty > 0
          AND l.unit_cost_minor IS NOT NULL
          AND ($1::uuid IS NULL OR l.branch_id = $1::uuid)
        ORDER BY p.name`,
      [branchId ?? null],
    );

    let totalMinor = 0n;
    const valuedRows = rows.map(
      (row: {
        lot_id: string;
        branch_id: string;
        product_id: string;
        product_name: string;
        supplier_id: string | null;
        supplier_name: string | null;
        unit_cost_minor: string;
        remaining_qty: string;
      }) => {
        const unitCostMinor = BigInt(row.unit_cost_minor);
        const remainingScaled = Math.round(Number(row.remaining_qty) * 1000);
        const valuedMinor = stockValue(unitCostMinor, remainingScaled);
        totalMinor += valuedMinor;
        return {
          lotId: row.lot_id,
          branchId: row.branch_id,
          productId: row.product_id,
          productName: row.product_name,
          supplierId: row.supplier_id,
          supplierName: row.supplier_name,
          unitCostMinor: unitCostMinor.toString(),
          remainingQty: row.remaining_qty,
          valuedMinor: valuedMinor.toString(),
        };
      },
    );

    return { rows: valuedRows, totalMinor: totalMinor.toString() };
  });
}
