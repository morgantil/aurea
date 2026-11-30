/**
 * Casos de uso de reportes. Solo lectura: ningún reporte escribe.
 */

import { withTenantTx } from "@aurea/db";

/** JSON no serializa BigInt: los importes viajan como texto. */
function toSerializable(v: { absolute: bigint; percent: number; direction: string }) {
  return { absolute: v.absolute.toString(), percent: v.percent, direction: v.direction };
}

import type { TenantId, UserId } from "@aurea/kernel";
import {
  assertPeriod,
  averageTicket,
  dailySeries,
  noShowRate,
  type Period,
  percent,
  previousPeriod,
  retentionRate,
  variation,
} from "../domain/metrics.ts";

export interface ReportsContext {
  tenantId: TenantId;
  userId?: UserId;
}

/** Ingresos del período: ventas válidas, cobros y ticket promedio. */
export async function revenueSummary(context: ReportsContext, period: Period) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT COALESCE(sum(total_minor), 0) AS total, count(*)::int AS ventas
         FROM sales.sale
        WHERE status = 'open' AND converted_at >= $1::date AND converted_at < ($2::date + interval '1 day')`,
      [period.from, period.to],
    );
    const total = BigInt(rows[0].total);
    const ventas = Number(rows[0].ventas);

    const cobros = await tx.query(
      `SELECT COALESCE(sum(amount_minor), 0) AS total, count(*)::int AS cantidad
         FROM finance.payment
        WHERE status = 'settled' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')`,
      [period.from, period.to],
    );

    const porDia = await tx.query(
      `SELECT to_char(converted_at, 'YYYY-MM-DD') AS day, sum(total_minor) AS amount
         FROM sales.sale
        WHERE status = 'open' AND converted_at >= $1::date AND converted_at < ($2::date + interval '1 day')
        GROUP BY 1 ORDER BY 1`,
      [period.from, period.to],
    );

    return {
      period,
      totalMinor: total.toString(),
      salesCount: ventas,
      averageTicketMinor: averageTicket(total, ventas).toString(),
      paymentsMinor: String(cobros.rows[0].total),
      paymentsCount: Number(cobros.rows[0].cantidad),
      series: dailySeries(
        porDia.rows.map((row: { day: string; amount: string }) => ({
          day: row.day,
          amountMinor: BigInt(row.amount),
        })),
        period,
      ),
    };
  });
}

/** Turnos por estado y tasa de ausencias del período. */
export async function appointmentsSummary(context: ReportsContext, period: Period) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT status, count(*)::int AS n
         FROM scheduling.appointment
        WHERE starts_at >= $1::date AND starts_at < ($2::date + interval '1 day')
        GROUP BY status`,
      [period.from, period.to],
    );

    const porEstado: Record<string, number> = {};
    for (const fila of rows) porEstado[fila.status] = Number(fila.n);

    const atendidos = porEstado.attended ?? 0;
    const ausentes = porEstado.no_show ?? 0;
    const programados =
      (porEstado.scheduled ?? 0) + (porEstado.confirmed ?? 0) + (porEstado.in_room ?? 0);
    const cancelados = porEstado.cancelled ?? 0;
    const total = atendidos + ausentes + programados + cancelados;

    return {
      period,
      byStatus: porEstado,
      total,
      attended: atendidos,
      noShow: ausentes,
      cancelled: cancelados,
      noShowRate: noShowRate(ausentes, atendidos, programados),
      cancellationRate: percent(cancelados, total),
    };
  });
}

/** Servicios más vendidos por importe. */
export async function topServices(context: ReportsContext, period: Period, limit = 10) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT l.description, sum(l.total_minor) AS amount, count(*)::int AS veces
         FROM sales.sale_line l
         JOIN sales.sale s ON s.tenant_id = l.tenant_id AND s.id = l.sale_id
        WHERE s.status = 'open' AND l.kind = 'service'
          AND s.converted_at >= $1::date AND s.converted_at < ($2::date + interval '1 day')
        GROUP BY l.description
        ORDER BY amount DESC
        LIMIT $3`,
      [period.from, period.to, Math.min(limit, 50)],
    );
    return rows.map((row: { description: string; amount: string; veces: number }) => ({
      description: row.description,
      amountMinor: String(row.amount),
      count: row.veces,
    }));
  });
}

/**
 * Retención: de los clientes que tenían un turno en el período anterior,
 * cuántos volvieron a atenderse en el actual.
 */
export async function retention(context: ReportsContext, period: Period) {
  assertPeriod(period);
  const anterior = previousPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH previos AS (
         SELECT DISTINCT patient_id FROM scheduling.appointment
          WHERE status = 'attended'
            AND starts_at >= $1::date AND starts_at < ($2::date + interval '1 day')
       ),
       actuales AS (
         SELECT DISTINCT patient_id FROM scheduling.appointment
          WHERE status = 'attended'
            AND starts_at >= $3::date AND starts_at < ($4::date + interval '1 day')
       )
       SELECT (SELECT count(*) FROM previos)::int AS elegibles,
              (SELECT count(*) FROM previos p JOIN actuales a ON a.patient_id = p.patient_id)::int AS volvieron`,
      [anterior.from, anterior.to, period.from, period.to],
    );

    const elegibles = Number(rows[0].elegibles);
    const volvieron = Number(rows[0].volvieron);
    return {
      period,
      previousPeriod: anterior,
      eligible: elegibles,
      returned: volvieron,
      retentionRate: retentionRate(volvieron, elegibles),
    };
  });
}

/** Tablero completo: todo lo que el dueño mira junto, con comparación contra el período anterior. */
export async function dashboard(context: ReportsContext, period: Period) {
  assertPeriod(period);
  const anterior = previousPeriod(period);

  const [ingresos, ingresosPrevios, turnos, servicios, retencion] = await Promise.all([
    revenueSummary(context, period),
    revenueSummary(context, anterior),
    appointmentsSummary(context, period),
    topServices(context, period, 5),
    retention(context, period),
  ]);

  return {
    period,
    previousPeriod: anterior,
    revenue: {
      totalMinor: ingresos.totalMinor,
      averageTicketMinor: ingresos.averageTicketMinor,
      salesCount: ingresos.salesCount,
      // la variación se arma con bigint para no perder centavos, pero viaja como texto
      variation: toSerializable(
        variation(BigInt(ingresos.totalMinor), BigInt(ingresosPrevios.totalMinor)),
      ),
      series: ingresos.series,
    },
    appointments: turnos,
    topServices: servicios,
    retention: retencion,
  };
}

/** Cobros por medio de pago, para conciliar contra la terminal. */
export async function paymentsByMethod(context: ReportsContext, period: Period) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT method, sum(amount_minor) AS amount, count(*)::int AS cantidad
         FROM finance.payment
        WHERE status = 'settled' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')
        GROUP BY method ORDER BY method`,
      [period.from, period.to],
    );
    const total = rows.reduce(
      (suma: bigint, row: { amount: string }) => suma + BigInt(row.amount),
      0n,
    );
    return rows.map((row: { method: string; amount: string; cantidad: number }) => ({
      method: row.method,
      amountMinor: String(row.amount),
      count: row.cantidad,
      share: percent(Number(row.amount), Number(total)),
    }));
  });
}

/**
 * Control de caja del período: los turnos cerrados, con su diferencia, y el acumulado.
 *
 * Filtra por `closed_at` (no por `opened_at`): un turno abierto el mes pasado y cerrado este mes
 * cuenta para este mes, que es cuando se supo si cuadró o no.
 */
export async function cashControl(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT cs.id, cs.branch_id, COALESCE(b.name, 'Sucursal eliminada') AS branch_name,
              cs.opened_at, cs.closed_at,
              cs.expected_minor, cs.counted_minor, cs.difference_minor, cs.difference_reason
         FROM finance.cash_session cs
         LEFT JOIN app.branch b ON b.tenant_id = cs.tenant_id AND b.id = cs.branch_id
        WHERE cs.status = 'closed'
          AND cs.closed_at >= $1::date AND cs.closed_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR cs.branch_id = $3::uuid)
        ORDER BY cs.closed_at DESC`,
      [period.from, period.to, branchId ?? null],
    );

    const sessions = rows.map(
      (row: {
        id: string;
        branch_id: string;
        branch_name: string;
        opened_at: string;
        closed_at: string;
        expected_minor: string;
        counted_minor: string;
        difference_minor: string;
        difference_reason: string | null;
      }) => ({
        cashSessionId: row.id,
        branchId: row.branch_id,
        branchName: row.branch_name,
        openedAt: row.opened_at,
        closedAt: row.closed_at,
        expectedMinor: String(row.expected_minor),
        countedMinor: String(row.counted_minor),
        differenceMinor: String(row.difference_minor),
        differenceReason: row.difference_reason,
      }),
    );

    const totales = sessions.reduce(
      (acumulado: { expected: bigint; counted: bigint; difference: bigint }, fila) => ({
        expected: acumulado.expected + BigInt(fila.expectedMinor),
        counted: acumulado.counted + BigInt(fila.countedMinor),
        difference: acumulado.difference + BigInt(fila.differenceMinor),
      }),
      { expected: 0n, counted: 0n, difference: 0n },
    );
    const conDiferencia = sessions.filter((fila) => BigInt(fila.differenceMinor) !== 0n).length;

    return {
      period,
      sessions,
      sessionsCount: sessions.length,
      withDifferenceCount: conDiferencia,
      totals: {
        expectedMinor: totales.expected.toString(),
        countedMinor: totales.counted.toString(),
        differenceMinor: totales.difference.toString(),
      },
    };
  });
}

/**
 * Pacientes atendidos por primera vez en el período.
 *
 * "Primera consulta" es la primera atención real (`status = 'attended'`), no el primer turno
 * agendado: un turno cancelado o ausente no es una consulta. Un paciente con una atención previa
 * a `from` no cuenta, aunque tenga turnos dentro del período.
 */
export async function firstVisits(context: ReportsContext, period: Period) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH primeras AS (
         SELECT tenant_id, patient_id, min(starts_at) AS first_visit_at
           FROM scheduling.appointment
          WHERE status = 'attended'
          GROUP BY tenant_id, patient_id
       )
       SELECT pr.patient_id, p.full_name AS patient_name, pr.first_visit_at
         FROM primeras pr
         JOIN crm.patient p ON p.tenant_id = pr.tenant_id AND p.id = pr.patient_id
        WHERE pr.first_visit_at >= $1::date AND pr.first_visit_at < ($2::date + interval '1 day')
        ORDER BY pr.first_visit_at`,
      [period.from, period.to],
    );

    const patients = rows.map(
      (row: { patient_id: string; patient_name: string; first_visit_at: string }) => ({
        patientId: row.patient_id,
        patientName: row.patient_name,
        firstVisitAt: new Date(row.first_visit_at).toISOString(),
      }),
    );

    return { period, count: patients.length, patients };
  });
}
