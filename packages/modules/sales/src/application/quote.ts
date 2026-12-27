/**
 * Casos de uso de ventas.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import {
  type CurrencyCode,
  createEvent,
  DomainError,
  format,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import { enqueueMessage } from "@aurea/module-comms";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  ensureAccount,
  patientAccountCode,
  postJournal,
  REVENUE_CODE,
} from "@aurea/module-finance";
import {
  assertCanAuthorize,
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  assertNotSelfAuthorized,
  assertOrigin,
  buildSaleLines,
  exceedsDiscountCap,
  type QuoteLine,
  type QuoteStatus,
  quoteTotal,
} from "../domain/quote.ts";

const DEFAULT_DISCOUNT_CAP_PERCENT = 10;

export interface SalesContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createQuote(
  context: SalesContext,
  input: {
    branchId: string;
    patientId: string;
    validUntil?: string;
    notes?: string;
    advisorId?: string;
    origin?: string;
  },
  restrictToOwner?: string,
): Promise<{ quoteId: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  assertOrigin(input.origin);
  return withTenantTx(context, async (tx) => {
    const quoteId = uuidv7();
    await tx.query(
      `INSERT INTO sales.quote
         (tenant_id, id, branch_id, patient_id, valid_until, notes, advisor_id, origin, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        context.tenantId,
        quoteId,
        input.branchId,
        input.patientId,
        input.validUntil ?? null,
        input.notes ?? null,
        input.advisorId ?? null,
        input.origin ?? null,
        context.userId ?? null,
      ],
    );
    return { quoteId };
  });
}

/**
 * Tope de descuento vigente para este usuario (VTA-04): el más alto entre los roles que tiene
 * con un tope propio configurado; sin ninguno, el del negocio (o el valor por defecto, si tampoco
 * se configuró ese). "Más alto gana" porque un usuario tiene la unión de lo que le dan sus
 * roles, nunca la intersección — mismo criterio que la resolución de permisos del proyecto.
 */
async function discountCapPercent(tx: Tx, tenantId: TenantId, userId?: UserId): Promise<number> {
  if (userId) {
    const { rows: porRol } = await tx.query(
      `SELECT max(c.cap_percent) AS cap
         FROM iam.role_assignment ra
         JOIN sales.discount_cap_role c ON c.role_id = ra.role_id
        WHERE ra.user_id = $1`,
      [userId],
    );
    if (porRol[0]?.cap !== null && porRol[0]?.cap !== undefined) {
      return Number(porRol[0].cap);
    }
  }
  const { rows } = await tx.query(
    "SELECT cap_percent FROM sales.discount_policy WHERE tenant_id = $1",
    [tenantId],
  );
  return rows[0] ? Number(rows[0].cap_percent) : DEFAULT_DISCOUNT_CAP_PERCENT;
}

/** Tope de descuento de un rol (VTA-04). */
export async function setDiscountCapForRole(
  context: SalesContext,
  input: { roleId: string; capPercent: number },
): Promise<{ roleId: string; capPercent: number }> {
  if (!(input.capPercent >= 0 && input.capPercent <= 100)) {
    throw new DomainError("VALIDATION_FAILED", "el tope debe estar entre 0 y 100");
  }
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO sales.discount_cap_role (tenant_id, role_id, cap_percent, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (tenant_id, role_id) DO UPDATE
         SET cap_percent = $3, updated_by = $4, updated_at = now(),
             version = sales.discount_cap_role.version + 1`,
      [context.tenantId, input.roleId, input.capPercent, context.userId ?? null],
    );
    return { roleId: input.roleId, capPercent: input.capPercent };
  });
}

export async function getDiscountCapForRole(
  context: SalesContext,
  roleId: string,
): Promise<{ roleId: string; capPercent: number | null }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT cap_percent FROM sales.discount_cap_role WHERE role_id = $1",
      [roleId],
    );
    return { roleId, capPercent: rows[0] ? Number(rows[0].cap_percent) : null };
  });
}

/** Configura el tope de descuento del negocio (VTA-03/CA-03). */
export async function setDiscountCap(
  context: SalesContext,
  capPercent: number,
): Promise<{ capPercent: number }> {
  if (!(capPercent >= 0 && capPercent <= 100)) {
    throw new DomainError("VALIDATION_FAILED", "el tope debe estar entre 0 y 100");
  }
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO sales.discount_policy (tenant_id, cap_percent, created_by, updated_by)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT (tenant_id) DO UPDATE
         SET cap_percent = $2, updated_by = $3, updated_at = now(),
             version = sales.discount_policy.version + 1`,
      [context.tenantId, capPercent, context.userId ?? null],
    );
    return { capPercent };
  });
}

export async function getDiscountCap(context: SalesContext): Promise<{ capPercent: number }> {
  return withTenantTx(context, async (tx) => ({
    capPercent: await discountCapPercent(tx, context.tenantId),
  }));
}

export async function addQuoteLine(
  context: SalesContext,
  quoteId: string,
  input: {
    kind: QuoteLine["kind"];
    description: string;
    quantity: number;
    unitMinor: bigint;
    serviceId?: string;
    reason?: string;
  },
  options: { hasOverride?: boolean } = {},
  restrictToOwner?: string,
): Promise<{ lineId: string; totalMinor: string; status: QuoteStatus }> {
  const totalMinor =
    input.kind === "discount"
      ? -input.unitMinor * BigInt(input.quantity)
      : input.unitMinor * BigInt(input.quantity);

  assertLine(input.kind, {
    quantity: input.quantity,
    totalMinor,
    ...(input.reason ? { reason: input.reason } : {}),
    description: input.description,
  });

  return withTenantTx(context, async (tx) => {
    const estado = await tx.query("SELECT status, patient_id FROM sales.quote WHERE id = $1", [
      quoteId,
    ]);
    const fila = estado.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
    await assertPatientInCartera(context, fila.patient_id, restrictToOwner);
    if (fila.status !== "draft" && fila.status !== "sent") {
      throw new DomainError("PRECONDITION_FAILED", "el presupuesto ya no admite cambios", {
        status: fila.status,
      });
    }

    const lineId = uuidv7();
    await tx.query(
      `INSERT INTO sales.quote_line
         (tenant_id, id, quote_id, kind, service_id, description, quantity, unit_minor, total_minor, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        context.tenantId,
        lineId,
        quoteId,
        input.kind,
        input.serviceId ?? null,
        input.description,
        input.quantity,
        input.unitMinor,
        totalMinor,
        input.reason ?? null,
        context.userId ?? null,
      ],
    );

    let status = fila.status as QuoteStatus;
    // CA-03: sin el permiso de excepción, un descuento sobre el tope deja el presupuesto
    // pendiente de autorización en vez de guardarse sin más.
    if (input.kind === "discount" && !options.hasOverride) {
      const { rows: lineasActuales } = await tx.query(
        "SELECT kind, total_minor FROM sales.quote_line WHERE quote_id = $1",
        [quoteId],
      );
      const lines = lineasActuales.map((row: { kind: QuoteLine["kind"]; total_minor: string }) => ({
        id: "",
        kind: row.kind,
        description: "",
        quantity: 1,
        unitMinor: 0n,
        totalMinor: BigInt(row.total_minor),
      }));
      const cap = await discountCapPercent(tx, context.tenantId, context.userId);
      if (exceedsDiscountCap(lines, cap)) {
        await tx.query(
          `UPDATE sales.quote
              SET status = 'pending_authorization', discount_requested_by = $2,
                  updated_at = now(), version = version + 1
            WHERE id = $1`,
          [quoteId, context.userId ?? null],
        );
        status = "pending_authorization";
      }
    }

    return { lineId, totalMinor: totalMinor.toString(), status };
  });
}

/**
 * Autoriza un presupuesto pendiente por descuento sobre el tope. Lo deja en `draft` de nuevo —
 * convertible, igual que cualquier otro — no en un estado "autorizado" aparte: lo único distinto
 * de un borrador común ya quedó dicho en el evento.
 */
export async function authorizeQuote(
  context: SalesContext,
  quoteId: string,
): Promise<{ quoteId: string; status: "draft" }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT status, discount_requested_by FROM sales.quote WHERE id = $1 FOR UPDATE",
      [quoteId],
    );
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
    assertCanAuthorize(fila.status as QuoteStatus);
    assertNotSelfAuthorized(fila.discount_requested_by, context.userId);

    await tx.query(
      "UPDATE sales.quote SET status = 'draft', updated_at = now(), version = version + 1 WHERE id = $1",
      [quoteId],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "sales.quote.authorized",
        tenantId: context.tenantId,
        payload: { quoteId },
      }),
    );
    await record(tx, context, {
      action: "sales.quote.authorized",
      entityType: "sales.quote",
      entityId: quoteId,
      detail: {
        before: { status: fila.status, requestedBy: fila.discount_requested_by },
        after: { status: "draft", authorizedBy: context.userId ?? null },
      },
    });
    return { quoteId, status: "draft" as const };
  });
}

export async function getQuote(context: SalesContext, quoteId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, branch_id, patient_id, status, currency, valid_until::text AS valid_until, notes FROM sales.quote WHERE id = $1",
      [quoteId],
    );
    const quote = rows[0];
    if (!quote) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });

    const { rows: lineas } = await tx.query(
      `SELECT id, kind, service_id, description, quantity, unit_minor, total_minor, reason
         FROM sales.quote_line WHERE quote_id = $1 ORDER BY sort_order, created_at`,
      [quoteId],
    );

    const lines: QuoteLine[] = lineas.map(
      (row: {
        id: string;
        kind: QuoteLine["kind"];
        description: string;
        quantity: number;
        unit_minor: string;
        total_minor: string;
        reason: string | null;
      }) => ({
        id: row.id,
        kind: row.kind,
        description: row.description,
        quantity: row.quantity,
        unitMinor: BigInt(row.unit_minor),
        totalMinor: BigInt(row.total_minor),
        reason: row.reason,
      }),
    );

    // los importes viajan como texto: JSON no serializa BigInt
    return {
      ...quote,
      lines: lineas.map((row: Record<string, unknown>) => ({
        ...row,
        unitMinor: String(row.unit_minor),
        totalMinor: String(row.total_minor),
      })),
      totalMinor: quoteTotal(lines).toString(),
    };
  });
}

/**
 * Duplica un presupuesto (VTA-12, relevado en vivo contra SIAP: el botón "Duplicar" está
 * disponible tanto en el listado por cliente como en el detalle, incluso si ya fue convertido).
 *
 * La copia es siempre un borrador nuevo: mismo cliente, sucursal, asesor, origen y líneas, pero
 * sin `validUntil` (un presupuesto vencido no debería duplicarse con la misma fecha vencida) ni
 * ningún estado de autorización pendiente.
 */
export async function duplicateQuote(
  context: SalesContext,
  quoteId: string,
  restrictToOwner?: string,
): Promise<{ quoteId: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT branch_id, patient_id, notes, advisor_id, origin FROM sales.quote WHERE id = $1",
      [quoteId],
    );
    const original = rows[0];
    if (!original) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
    await assertPatientInCartera(context, original.patient_id, restrictToOwner);

    const { rows: lineas } = await tx.query(
      "SELECT kind, service_id, description, quantity, unit_minor, total_minor, reason FROM sales.quote_line WHERE quote_id = $1 ORDER BY sort_order, created_at",
      [quoteId],
    );

    const nuevoId = uuidv7();
    await tx.query(
      `INSERT INTO sales.quote
         (tenant_id, id, branch_id, patient_id, notes, advisor_id, origin, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        context.tenantId,
        nuevoId,
        original.branch_id,
        original.patient_id,
        original.notes,
        original.advisor_id,
        original.origin,
        context.userId ?? null,
      ],
    );
    for (const linea of lineas) {
      await tx.query(
        `INSERT INTO sales.quote_line
           (tenant_id, id, quote_id, kind, service_id, description, quantity, unit_minor, total_minor, reason, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          context.tenantId,
          uuidv7(),
          nuevoId,
          linea.kind,
          linea.service_id,
          linea.description,
          linea.quantity,
          linea.unit_minor,
          linea.total_minor,
          linea.reason,
          context.userId ?? null,
        ],
      );
    }

    return { quoteId: nuevoId };
  });
}

/**
 * Envía el presupuesto por correo al cliente (VTA-13, relevado en vivo contra SIAP: el botón
 * "E-Mail" existe tanto en el listado por cliente como en el detalle).
 *
 * Es un mensaje transaccional (igual que un recordatorio de turno): el cliente pidió el
 * presupuesto, así que no requiere el consentimiento de marketing — `enqueueMessage` ya resuelve
 * esa regla (`COM-01`/`CLI-06`) y el destino (correo del cliente) por sí solo.
 */
export async function sendQuoteByEmail(
  context: SalesContext,
  quoteId: string,
  restrictToOwner?: string,
): Promise<{ messageId: string; status: string; reason?: string | undefined }> {
  const presupuesto = await getQuote(context, quoteId);
  await assertPatientInCartera(context, presupuesto.patient_id as string, restrictToOwner);

  const moneda = presupuesto.currency as CurrencyCode;
  const lineasTexto = (
    presupuesto.lines as { description: string; quantity: number; totalMinor: string }[]
  )
    .map(
      (linea) =>
        `- ${linea.description} x${linea.quantity}: ${format({ amount: BigInt(linea.totalMinor), currency: moneda })}`,
    )
    .join("\n");
  const total = format({ amount: BigInt(presupuesto.totalMinor), currency: moneda });

  const body = `Te enviamos el detalle de tu presupuesto:\n\n${lineasTexto}\n\nTotal: ${total}`;

  return enqueueMessage(
    context,
    {
      patientId: presupuesto.patient_id as string,
      channel: "email",
      kind: "transactional",
      subject: "Tu presupuesto",
      body,
    },
    restrictToOwner,
  );
}

/**
 * Convierte el presupuesto en venta.
 *
 * Una sola transacción: se valida, se marca el presupuesto como convertido, se crean la venta y sus
 * líneas con el importe prorrateado, y se emite el evento. Si algo falla, no queda nada a medias.
 */
export async function convertQuote(
  context: SalesContext,
  quoteId: string,
  restrictToOwner?: string,
): Promise<{ saleId: string; totalMinor: string; lines: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, branch_id, patient_id, status, valid_until::text AS valid_until,
              advisor_id, origin
         FROM sales.quote WHERE id = $1 FOR UPDATE`,
      [quoteId],
    );
    const quote = rows[0];
    if (!quote) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
    await assertPatientInCartera(context, quote.patient_id, restrictToOwner);
    assertCanConvert(quote.status as QuoteStatus, quote.valid_until);

    const { rows: lineas } = await tx.query(
      "SELECT id, kind, service_id, description, quantity, unit_minor, total_minor, reason FROM sales.quote_line WHERE quote_id = $1 ORDER BY sort_order, created_at",
      [quoteId],
    );
    const lines: QuoteLine[] = lineas.map(
      (row: {
        id: string;
        kind: QuoteLine["kind"];
        description: string;
        quantity: number;
        unit_minor: string;
        total_minor: string;
        reason: string | null;
      }) => ({
        id: row.id,
        kind: row.kind,
        description: row.description,
        quantity: row.quantity,
        unitMinor: BigInt(row.unit_minor),
        totalMinor: BigInt(row.total_minor),
        reason: row.reason,
      }),
    );

    assertDiscountWithinSubtotal(lines);
    const total = quoteTotal(lines);
    const saleLines = buildSaleLines(lines, total);

    const saleId = uuidv7();
    await tx.query(
      `INSERT INTO sales.sale
         (tenant_id, id, branch_id, patient_id, quote_id, total_minor, advisor_id, origin, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        saleId,
        quote.branch_id,
        quote.patient_id,
        quoteId,
        total,
        quote.advisor_id,
        quote.origin,
        context.userId ?? null,
      ],
    );

    for (const linea of saleLines) {
      await tx.query(
        `INSERT INTO sales.sale_line
           (tenant_id, id, sale_id, quote_line_id, kind, service_id, description, quantity, unit_minor, total_minor, created_by)
         SELECT $1, $2, $3, $4, $5, service_id, $6, $7, $8, $9, $10
           FROM sales.quote_line WHERE id = $4`,
        [
          context.tenantId,
          uuidv7(),
          saleId,
          linea.quoteLineId,
          linea.kind,
          linea.description,
          linea.quantity,
          linea.unitMinor,
          linea.assignedMinor,
          context.userId ?? null,
        ],
      );
    }

    await tx.query(
      "UPDATE sales.quote SET status = 'converted', updated_at = now(), version = version + 1 WHERE id = $1",
      [quoteId],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "sales.sale.created",
        tenantId: context.tenantId,
        payload: {
          saleId,
          quoteId,
          patientId: quote.patient_id,
          branchId: quote.branch_id,
          totalMinor: total.toString(),
        },
      }),
    );

    return { saleId, totalMinor: total.toString(), lines: saleLines.length };
  });
}

/** Anula una venta. El asiento de reversa en finanzas lo hace el consumidor del evento. */
export async function cancelSale(
  context: SalesContext,
  saleId: string,
  reason: string,
  restrictToOwner?: string,
): Promise<{ saleId: string; status: "cancelled" }> {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "anular una venta necesita un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT status, total_minor, patient_id FROM sales.sale WHERE id = $1",
      [saleId],
    );
    const venta = rows[0];
    if (!venta) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });
    await assertPatientInCartera(context, venta.patient_id, restrictToOwner);
    if (venta.status === "cancelled") return { saleId, status: "cancelled" as const };

    await tx.query(
      "UPDATE sales.sale SET status = 'cancelled', updated_at = now(), version = version + 1 WHERE id = $1",
      [saleId],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "sales.sale.cancelled",
        tenantId: context.tenantId,
        payload: { saleId, reason, totalMinor: String(venta.total_minor) },
      }),
    );

    return { saleId, status: "cancelled" as const };
  });
}

/**
 * Devolución total o parcial de una venta (VTA-11): la venta original (`sales.sale`/`sale_line`)
 * nunca se toca — queda un registro aparte (`sales.sale_return`) y un asiento compensatorio en la
 * cuenta corriente del cliente (crédito, reverso exacto del débito de `chargeForSale`). Varias
 * devoluciones parciales pueden acumularse sobre la misma venta; ninguna puede hacer que lo
 * devuelto supere el total de la venta.
 */
export async function returnSale(
  context: SalesContext,
  saleId: string,
  input: { amountMinor: bigint; reason: string },
  restrictToOwner?: string,
): Promise<{ returnId: string; totalReturnedMinor: string }> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "una devolución necesita un motivo");
  }
  if (input.amountMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el importe a devolver debe ser mayor que cero");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT patient_id, total_minor, currency, status FROM sales.sale WHERE id = $1 FOR UPDATE",
      [saleId],
    );
    const venta = rows[0];
    if (!venta) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });
    await assertPatientInCartera(context, venta.patient_id, restrictToOwner);
    if (venta.status === "cancelled") {
      throw new DomainError("CONFLICT", "la venta ya está anulada", { saleId });
    }

    const { rows: previasRows } = await tx.query(
      "SELECT COALESCE(sum(total_minor), 0) AS total FROM sales.sale_return WHERE sale_id = $1",
      [saleId],
    );
    const yaDevuelto = BigInt(previasRows[0].total);
    const disponible = BigInt(venta.total_minor) - yaDevuelto;
    if (input.amountMinor > disponible) {
      throw new DomainError(
        "CONFLICT",
        "el importe a devolver supera lo que queda disponible de la venta",
        { saleId, disponibleMinor: disponible.toString() },
      );
    }

    const returnId = uuidv7();
    await tx.query(
      `INSERT INTO sales.sale_return (tenant_id, id, sale_id, total_minor, reason, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [context.tenantId, returnId, saleId, input.amountMinor, input.reason, context.userId ?? null],
    );

    const paciente = await ensureAccount(tx, context.tenantId, {
      kind: "patient",
      code: patientAccountCode(venta.patient_id as string, venta.currency as string),
      patientId: venta.patient_id as string,
      currency: venta.currency as string,
    });
    const ingresos = await ensureAccount(tx, context.tenantId, {
      kind: "revenue",
      code: REVENUE_CODE,
      currency: venta.currency as string,
    });
    await postJournal(tx, context.tenantId, {
      kind: "sale_return",
      sourceType: "sale_return",
      sourceId: returnId,
      currency: venta.currency as string,
      memo: `Devolución: ${input.reason}`,
      idempotencyKey: `sale_return:${returnId}`,
      lines: [
        { accountId: ingresos, debitMinor: input.amountMinor, creditMinor: 0n },
        { accountId: paciente, debitMinor: 0n, creditMinor: input.amountMinor },
      ],
    });

    await publishEvent(
      tx,
      createEvent({
        type: "sales.sale.returned",
        tenantId: context.tenantId,
        payload: {
          saleId,
          returnId,
          amountMinor: input.amountMinor.toString(),
          reason: input.reason,
        },
      }),
    );
    await record(tx, context, {
      action: "sales.sale.returned",
      entityType: "sales.sale",
      entityId: saleId,
      detail: {
        after: { returnId, amountMinor: input.amountMinor.toString(), reason: input.reason },
      },
    });

    return { returnId, totalReturnedMinor: (yaDevuelto + input.amountMinor).toString() };
  });
}

/** Devoluciones registradas de una venta. */
export async function listSaleReturns(context: SalesContext, saleId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, total_minor, reason, created_at FROM sales.sale_return
        WHERE sale_id = $1 ORDER BY created_at DESC`,
      [saleId],
    );
    return rows.map((row: Record<string, unknown>) => ({
      ...row,
      total_minor: String(row.total_minor),
    }));
  });
}

/** Ventas de un cliente, con el total de cada una. */
export async function salesForPatient(context: SalesContext, patientId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, status, total_minor, currency, converted_at
         FROM sales.sale WHERE patient_id = $1 ORDER BY converted_at DESC LIMIT 50`,
      [patientId],
    );
    return rows;
  });
}

export interface DocumentListFilter {
  status?: string;
  from?: string;
  to?: string;
  branchId?: string;
  advisorId?: string;
  patientId?: string;
  limit?: number;
}

/**
 * Arma el `WHERE` común a presupuestos y ventas (VTA-14): cada filtro es opcional y, con alcance
 * de cartera, se suma el cruce contra `crm.patient.owner_user_id` — un listado general no puede
 * mostrar documentos de clientes que no son del usuario.
 */
function buildDocumentWhere(
  filter: DocumentListFilter,
  dateColumn: string,
  restrictToOwner?: string,
  tabla = "",
): { where: string; params: unknown[] } {
  const condiciones: string[] = [];
  const params: unknown[] = [];
  let n = 0;
  const agregar = (sql: string, valor: unknown) => {
    n += 1;
    condiciones.push(sql.replace("$N", `$${n}`));
    params.push(valor);
  };

  if (filter.status) agregar(`${tabla}status = $N`, filter.status);
  if (filter.from) agregar(`${dateColumn} >= $N`, filter.from);
  if (filter.to) agregar(`${dateColumn} < ($N::date + 1)`, filter.to);
  if (filter.branchId) agregar(`${tabla}branch_id = $N`, filter.branchId);
  if (filter.advisorId) agregar(`${tabla}advisor_id = $N`, filter.advisorId);
  if (filter.patientId) agregar(`${tabla}patient_id = $N`, filter.patientId);
  if (restrictToOwner) {
    agregar(
      `${tabla}patient_id IN (SELECT id FROM crm.patient WHERE owner_user_id = $N)`,
      restrictToOwner,
    );
  }

  return {
    where: condiciones.length > 0 ? `WHERE ${condiciones.join(" AND ")}` : "",
    params,
  };
}

/**
 * Listado general de presupuestos con filtros por estado, fecha, sucursal, asesor y cliente
 * (VTA-14). El total (`totalMinor`) suma **todos** los documentos que cumplen el filtro, no solo
 * los de la página devuelta — así el total mostrado siempre coincide con lo filtrado, se vea o
 * no la página completa.
 */
export async function listQuotes(
  context: SalesContext,
  filter: DocumentListFilter,
  restrictToOwner?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { where, params } = buildDocumentWhere(
      filter,
      "quote.created_at",
      restrictToOwner,
      "quote.",
    );
    const limite = Math.min(Math.max(filter.limit ?? 50, 1), 200);

    // `sales.quote` no guarda un total propio (`quoteTotal`, derivado de sus líneas, igual que
    // en `getQuote`) — se suma por subconsulta correlacionada contra `quote_line`.
    const { rows: items } = await tx.query(
      `SELECT quote.id, quote.branch_id, quote.patient_id, quote.status, quote.currency,
              quote.advisor_id, quote.origin, quote.valid_until::text AS valid_until,
              quote.created_at,
              COALESCE(
                (SELECT sum(ql.total_minor) FROM sales.quote_line ql WHERE ql.quote_id = quote.id),
                0
              ) AS total_minor
         FROM sales.quote quote
         ${where}
         ORDER BY quote.created_at DESC
         LIMIT ${limite}`,
      params,
    );
    const { rows: totales } = await tx.query(
      `SELECT count(DISTINCT quote.id)::int AS count, COALESCE(sum(linea.total_minor), 0) AS total
         FROM sales.quote quote
         LEFT JOIN sales.quote_line linea ON linea.quote_id = quote.id
         ${where}`,
      params,
    );

    return {
      items: items.map((row: Record<string, unknown>) => ({
        ...row,
        total_minor: String(row.total_minor),
      })),
      count: totales[0].count as number,
      totalMinor: String(totales[0].total),
    };
  });
}

/**
 * Listado general de ventas con los mismos filtros que `listQuotes` (VTA-14), sobre
 * `converted_at` en vez de `created_at`: es la fecha que de verdad identifica cuándo se
 * concretó la venta.
 */
export async function listSales(
  context: SalesContext,
  filter: DocumentListFilter,
  restrictToOwner?: string,
) {
  return withTenantTx(context, async (tx) => {
    const { where, params } = buildDocumentWhere(filter, "converted_at", restrictToOwner);
    const limite = Math.min(Math.max(filter.limit ?? 50, 1), 200);

    const { rows: items } = await tx.query(
      `SELECT id, branch_id, patient_id, status, currency, total_minor, advisor_id, origin,
              quote_id, converted_at
         FROM sales.sale
         ${where}
         ORDER BY converted_at DESC
         LIMIT ${limite}`,
      params,
    );
    const { rows: totales } = await tx.query(
      `SELECT count(*)::int AS count, COALESCE(sum(total_minor), 0) AS total
         FROM sales.sale
         ${where}`,
      params,
    );

    return {
      items: items.map((row: Record<string, unknown>) => ({
        ...row,
        total_minor: String(row.total_minor),
      })),
      count: totales[0].count as number,
      totalMinor: String(totales[0].total),
    };
  });
}

/** Verifica que la suma de las líneas de una venta sea exactamente el total. */
export async function assertSaleBalanced(tx: Tx, saleId: string): Promise<void> {
  const { rows } = await tx.query(
    `SELECT s.total_minor AS total, COALESCE(sum(l.total_minor), 0) AS lineas
       FROM sales.sale s LEFT JOIN sales.sale_line l ON l.sale_id = s.id
      WHERE s.id = $1 GROUP BY s.total_minor`,
    [saleId],
  );
  const fila = rows[0];
  if (!fila) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });
  if (BigInt(fila.total) !== BigInt(fila.lineas)) {
    throw new DomainError("INTERNAL", "las líneas no suman el total de la venta", {
      saleId,
      total: String(fila.total),
      lineas: String(fila.lineas),
    });
  }
}
