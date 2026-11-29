/**
 * Casos de uso de comisiones y liquidación.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { branchCashCode, ensureAccount, postJournal } from "@aurea/module-finance";
import {
  type AccrualRow,
  assertNotSettled,
  assertPeriodNotSettled,
  assertRule,
  assertSettleable,
  assertSettlementPayable,
  type CommissionRule,
  computeCommission,
  type RuleKind,
  type RuleScope,
  resolveRule,
  settlementPeriod,
  summarizeSettlement,
} from "../domain/commission.ts";

// finance.account restringe "kind" a una lista fija que ya incluye 'commission', lista para esto.
const COMMISSION_EXPENSE_CODE = "commission:expense";
export type SettlementPaymentMethod = "cash" | "transfer" | "other";

export interface StaffContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createRule(
  context: StaffContext,
  input: {
    professionalId: string;
    kind: RuleKind;
    value: bigint;
    scope?: RuleScope;
    serviceId?: string;
    categoryId?: string;
    validFrom?: string;
  },
): Promise<{ ruleId: string }> {
  const scope = input.scope ?? "all";
  assertRule({
    kind: input.kind,
    scope,
    value: input.value,
    serviceId: input.serviceId ?? null,
    categoryId: input.categoryId ?? null,
  });

  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO staff.commission_rule
         (tenant_id, id, professional_id, scope, service_id, category_id, kind, value, valid_from, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        context.tenantId,
        id,
        input.professionalId,
        scope,
        input.serviceId ?? null,
        input.categoryId ?? null,
        input.kind,
        input.value,
        input.validFrom ?? new Date().toISOString().slice(0, 10),
        context.userId ?? null,
      ],
    );
    return { ruleId: id };
  });
}

export async function listRules(context: StaffContext, professionalId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, professional_id, scope, service_id, category_id, kind, value,
              valid_from::text AS valid_from, valid_to::text AS valid_to
         FROM staff.commission_rule
        WHERE ($1::uuid IS NULL OR professional_id = $1::uuid)
        ORDER BY valid_from DESC`,
      [professionalId ?? null],
    );
    return rows.map((row: { value: string }) => ({ ...row, value: String(row.value) }));
  });
}

/**
 * Devenga la comisión de un turno atendido.
 *
 * Es idempotente por (turno, profesional): si se llama dos veces, la segunda no hace nada. Así el
 * consumo de un evento repetido no paga dos veces.
 */
export async function accrueForAppointment(
  context: StaffContext,
  appointmentId: string,
): Promise<{ entryId: string | null; amountMinor: string; skipped?: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.professional_id, a.status, a.price_minor,
              a.starts_at::date::text AS earned_on,
              a.service_id, s.category_id
         FROM scheduling.appointment a
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
        WHERE a.id = $1`,
      [appointmentId],
    );
    const turno = rows[0];
    if (!turno) throw new DomainError("NOT_FOUND", "el turno no existe", { appointmentId });

    if (turno.status !== "attended") {
      return { entryId: null, amountMinor: "0", skipped: `el turno está ${turno.status}` };
    }

    const yaDevengado = await tx.query(
      "SELECT id FROM staff.commission_entry WHERE appointment_id = $1 AND professional_id = $2",
      [appointmentId, turno.professional_id],
    );
    if (yaDevengado.rows[0]) {
      return {
        entryId: yaDevengado.rows[0].id as string,
        amountMinor: "0",
        skipped: "ya devengado",
      };
    }

    const reglas = await tx.query(
      `SELECT id, scope, service_id, category_id, kind, value,
              valid_from::text AS valid_from, valid_to::text AS valid_to
         FROM staff.commission_rule WHERE professional_id = $1`,
      [turno.professional_id],
    );
    const rules: CommissionRule[] = reglas.rows.map(
      (row: {
        id: string;
        scope: RuleScope;
        service_id: string | null;
        category_id: string | null;
        kind: RuleKind;
        value: string;
        valid_from: string;
        valid_to: string | null;
      }) => ({
        id: row.id,
        scope: row.scope,
        serviceId: row.service_id,
        categoryId: row.category_id,
        kind: row.kind,
        value: BigInt(row.value),
        validFrom: row.valid_from,
        validTo: row.valid_to,
      }),
    );

    const regla = resolveRule(rules, {
      onDate: turno.earned_on,
      serviceId: turno.service_id,
      categoryId: turno.category_id,
    });

    const base = BigInt(turno.price_minor);
    const comision = computeCommission(base, regla);

    if (comision === 0n) {
      return { entryId: null, amountMinor: "0", skipped: "sin regla de comisión aplicable" };
    }

    const entryId = uuidv7();
    await tx.query(
      `INSERT INTO staff.commission_entry
         (tenant_id, id, professional_id, appointment_id, rule_id, base_minor, amount_minor, earned_on, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        entryId,
        turno.professional_id,
        appointmentId,
        regla?.id ?? null,
        base,
        comision,
        turno.earned_on,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "staff.commission.accrued",
        tenantId: context.tenantId,
        payload: {
          entryId,
          professionalId: turno.professional_id,
          appointmentId,
          amountMinor: comision.toString(),
        },
      }),
    );

    return { entryId, amountMinor: comision.toString() };
  });
}

/** Comisiones pendientes de un profesional. */
export async function pendingCommissions(context: StaffContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, appointment_id, base_minor, amount_minor, earned_on::text AS earned_on
         FROM staff.commission_entry
        WHERE professional_id = $1 AND status = 'accrued'
        ORDER BY earned_on`,
      [professionalId],
    );
    return rows.map((row: { base_minor: string; amount_minor: string }) => ({
      ...row,
      baseMinor: String(row.base_minor),
      amountMinor: String(row.amount_minor),
    }));
  });
}

/**
 * Liquida las comisiones pendientes de un período.
 * Marca los devengos como liquidados y emite un comprobante inmutable.
 */
export async function settle(
  context: StaffContext,
  input: { professionalId: string; month: string; half: 1 | 2 },
) {
  const periodo = settlementPeriod(input.month, input.half);

  return withTenantTx(context, async (tx) => {
    const liquidadas = await tx.query(
      `SELECT period_start::text AS start, period_end::text AS "end"
         FROM staff.settlement
        WHERE professional_id = $1 AND status <> 'void'`,
      [input.professionalId],
    );
    assertPeriodNotSettled(liquidadas.rows as { start: string; end: string }[], periodo);

    const { rows } = await tx.query(
      `SELECT id, appointment_id, base_minor, amount_minor, earned_on::text AS earned_on, status
         FROM staff.commission_entry
        WHERE professional_id = $1 AND status = 'accrued'
          AND earned_on >= $2::date AND earned_on <= $3::date
        FOR UPDATE`,
      [input.professionalId, periodo.start, periodo.end],
    );

    for (const fila of rows) {
      assertNotSettled(fila.status as string);
    }

    const devengos: AccrualRow[] = rows.map(
      (row: {
        appointment_id: string;
        base_minor: string;
        amount_minor: string;
        earned_on: string;
      }) => ({
        appointmentId: row.appointment_id,
        baseMinor: BigInt(row.base_minor),
        amountMinor: BigInt(row.amount_minor),
        earnedOn: row.earned_on,
      }),
    );

    assertSettleable(devengos, periodo);
    const resumen = summarizeSettlement(devengos);

    const settlementId = uuidv7();
    await tx.query(
      `INSERT INTO staff.settlement
         (tenant_id, id, professional_id, period_start, period_end, total_minor, detail, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        settlementId,
        input.professionalId,
        periodo.start,
        periodo.end,
        resumen.totalMinor,
        JSON.stringify(
          resumen.entries.map((entry) => ({
            appointmentId: entry.appointmentId,
            amountMinor: entry.amountMinor.toString(),
          })),
        ),
        context.userId ?? null,
      ],
    );

    await tx.query(
      `UPDATE staff.commission_entry
          SET status = 'settled', settlement_id = $2, updated_at = now(), version = version + 1
        WHERE professional_id = $1 AND status = 'accrued'
          AND earned_on >= $3::date AND earned_on <= $4::date`,
      [input.professionalId, settlementId, periodo.start, periodo.end],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "staff.settlement.issued",
        tenantId: context.tenantId,
        payload: {
          settlementId,
          professionalId: input.professionalId,
          totalMinor: resumen.totalMinor.toString(),
          count: resumen.count,
        },
      }),
    );

    return {
      settlementId,
      period: periodo,
      totalMinor: resumen.totalMinor.toString(),
      count: resumen.count,
    };
  });
}

export async function listSettlements(context: StaffContext, professionalId?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT s.id, s.professional_id, s.period_start::text AS period_start,
              s.period_end::text AS period_end, s.total_minor, s.currency,
              CASE WHEN sp.id IS NOT NULL THEN 'paid' ELSE s.status END AS status,
              sp.method AS payment_method, sp.paid_at::text AS paid_at
         FROM staff.settlement s
         LEFT JOIN staff.settlement_payment sp
           ON sp.tenant_id = s.tenant_id AND sp.settlement_id = s.id
        WHERE ($1::uuid IS NULL OR s.professional_id = $1::uuid)
        ORDER BY s.period_start DESC LIMIT 50`,
      [professionalId ?? null],
    );
    return rows.map((row: { total_minor: string }) => ({
      ...row,
      totalMinor: String(row.total_minor),
    }));
  });
}

/**
 * Paga una liquidación emitida: asienta el gasto contra caja o banco y deja el comprobante del
 * pago. La liquidación en sí no se toca (es inmutable); el pago es un hecho aparte.
 */
export async function paySettlement(
  context: StaffContext,
  settlementId: string,
  input: { method: SettlementPaymentMethod },
): Promise<{ settlementId: string; journalEntryId: string; paidAt: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, professional_id, total_minor, currency
         FROM staff.settlement WHERE id = $1`,
      [settlementId],
    );
    const liquidacion = rows[0];
    if (!liquidacion) {
      throw new DomainError("NOT_FOUND", "la liquidación no existe", { settlementId });
    }

    const pagoPrevio = await tx.query(
      "SELECT id FROM staff.settlement_payment WHERE settlement_id = $1",
      [settlementId],
    );
    assertSettlementPayable(Boolean(pagoPrevio.rows[0]));

    const profesional = await tx.query(
      "SELECT branch_id FROM scheduling.professional WHERE id = $1",
      [liquidacion.professional_id],
    );
    const branchId = profesional.rows[0]?.branch_id as string | undefined;
    if (!branchId) {
      throw new DomainError("PRECONDITION_FAILED", "el profesional no tiene sucursal asignada", {
        professionalId: liquidacion.professional_id,
      });
    }

    if (input.method === "cash") {
      const caja = await tx.query(
        "SELECT id FROM finance.cash_session WHERE branch_id = $1 AND status = 'open'",
        [branchId],
      );
      if (!caja.rows[0]) {
        throw new DomainError("PRECONDITION_FAILED", "no hay una caja abierta en esta sucursal");
      }
    }

    const totalMinor = BigInt(liquidacion.total_minor);
    const currency = liquidacion.currency as string;

    const gastos = await ensureAccount(tx, context.tenantId, {
      kind: "commission",
      code: COMMISSION_EXPENSE_CODE,
      currency,
    });
    const contrapartida = await ensureAccount(tx, context.tenantId, {
      kind: input.method === "cash" ? "cash" : "bank",
      code: input.method === "cash" ? branchCashCode(branchId) : `bank:${input.method}`,
      branchId,
      currency,
    });

    const { entryId } = await postJournal(tx, context.tenantId, {
      kind: "commission_payment",
      sourceType: "settlement",
      sourceId: settlementId,
      currency,
      memo: "Pago de comisión",
      idempotencyKey: `settlement-payment:${settlementId}`,
      lines: [
        { accountId: gastos, debitMinor: totalMinor, creditMinor: 0n },
        { accountId: contrapartida, debitMinor: 0n, creditMinor: totalMinor },
      ],
    });

    const paymentId = uuidv7();
    const pago = await tx.query(
      `INSERT INTO staff.settlement_payment
         (tenant_id, id, settlement_id, journal_entry_id, method, amount_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING paid_at::text AS paid_at`,
      [
        context.tenantId,
        paymentId,
        settlementId,
        entryId,
        input.method,
        totalMinor,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "staff.settlement.paid",
        tenantId: context.tenantId,
        payload: {
          settlementId,
          journalEntryId: entryId,
          method: input.method,
          amountMinor: totalMinor.toString(),
        },
      }),
    );

    return { settlementId, journalEntryId: entryId, paidAt: pago.rows[0].paid_at as string };
  });
}
