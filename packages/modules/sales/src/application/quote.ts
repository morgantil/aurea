/**
 * Casos de uso de ventas.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  assertCanConvert,
  assertDiscountWithinSubtotal,
  assertLine,
  buildSaleLines,
  type QuoteLine,
  type QuoteStatus,
  quoteTotal,
} from "../domain/quote.ts";

export interface SalesContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createQuote(
  context: SalesContext,
  input: { branchId: string; patientId: string; validUntil?: string; notes?: string },
): Promise<{ quoteId: string }> {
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
): Promise<{ lineId: string; totalMinor: string }> {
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
    const estado = await tx.query("SELECT status FROM sales.quote WHERE id = $1", [quoteId]);
    const fila = estado.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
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

    return { lineId, totalMinor: totalMinor.toString() };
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
): Promise<{ saleId: string; totalMinor: string; lines: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, branch_id, patient_id, status, valid_until::text AS valid_until
         FROM sales.quote WHERE id = $1 FOR UPDATE`,
      [quoteId],
    );
    const quote = rows[0];
    if (!quote) throw new DomainError("NOT_FOUND", "el presupuesto no existe", { quoteId });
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
): Promise<{ saleId: string; status: "cancelled" }> {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "anular una venta necesita un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT status, total_minor FROM sales.sale WHERE id = $1", [
      saleId,
    ]);
    const venta = rows[0];
    if (!venta) throw new DomainError("NOT_FOUND", "la venta no existe", { saleId });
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
