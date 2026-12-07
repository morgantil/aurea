/**
 * Casos de uso de ventas.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  assertCanAuthorize,
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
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
  input: { branchId: string; patientId: string; validUntil?: string; notes?: string },
  restrictToOwner?: string,
): Promise<{ quoteId: string }> {
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const quoteId = uuidv7();
    await tx.query(
      `INSERT INTO sales.quote (tenant_id, id, branch_id, patient_id, valid_until, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        context.tenantId,
        quoteId,
        input.branchId,
        input.patientId,
        input.validUntil ?? null,
        input.notes ?? null,
        context.userId ?? null,
      ],
    );
    return { quoteId };
  });
}

/** Tope de descuento vigente del negocio; `DEFAULT_DISCOUNT_CAP_PERCENT` si nunca se configuró. */
async function discountCapPercent(tx: Tx, tenantId: TenantId): Promise<number> {
  const { rows } = await tx.query(
    "SELECT cap_percent FROM sales.discount_policy WHERE tenant_id = $1",
    [tenantId],
  );
  return rows[0] ? Number(rows[0].cap_percent) : DEFAULT_DISCOUNT_CAP_PERCENT;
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
      const cap = await discountCapPercent(tx, context.tenantId);
      if (exceedsDiscountCap(lines, cap)) {
        await tx.query(
          "UPDATE sales.quote SET status = 'pending_authorization', updated_at = now(), version = version + 1 WHERE id = $1",
          [quoteId],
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
    const { rows } = await tx.query("SELECT status FROM sales.quote WHERE id = $1 FOR UPDATE", [
      quoteId,
    ]);
    const fila = rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
    assertCanAuthorize(fila.status as QuoteStatus);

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
      `SELECT id, branch_id, patient_id, status, valid_until::text AS valid_until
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
      `INSERT INTO sales.sale (tenant_id, id, branch_id, patient_id, quote_id, total_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        saleId,
        quote.branch_id,
        quote.patient_id,
        quoteId,
        total,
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
