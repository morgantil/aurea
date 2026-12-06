/**
 * Casos de uso de cobros: imputación de pagos, recibos y antigüedad de deuda.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type UserId, uuidv7 } from "@aurea/kernel";
import { nextSequenceValue } from "@aurea/module-org";
import {
  agingReport,
  allocatePayment,
  type OpenSale,
  receiptNumber,
} from "../domain/collections.ts";
import type { FinanceContext } from "./ledger.ts";

/** Ventas abiertas de un cliente con lo ya imputado. */
export async function openSalesFor(tx: Tx, patientId: string): Promise<OpenSale[]> {
  const { rows } = await tx.query(
    `SELECT s.id AS sale_id, s.total_minor, s.converted_at,
            COALESCE((SELECT sum(a.amount_minor) FROM finance.payment_allocation a WHERE a.sale_id = s.id), 0) AS paid
       FROM sales.sale s
      WHERE s.patient_id = $1 AND s.status = 'open'
      ORDER BY s.converted_at`,
    [patientId],
  );
  return rows.map(
    (row: { sale_id: string; total_minor: string; converted_at: string; paid: string }) => ({
      saleId: row.sale_id,
      totalMinor: BigInt(row.total_minor),
      paidMinor: BigInt(row.paid),
      convertedAt: new Date(row.converted_at).toISOString(),
    }),
  );
}

/**
 * Imputa un pago ya registrado a las ventas abiertas del cliente.
 * Todo ocurre en una transacción: o se imputa y se emite el recibo, o no pasa nada.
 */
export async function applyPaymentToSales(
  context: FinanceContext,
  input: { paymentId: string; branchId: string; patientId: string; preferSaleIds?: string[] },
): Promise<{
  allocations: { saleId: string; amountMinor: string }[];
  unappliedMinor: string;
  receiptId: string;
  receiptNumber: string;
}> {
  return withTenantTx(context, async (tx) => {
    const pago = await tx.query(
      "SELECT amount_minor, currency, status FROM finance.payment WHERE id = $1",
      [input.paymentId],
    );
    const fila = pago.rows[0];
    if (!fila)
      throw new DomainError("NOT_FOUND", "el pago no existe", { paymentId: input.paymentId });
    if (fila.status === "reversed") {
      throw new DomainError("PRECONDITION_FAILED", "el pago está anulado");
    }

    const yaImputado = await tx.query(
      "SELECT COALESCE(sum(amount_minor), 0) AS total FROM finance.payment_allocation WHERE payment_id = $1",
      [input.paymentId],
    );
    const disponible = BigInt(fila.amount_minor) - BigInt(yaImputado.rows[0].total);
    if (disponible <= 0n) {
      throw new DomainError("CONFLICT", "el pago ya está imputado en su totalidad", {
        paymentId: input.paymentId,
      });
    }

    const ventas = await openSalesFor(tx, input.patientId);
    const resultado = allocatePayment(disponible, ventas, {
      ...(input.preferSaleIds ? { preferSaleIds: input.preferSaleIds } : {}),
    });

    if (resultado.allocations.length === 0) {
      throw new DomainError("CONFLICT", "no hay ventas abiertas para imputar el pago", {
        paymentId: input.paymentId,
      });
    }

    for (const imputacion of resultado.allocations) {
      await tx.query(
        `INSERT INTO finance.payment_allocation (tenant_id, payment_id, sale_id, amount_minor, created_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          context.tenantId,
          input.paymentId,
          imputacion.saleId,
          imputacion.amountMinor,
          context.userId ?? null,
        ],
      );
    }

    // recibo: correlativo por sucursal (ORG-09, HU-086) — secuencia real, no un conteo de filas.
    const numero = await nextReceiptNumber(context, input.branchId);
    const receiptId = uuidv7();
    await tx.query(
      `INSERT INTO finance.receipt (tenant_id, id, branch_id, payment_id, number, amount_minor, currency, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        receiptId,
        input.branchId,
        input.paymentId,
        numero,
        disponible - resultado.unappliedMinor,
        fila.currency,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "finance.payment.applied",
        tenantId: context.tenantId,
        payload: {
          paymentId: input.paymentId,
          receiptNumber: numero,
          applied: (disponible - resultado.unappliedMinor).toString(),
          unappliedMinor: resultado.unappliedMinor.toString(),
        },
      }),
    );

    return {
      allocations: resultado.allocations.map((imputacion) => ({
        saleId: imputacion.saleId,
        amountMinor: imputacion.amountMinor.toString(),
      })),
      unappliedMinor: resultado.unappliedMinor.toString(),
      receiptId,
      receiptNumber: numero,
    };
  });
}

/**
 * Siguiente número de recibo de una sucursal (ORG-09, HU-086): secuencia atómica de `org`, no un
 * conteo de filas — dos cajas cobrando a la vez en la misma sucursal ya no pueden coincidir.
 */
async function nextReceiptNumber(context: FinanceContext, branchId: string): Promise<string> {
  const siguiente = await nextSequenceValue(context, { branchId, key: "finance.receipt" });
  const prefijo = branchId.slice(0, 4).toUpperCase();
  return receiptNumber(prefijo, Number(siguiente));
}

/** Antigüedad de la deuda de todos los clientes, en tramos. */
export async function receivablesAging(context: FinanceContext, today?: string) {
  const fecha = today ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.patient_id, p.full_name AS patient_name, s.converted_at, s.total_minor,
              COALESCE((SELECT sum(a.amount_minor) FROM finance.payment_allocation a WHERE a.sale_id = s.id), 0) AS paid
         FROM sales.sale s
         JOIN crm.patient p ON p.tenant_id = s.tenant_id AND p.id = s.patient_id
        WHERE s.status = 'open'`,
    );

    const porCliente = new Map<
      string,
      { patientId: string; convertedAt: string; outstandingMinor: bigint }[]
    >();
    const nombres = new Map<string, string>();
    for (const row of rows) {
      const pendiente = BigInt(row.total_minor) - BigInt(row.paid);
      if (pendiente <= 0n) continue;
      const lista = porCliente.get(row.patient_id) ?? [];
      lista.push({
        patientId: row.patient_id,
        convertedAt: new Date(row.converted_at).toISOString(),
        outstandingMinor: pendiente,
      });
      porCliente.set(row.patient_id, lista);
      nombres.set(row.patient_id, row.patient_name as string);
    }

    const clientes = [...porCliente.entries()].map(([patientId, ventas]) => {
      const resumen = agingReport(ventas, fecha);
      return {
        patientId,
        patientName: nombres.get(patientId) ?? "",
        current: resumen.current.toString(),
        d0_30: resumen.d0_30.toString(),
        d31_60: resumen.d31_60.toString(),
        d61_90: resumen.d61_90.toString(),
        d90_plus: resumen.d90_plus.toString(),
        total: resumen.total.toString(),
      };
    });

    const totales = agingReport([...porCliente.values()].flat(), fecha);

    return {
      asOf: fecha,
      clients: clientes,
      totals: {
        current: totales.current.toString(),
        d0_30: totales.d0_30.toString(),
        d31_60: totales.d31_60.toString(),
        d61_90: totales.d61_90.toString(),
        d90_plus: totales.d90_plus.toString(),
        total: totales.total.toString(),
      },
    };
  });
}

/** Movimientos de un pago: a qué ventas se imputó y con qué recibo. */
export async function paymentDetail(context: FinanceContext, paymentId: string) {
  return withTenantTx(context, async (tx) => {
    const pago = await tx.query(
      "SELECT id, patient_id, branch_id, method, amount_minor, currency, status, created_at FROM finance.payment WHERE id = $1",
      [paymentId],
    );
    if (!pago.rows[0]) throw new DomainError("NOT_FOUND", "el pago no existe", { paymentId });

    const imputaciones = await tx.query(
      "SELECT sale_id, amount_minor FROM finance.payment_allocation WHERE payment_id = $1",
      [paymentId],
    );
    const recibos = await tx.query(
      "SELECT id, number, amount_minor FROM finance.receipt WHERE payment_id = $1",
      [paymentId],
    );

    return {
      ...pago.rows[0],
      amount_minor: String(pago.rows[0].amount_minor),
      allocations: imputaciones.rows.map((row: { sale_id: string; amount_minor: string }) => ({
        saleId: row.sale_id,
        amountMinor: String(row.amount_minor),
      })),
      receipts: recibos.rows,
    };
  });
}

/** Anula un pago: revierte la imputación y deja constancia. */
export async function reversePayment(
  context: FinanceContext & { userId?: UserId },
  paymentId: string,
  reason: string,
) {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "anular un cobro necesita un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const pago = await tx.query("SELECT status, amount_minor FROM finance.payment WHERE id = $1", [
      paymentId,
    ]);
    const fila = pago.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "el pago no existe", { paymentId });
    if (fila.status === "reversed") return { paymentId, status: "reversed" as const };

    await tx.query(
      "UPDATE finance.payment SET status = 'reversed', updated_at = now(), version = version + 1 WHERE id = $1",
      [paymentId],
    );
    await tx.query("DELETE FROM finance.payment_allocation WHERE payment_id = $1", [paymentId]);

    await publishEvent(
      tx,
      createEvent({
        type: "finance.payment.reversed",
        tenantId: context.tenantId,
        payload: { paymentId, reason, amountMinor: String(fila.amount_minor) },
      }),
    );

    return { paymentId, status: "reversed" as const };
  });
}
