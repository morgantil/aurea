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
export async function revenueSummary(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT COALESCE(sum(total_minor), 0) AS total, count(*)::int AS ventas
         FROM sales.sale
        WHERE status = 'open' AND converted_at >= $1::date AND converted_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)`,
      [period.from, period.to, branchId ?? null],
    );
    const total = BigInt(rows[0].total);
    const ventas = Number(rows[0].ventas);

    const cobros = await tx.query(
      `SELECT COALESCE(sum(amount_minor), 0) AS total, count(*)::int AS cantidad
         FROM finance.payment
        WHERE status = 'settled' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)`,
      [period.from, period.to, branchId ?? null],
    );

    const porDia = await tx.query(
      `SELECT to_char(converted_at, 'YYYY-MM-DD') AS day, sum(total_minor) AS amount
         FROM sales.sale
        WHERE status = 'open' AND converted_at >= $1::date AND converted_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)
        GROUP BY 1 ORDER BY 1`,
      [period.from, period.to, branchId ?? null],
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
export async function appointmentsSummary(
  context: ReportsContext,
  period: Period,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT status, count(*)::int AS n
         FROM scheduling.appointment
        WHERE starts_at >= $1::date AND starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)
        GROUP BY status`,
      [period.from, period.to, branchId ?? null],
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
export async function topServices(
  context: ReportsContext,
  period: Period,
  limit = 10,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT l.description, sum(l.total_minor) AS amount, count(*)::int AS veces
         FROM sales.sale_line l
         JOIN sales.sale s ON s.tenant_id = l.tenant_id AND s.id = l.sale_id
        WHERE s.status = 'open' AND l.kind = 'service'
          AND s.converted_at >= $1::date AND s.converted_at < ($2::date + interval '1 day')
          AND ($4::uuid IS NULL OR s.branch_id = $4::uuid)
        GROUP BY l.description
        ORDER BY amount DESC
        LIMIT $3`,
      [period.from, period.to, Math.min(limit, 50), branchId ?? null],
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
export async function retention(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);
  const anterior = previousPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH previos AS (
         SELECT DISTINCT patient_id FROM scheduling.appointment
          WHERE status = 'attended'
            AND starts_at >= $1::date AND starts_at < ($2::date + interval '1 day')
            AND ($5::uuid IS NULL OR branch_id = $5::uuid)
       ),
       actuales AS (
         SELECT DISTINCT patient_id FROM scheduling.appointment
          WHERE status = 'attended'
            AND starts_at >= $3::date AND starts_at < ($4::date + interval '1 day')
            AND ($5::uuid IS NULL OR branch_id = $5::uuid)
       )
       SELECT (SELECT count(*) FROM previos)::int AS elegibles,
              (SELECT count(*) FROM previos p JOIN actuales a ON a.patient_id = p.patient_id)::int AS volvieron`,
      [anterior.from, anterior.to, period.from, period.to, branchId ?? null],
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
export async function dashboard(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);
  const anterior = previousPeriod(period);

  const [ingresos, ingresosPrevios, turnos, servicios, retencion] = await Promise.all([
    revenueSummary(context, period, branchId),
    revenueSummary(context, anterior, branchId),
    appointmentsSummary(context, period, branchId),
    topServices(context, period, 5, branchId),
    retention(context, period, branchId),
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
export async function paymentsByMethod(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT method, sum(amount_minor) AS amount, count(*)::int AS cantidad
         FROM finance.payment
        WHERE status = 'settled' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)
        GROUP BY method ORDER BY method`,
      [period.from, period.to, branchId ?? null],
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
export async function firstVisits(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH primeras AS (
         SELECT tenant_id, patient_id, min(starts_at) AS first_visit_at
           FROM scheduling.appointment
          WHERE status = 'attended'
            AND ($3::uuid IS NULL OR branch_id = $3::uuid)
          GROUP BY tenant_id, patient_id
       )
       SELECT pr.patient_id, p.full_name AS patient_name, pr.first_visit_at
         FROM primeras pr
         JOIN crm.patient p ON p.tenant_id = pr.tenant_id AND p.id = pr.patient_id
        WHERE pr.first_visit_at >= $1::date AND pr.first_visit_at < ($2::date + interval '1 day')
        ORDER BY pr.first_visit_at`,
      [period.from, period.to, branchId ?? null],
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

/**
 * Rentabilidad de las sesiones atendidas: ingreso menos costo de insumos consumidos.
 *
 * No incluye la comisión del profesional (decisión de producto, 2026-11-29): el costo es solo lo
 * que `inventory` descontó para ese turno. Un turno sin consumo registrado tiene costo cero, no un
 * error. No cruza por forma de pago: un cobro se imputa FIFO contra ventas, no contra un turno
 * puntual, así que ese corte se muestra aparte (`paymentsByMethod`), no mezclado acá.
 */
export async function profitability(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id AS appointment_id, a.patient_id, p.full_name AS patient_name,
              s.name AS service_name, a.price_minor,
              COALESCE(costos.cost_minor, 0) AS cost_minor
         FROM scheduling.appointment a
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         LEFT JOIN (
           SELECT m.tenant_id, m.reference, sum(round(m.quantity * pr.cost_minor)) AS cost_minor
             FROM inventory.movement m
             JOIN inventory.product pr ON pr.tenant_id = m.tenant_id AND pr.id = m.product_id
            WHERE m.kind = 'out'
            GROUP BY m.tenant_id, m.reference
         ) costos ON costos.tenant_id = a.tenant_id AND costos.reference = a.id::text
        WHERE a.status = 'attended'
          AND a.starts_at >= $1::date AND a.starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR a.branch_id = $3::uuid)
        ORDER BY a.starts_at`,
      [period.from, period.to, branchId ?? null],
    );

    const sessions = rows.map(
      (row: {
        appointment_id: string;
        patient_id: string;
        patient_name: string;
        service_name: string;
        price_minor: string;
        cost_minor: string;
      }) => {
        const revenue = BigInt(row.price_minor);
        const cost = BigInt(row.cost_minor);
        const profit = revenue - cost;
        return {
          appointmentId: row.appointment_id,
          patientId: row.patient_id,
          patientName: row.patient_name,
          serviceName: row.service_name,
          revenueMinor: revenue.toString(),
          costMinor: cost.toString(),
          profitMinor: profit.toString(),
          marginPercent: percent(Number(profit), Number(revenue)),
        };
      },
    );

    const totales = sessions.reduce(
      (acumulado: { revenue: bigint; cost: bigint; profit: bigint }, fila) => ({
        revenue: acumulado.revenue + BigInt(fila.revenueMinor),
        cost: acumulado.cost + BigInt(fila.costMinor),
        profit: acumulado.profit + BigInt(fila.profitMinor),
      }),
      { revenue: 0n, cost: 0n, profit: 0n },
    );

    return {
      period,
      sessionsCount: sessions.length,
      sessions,
      totals: {
        revenueMinor: totales.revenue.toString(),
        costMinor: totales.cost.toString(),
        profitMinor: totales.profit.toString(),
        marginPercent: percent(Number(totales.profit), Number(totales.revenue)),
      },
    };
  });
}

/**
 * Rentabilidad agrupada por servicio y sucursal (REP-08): ingreso, costo y margen sumados por
 * cada combinación servicio/sucursal del período, no una fila por sesión como `profitability`
 * — mismo criterio de costo y de "sesión no atendida no suma", solo que agregado.
 */
export async function profitabilityByService(
  context: ReportsContext,
  period: Period,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.branch_id, COALESCE(b.name, 'Sucursal eliminada') AS branch_name,
              a.service_id, s.name AS service_name,
              count(*)::int AS sesiones,
              COALESCE(sum(a.price_minor), 0) AS revenue_minor,
              COALESCE(sum(costos.cost_minor), 0) AS cost_minor
         FROM scheduling.appointment a
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         LEFT JOIN app.branch b ON b.tenant_id = a.tenant_id AND b.id = a.branch_id
         LEFT JOIN (
           SELECT m.tenant_id, m.reference, sum(round(m.quantity * pr.cost_minor)) AS cost_minor
             FROM inventory.movement m
             JOIN inventory.product pr ON pr.tenant_id = m.tenant_id AND pr.id = m.product_id
            WHERE m.kind = 'out'
            GROUP BY m.tenant_id, m.reference
         ) costos ON costos.tenant_id = a.tenant_id AND costos.reference = a.id::text
        WHERE a.status = 'attended'
          AND a.starts_at >= $1::date AND a.starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR a.branch_id = $3::uuid)
        GROUP BY a.branch_id, b.name, a.service_id, s.name
        ORDER BY revenue_minor DESC`,
      [period.from, period.to, branchId ?? null],
    );

    const services = rows.map(
      (row: {
        branch_id: string;
        branch_name: string;
        service_id: string;
        service_name: string;
        sesiones: number;
        revenue_minor: string;
        cost_minor: string;
      }) => {
        const revenue = BigInt(row.revenue_minor);
        const cost = BigInt(row.cost_minor);
        const profit = revenue - cost;
        return {
          branchId: row.branch_id,
          branchName: row.branch_name,
          serviceId: row.service_id,
          serviceName: row.service_name,
          sessions: row.sesiones,
          revenueMinor: revenue.toString(),
          costMinor: cost.toString(),
          profitMinor: profit.toString(),
          marginPercent: percent(Number(profit), Number(revenue)),
        };
      },
    );

    const totales = services.reduce(
      (acumulado: { revenue: bigint; cost: bigint; profit: bigint }, fila) => ({
        revenue: acumulado.revenue + BigInt(fila.revenueMinor),
        cost: acumulado.cost + BigInt(fila.costMinor),
        profit: acumulado.profit + BigInt(fila.profitMinor),
      }),
      { revenue: 0n, cost: 0n, profit: 0n },
    );

    return {
      period,
      services,
      totals: {
        revenueMinor: totales.revenue.toString(),
        costMinor: totales.cost.toString(),
        profitMinor: totales.profit.toString(),
        marginPercent: percent(Number(totales.profit), Number(totales.revenue)),
      },
    };
  });
}

/**
 * Agenda detallada del período: un turno por fila, de cualquier estado.
 *
 * Distinto de `appointmentsSummary` (que cuenta por estado) y de la agenda del día a día
 * (`scheduling.agendaForDay`): esto es el reporte de un período completo, para revisar después.
 */
export async function agendaDetail(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status,
              p.full_name AS patient_name, s.name AS service_name,
              pr.full_name AS professional_name,
              COALESCE(b.name, 'Sucursal eliminada') AS branch_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         LEFT JOIN scheduling.professional pr
           ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         LEFT JOIN app.branch b ON b.tenant_id = a.tenant_id AND b.id = a.branch_id
        WHERE a.starts_at >= $1::date AND a.starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR a.branch_id = $3::uuid)
        ORDER BY a.starts_at`,
      [period.from, period.to, branchId ?? null],
    );

    const appointments = rows.map(
      (row: {
        id: string;
        starts_at: string;
        ends_at: string;
        status: string;
        patient_name: string;
        service_name: string;
        professional_name: string;
        branch_name: string;
      }) => ({
        appointmentId: row.id,
        startsAt: new Date(row.starts_at).toISOString(),
        endsAt: new Date(row.ends_at).toISOString(),
        status: row.status,
        patientName: row.patient_name,
        serviceName: row.service_name,
        professionalName: row.professional_name,
        branchName: row.branch_name,
      }),
    );

    return { period, count: appointments.length, appointments };
  });
}

/**
 * Rentabilidad por medio de pago del período (REP-09): ingreso, costo financiero y margen.
 *
 * Cruza `finance.payment` con su asiento de costo financiero por `source_id` (no por sumar toda
 * la cuenta `fee:<medio>` del período) — así un pago anulado, que ya no cuenta como ingreso
 * (`status = 'settled'` lo excluye), tampoco arrastra su costo, sin necesitar lógica aparte.
 */
export async function profitabilityByPaymentMethod(
  context: ReportsContext,
  period: Period,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.method,
              count(*)::int AS payments,
              COALESCE(sum(p.amount_minor), 0) AS revenue_minor,
              COALESCE(sum(costos.cost_minor), 0) AS cost_minor
         FROM finance.payment p
         LEFT JOIN (
           SELECT je.source_id AS payment_id, sum(jl.debit_minor) AS cost_minor
             FROM finance.journal_entry je
             JOIN finance.journal_line jl ON jl.entry_id = je.id AND jl.debit_minor > 0
            WHERE je.source_type = 'payment' AND je.kind = 'fee'
            GROUP BY je.source_id
         ) costos ON costos.payment_id = p.id
        WHERE p.status = 'settled'
          AND p.created_at >= $1::date AND p.created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR p.branch_id = $3::uuid)
        GROUP BY p.method
        ORDER BY p.method`,
      [period.from, period.to, branchId ?? null],
    );

    const methods = rows.map(
      (row: { method: string; payments: number; revenue_minor: string; cost_minor: string }) => {
        const revenue = BigInt(row.revenue_minor);
        const cost = BigInt(row.cost_minor);
        return {
          method: row.method,
          payments: row.payments,
          revenueMinor: revenue.toString(),
          costMinor: cost.toString(),
          marginMinor: (revenue - cost).toString(),
          marginPercent: percent(Number(revenue - cost), Number(revenue)),
        };
      },
    );

    return { period, methods };
  });
}

/**
 * Producción por profesional del período (REP-07): sesiones atendidas, servicios prestados e
 * ingreso generado. Una sesión que no quedó `attended` (cancelada, ausente, programada) no
 * cuenta — mismo criterio que ya usa `profitability` para REP-08.
 */
export async function professionalProduction(
  context: ReportsContext,
  period: Period,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT pr.id AS professional_id, pr.full_name AS professional_name,
              s.name AS service_name,
              count(*)::int AS sessions, COALESCE(sum(a.price_minor), 0) AS revenue_minor
         FROM scheduling.appointment a
         JOIN scheduling.professional pr ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
        WHERE a.status = 'attended'
          AND a.starts_at >= $1::date AND a.starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR a.branch_id = $3::uuid)
        GROUP BY pr.id, pr.full_name, s.name
        ORDER BY pr.full_name, revenue_minor DESC`,
      [period.from, period.to, branchId ?? null],
    );

    const porProfesional = new Map<
      string,
      {
        professionalId: string;
        professionalName: string;
        sessions: number;
        revenueMinor: bigint;
        services: { serviceName: string; sessions: number; revenueMinor: string }[];
      }
    >();

    for (const row of rows as {
      professional_id: string;
      professional_name: string;
      service_name: string;
      sessions: number;
      revenue_minor: string;
    }[]) {
      const actual = porProfesional.get(row.professional_id) ?? {
        professionalId: row.professional_id,
        professionalName: row.professional_name,
        sessions: 0,
        revenueMinor: 0n,
        services: [],
      };
      actual.sessions += row.sessions;
      actual.revenueMinor += BigInt(row.revenue_minor);
      actual.services.push({
        serviceName: row.service_name,
        sessions: row.sessions,
        revenueMinor: row.revenue_minor,
      });
      porProfesional.set(row.professional_id, actual);
    }

    const professionals = [...porProfesional.values()]
      .map((p) => ({ ...p, revenueMinor: p.revenueMinor.toString() }))
      .sort((a, b) => Number(BigInt(b.revenueMinor) - BigInt(a.revenueMinor)));

    return { period, professionals };
  });
}

/**
 * Ventas por período, agrupadas por asesor, origen y estado (REP-06). Filtra por `converted_at`,
 * mismo criterio que `revenueSummary`/`topServices` — es cuando la venta existe como tal, no
 * cuando se creó el presupuesto que la originó.
 *
 * El total general suma exactamente los grupos: no hay ningún filtro adicional entre una
 * consulta y la otra, así que la aceptación de REP-06 ("la suma de ventas coincide con la cuenta
 * corriente del mismo período") se cumple por construcción, sin necesitar cruzar con `finance`.
 */
export async function salesReport(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.advisor_id, u.full_name AS advisor_name, s.origin, s.status,
              count(*)::int AS cantidad, COALESCE(sum(s.total_minor), 0) AS total_minor
         FROM sales.sale s
         LEFT JOIN iam.app_user u ON u.tenant_id = s.tenant_id AND u.id = s.advisor_id
        WHERE s.converted_at >= $1::date AND s.converted_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR s.branch_id = $3::uuid)
        GROUP BY s.advisor_id, u.full_name, s.origin, s.status
        ORDER BY total_minor DESC`,
      [period.from, period.to, branchId ?? null],
    );

    const sales = rows.map(
      (row: {
        advisor_id: string | null;
        advisor_name: string | null;
        origin: string | null;
        status: string;
        cantidad: number;
        total_minor: string;
      }) => ({
        advisorId: row.advisor_id,
        advisorName: row.advisor_name,
        origin: row.origin,
        status: row.status,
        count: row.cantidad,
        totalMinor: String(row.total_minor),
      }),
    );

    const totalMinor = sales.reduce(
      (acumulado: bigint, fila: { totalMinor: string }) => acumulado + BigInt(fila.totalMinor),
      0n,
    );

    return {
      period,
      sales,
      totals: {
        salesCount: sales.reduce((n: number, f: { count: number }) => n + f.count, 0),
        totalMinor: totalMinor.toString(),
      },
    };
  });
}

/**
 * Presupuestos del período por estado, separando pendientes (`draft`/`sent`/`accepted`/
 * `pending_authorization`) de convertidos y del resto (vencidos, cancelados) — la parte de
 * REP-06 sobre "presupuestos pendientes y convertidos". Filtra por `created_at`: a diferencia de
 * una venta, un presupuesto puede no convertirse nunca, así que no tiene sentido anclarlo a
 * `converted_at`.
 */
export async function quotesReport(context: ReportsContext, period: Period, branchId?: string) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT status, count(*)::int AS n
         FROM sales.quote
        WHERE created_at >= $1::date AND created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR branch_id = $3::uuid)
        GROUP BY status`,
      [period.from, period.to, branchId ?? null],
    );

    const porEstado: Record<string, number> = {};
    for (const row of rows as { status: string; n: number }[]) porEstado[row.status] = row.n;

    const pending =
      (porEstado.draft ?? 0) +
      (porEstado.sent ?? 0) +
      (porEstado.accepted ?? 0) +
      (porEstado.pending_authorization ?? 0);
    const converted = porEstado.converted ?? 0;

    return { period, byStatus: porEstado, pending, converted };
  });
}

/**
 * Inasistencias del período, filtrables por cliente, profesional y sucursal (AGE-16, parte de
 * REP-05). El registro de la inasistencia ya existía (`status = 'no_show'`); lo que faltaba era
 * esta consulta para poder filtrarlo.
 */
export async function noShowReport(
  context: ReportsContext,
  period: Period,
  filters: { patientId?: string; professionalId?: string; branchId?: string } = {},
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, p.id AS patient_id, p.full_name AS patient_name,
              s.name AS service_name, pr.full_name AS professional_name,
              COALESCE(b.name, 'Sucursal eliminada') AS branch_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
         LEFT JOIN scheduling.professional pr
           ON pr.tenant_id = a.tenant_id AND pr.id = a.professional_id
         LEFT JOIN app.branch b ON b.tenant_id = a.tenant_id AND b.id = a.branch_id
        WHERE a.status = 'no_show'
          AND a.starts_at >= $1::date AND a.starts_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR a.patient_id = $3::uuid)
          AND ($4::uuid IS NULL OR a.professional_id = $4::uuid)
          AND ($5::uuid IS NULL OR a.branch_id = $5::uuid)
        ORDER BY a.starts_at`,
      [
        period.from,
        period.to,
        filters.patientId ?? null,
        filters.professionalId ?? null,
        filters.branchId ?? null,
      ],
    );

    const noShows = rows.map(
      (row: {
        id: string;
        starts_at: string;
        patient_id: string;
        patient_name: string;
        service_name: string;
        professional_name: string;
        branch_name: string;
      }) => ({
        appointmentId: row.id,
        startsAt: new Date(row.starts_at).toISOString(),
        patientId: row.patient_id,
        patientName: row.patient_name,
        serviceName: row.service_name,
        professionalName: row.professional_name,
        branchName: row.branch_name,
      }),
    );

    return { period, count: noShows.length, noShows };
  });
}

/**
 * Consumo de insumos por período y sucursal (REP-11): suma de movimientos de salida por insumo,
 * valuado al costo vigente del producto — mismo criterio de costo que `profitabilityByService`,
 * para no introducir un tercer criterio de costeo en el módulo de reportes.
 */
export async function inventoryConsumption(
  context: ReportsContext,
  period: Period,
  branchId?: string,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT m.product_id, p.name AS product_name, p.unit,
              sum(m.quantity) AS quantity,
              sum(round(m.quantity * p.cost_minor)) AS valued_minor
         FROM inventory.movement m
         JOIN inventory.product p ON p.tenant_id = m.tenant_id AND p.id = m.product_id
        WHERE m.kind = 'out'
          AND m.created_at >= $1::date AND m.created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR m.branch_id = $3::uuid)
        GROUP BY m.product_id, p.name, p.unit
        ORDER BY valued_minor DESC`,
      [period.from, period.to, branchId ?? null],
    );

    const products = rows.map(
      (row: {
        product_id: string;
        product_name: string;
        unit: string;
        quantity: string;
        valued_minor: string;
      }) => ({
        productId: row.product_id,
        productName: row.product_name,
        unit: row.unit,
        quantity: row.quantity,
        valuedMinor: String(row.valued_minor),
      }),
    );

    const totalMinor = products.reduce(
      (suma: bigint, fila: { valuedMinor: string }) => suma + BigInt(fila.valuedMinor),
      0n,
    );

    return { period, products, totalMinor: totalMinor.toString() };
  });
}

/**
 * Movimientos de insumos de un período (REP-11): auditoría completa, no solo consumo — incluye
 * ingreso, egreso, ajuste y transferencias. Filtrable por sucursal y por insumo.
 */
export async function inventoryMovements(
  context: ReportsContext,
  period: Period,
  filters: { branchId?: string; productId?: string } = {},
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT m.id, m.kind, m.quantity, m.reason, m.created_at,
              p.id AS product_id, p.name AS product_name, p.unit,
              COALESCE(b.name, 'Sucursal eliminada') AS branch_name
         FROM inventory.movement m
         JOIN inventory.product p ON p.tenant_id = m.tenant_id AND p.id = m.product_id
         LEFT JOIN app.branch b ON b.tenant_id = m.tenant_id AND b.id = m.branch_id
        WHERE m.created_at >= $1::date AND m.created_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR m.branch_id = $3::uuid)
          AND ($4::uuid IS NULL OR m.product_id = $4::uuid)
        ORDER BY m.created_at DESC`,
      [period.from, period.to, filters.branchId ?? null, filters.productId ?? null],
    );

    const movements = rows.map(
      (row: {
        id: string;
        kind: string;
        quantity: string;
        reason: string | null;
        created_at: string;
        product_id: string;
        product_name: string;
        unit: string;
        branch_name: string;
      }) => ({
        movementId: row.id,
        kind: row.kind,
        quantity: row.quantity,
        reason: row.reason,
        createdAt: new Date(row.created_at).toISOString(),
        productId: row.product_id,
        productName: row.product_name,
        unit: row.unit,
        branchName: row.branch_name,
      }),
    );

    return { period, count: movements.length, movements };
  });
}

/**
 * Cohortes de alta por mes (REP-10): cuántos pacientes se dieron de alta cada mes y qué
 * porcentaje tuvo al menos un turno atendido después de su propio mes de alta. La cohorte de un
 * paciente es su mes de alta, fijo para siempre — agregar turnos posteriores solo puede sumarlo
 * como "retenido", nunca cambiarlo de cohorte.
 */
export async function signupCohorts(context: ReportsContext, months = 12) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `WITH cohortes AS (
         SELECT id AS patient_id, date_trunc('month', created_at) AS cohort_month
           FROM crm.patient
          WHERE created_at >= date_trunc('month', now()) - ($1::int || ' months')::interval
       ),
       retenidos AS (
         SELECT DISTINCT a.patient_id
           FROM scheduling.appointment a
           JOIN cohortes c ON c.patient_id = a.patient_id
          WHERE a.status = 'attended' AND a.starts_at >= c.cohort_month + interval '1 month'
       )
       SELECT to_char(c.cohort_month, 'YYYY-MM') AS cohort_month,
              count(*)::int AS patients,
              count(r.patient_id)::int AS retained
         FROM cohortes c
         LEFT JOIN retenidos r ON r.patient_id = c.patient_id
        GROUP BY c.cohort_month
        ORDER BY c.cohort_month`,
      [months],
    );

    const cohorts = rows.map(
      (row: { cohort_month: string; patients: number; retained: number }) => ({
        cohortMonth: row.cohort_month,
        patients: row.patients,
        retained: row.retained,
        retainedPercent: percent(row.retained, row.patients),
      }),
    );

    return { cohorts };
  });
}

/**
 * Clientes en riesgo (REP-10): paciente activo sin turnos ni presupuestos en los últimos 360
 * días — mismo criterio que la "Cartera Pasiva" de SIAP (relevado en vivo, 2026-12-26).
 */
export async function clientsAtRisk(context: ReportsContext, branchId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT p.id AS patient_id, p.full_name AS patient_name,
              GREATEST(
                (SELECT max(a.starts_at) FROM scheduling.appointment a
                   WHERE a.tenant_id = p.tenant_id AND a.patient_id = p.id
                     AND ($1::uuid IS NULL OR a.branch_id = $1::uuid)),
                (SELECT max(q.created_at) FROM sales.quote q
                   WHERE q.tenant_id = p.tenant_id AND q.patient_id = p.id
                     AND ($1::uuid IS NULL OR q.branch_id = $1::uuid))
              ) AS last_activity_at
         FROM crm.patient p
        WHERE p.status = 'active'`,
      [branchId ?? null],
    );

    const corte = new Date(Date.now() - 360 * 24 * 60 * 60 * 1000);
    const patients = rows
      .filter(
        (row: { last_activity_at: string | null }) =>
          row.last_activity_at === null || new Date(row.last_activity_at) < corte,
      )
      .map(
        (row: { patient_id: string; patient_name: string; last_activity_at: string | null }) => ({
          patientId: row.patient_id,
          patientName: row.patient_name,
          lastActivityAt: row.last_activity_at
            ? new Date(row.last_activity_at).toISOString()
            : null,
        }),
      );

    return { count: patients.length, patients };
  });
}

/**
 * Ranking de clientes por facturación del período (REP-10): mismo dato que "Ranking de Clientes"
 * de SIAP, calculado sobre ventas convertidas.
 */
export async function revenueRanking(
  context: ReportsContext,
  period: Period,
  branchId?: string,
  limit = 20,
) {
  assertPeriod(period);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.patient_id, p.full_name AS patient_name, sum(s.total_minor) AS total_minor
         FROM sales.sale s
         JOIN crm.patient p ON p.tenant_id = s.tenant_id AND p.id = s.patient_id
        WHERE s.status = 'open'
          AND s.converted_at >= $1::date AND s.converted_at < ($2::date + interval '1 day')
          AND ($3::uuid IS NULL OR s.branch_id = $3::uuid)
        GROUP BY s.patient_id, p.full_name
        ORDER BY total_minor DESC
        LIMIT $4`,
      [period.from, period.to, branchId ?? null, Math.min(limit, 100)],
    );

    const ranking = rows.map(
      (row: { patient_id: string; patient_name: string; total_minor: string }, index: number) => ({
        rank: index + 1,
        patientId: row.patient_id,
        patientName: row.patient_name,
        totalMinor: String(row.total_minor),
      }),
    );

    return { period, ranking };
  });
}
