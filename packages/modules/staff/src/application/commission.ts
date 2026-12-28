/**
 * Casos de uso de comisiones y liquidación.
 */

import type { Tx } from "@aurea/db";
import { publishEvent, withTenantTx } from "@aurea/db";
import {
  createEvent,
  DomainError,
  decodeCursor,
  encodeCursor,
  type TenantId,
  type UserId,
  uuidv7,
} from "@aurea/kernel";
import { branchCashCode, ensureAccount, postJournal } from "@aurea/module-finance";
import {
  type AccrualRow,
  assertFeeRate,
  assertNotSettled,
  assertPeriodNotSettled,
  assertReversible,
  assertRule,
  assertSettleable,
  assertSettlementPayable,
  type CommissionRule,
  type Concept,
  computeCommission,
  type FeeRate,
  type RuleKind,
  type RuleScope,
  resolveFeeRate,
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

interface AccrualResult {
  entryId: string | null;
  amountMinor: string;
  skipped?: string;
}

/**
 * Devenga un concepto (comisión, derivador u honorario) para un profesional sobre un turno.
 * Idempotente por (turno, profesional, concepto): si ya existe, no hace nada.
 */
async function devengarConcepto(
  tx: Tx,
  context: StaffContext,
  input: {
    appointmentId: string;
    professionalId: string;
    concept: Concept;
    baseMinor: bigint;
    amountMinor: bigint;
    ruleId: string | null;
    earnedOn: string;
  },
): Promise<AccrualResult> {
  const yaDevengado = await tx.query(
    "SELECT id FROM staff.commission_entry WHERE appointment_id = $1 AND professional_id = $2 AND concept = $3",
    [input.appointmentId, input.professionalId, input.concept],
  );
  if (yaDevengado.rows[0]) {
    return { entryId: yaDevengado.rows[0].id as string, amountMinor: "0", skipped: "ya devengado" };
  }

  if (input.amountMinor === 0n) {
    return { entryId: null, amountMinor: "0", skipped: "sin monto a devengar" };
  }

  const entryId = uuidv7();
  await tx.query(
    `INSERT INTO staff.commission_entry
       (tenant_id, id, professional_id, appointment_id, rule_id, concept, base_minor, amount_minor, earned_on, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      context.tenantId,
      entryId,
      input.professionalId,
      input.appointmentId,
      input.ruleId,
      input.concept,
      input.baseMinor,
      input.amountMinor,
      input.earnedOn,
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
        professionalId: input.professionalId,
        appointmentId: input.appointmentId,
        concept: input.concept,
        amountMinor: input.amountMinor.toString(),
      },
    }),
  );

  return { entryId, amountMinor: input.amountMinor.toString() };
}

async function reglasDe(tx: Tx, professionalId: string): Promise<CommissionRule[]> {
  const { rows } = await tx.query(
    `SELECT id, scope, service_id, category_id, kind, value,
            valid_from::text AS valid_from, valid_to::text AS valid_to
       FROM staff.commission_rule WHERE professional_id = $1`,
    [professionalId],
  );
  return rows.map(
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
}

/**
 * Devenga la comisión de un turno atendido: la de quien atendió, la de su derivador si tiene uno
 * asignado (`staff.appointment_referral`, CMS-02) y el honorario por categoría si corresponde
 * (`staff.professional_category` + `staff.fee_rate`, CMS-06).
 *
 * Es idempotente por (turno, profesional, concepto): si se llama dos veces, la segunda no hace
 * nada. Así el consumo de un evento repetido no paga dos veces.
 */
export async function accrueForAppointment(
  context: StaffContext,
  appointmentId: string,
): Promise<AccrualResult & { referral?: AccrualResult; fee?: AccrualResult }> {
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

    const base = BigInt(turno.price_minor);
    const reglasPropias = await reglasDe(tx, turno.professional_id);
    const regla = resolveRule(reglasPropias, {
      onDate: turno.earned_on,
      serviceId: turno.service_id,
      categoryId: turno.category_id,
    });
    const comision = computeCommission(base, regla);
    const resultado = await devengarConcepto(tx, context, {
      appointmentId,
      professionalId: turno.professional_id,
      concept: "commission",
      baseMinor: base,
      amountMinor: comision,
      ruleId: regla?.id ?? null,
      earnedOn: turno.earned_on,
    });
    if (resultado.skipped === "sin monto a devengar") {
      resultado.skipped = "sin regla de comisión aplicable";
    }

    const salida: AccrualResult & { referral?: AccrualResult; fee?: AccrualResult } = resultado;

    const derivacion = await tx.query(
      "SELECT referred_by_id FROM staff.appointment_referral WHERE appointment_id = $1",
      [appointmentId],
    );
    const referredById = derivacion.rows[0]?.referred_by_id as string | undefined;
    if (referredById && referredById !== turno.professional_id) {
      const reglasDerivador = await reglasDe(tx, referredById);
      const reglaDerivador = resolveRule(reglasDerivador, {
        onDate: turno.earned_on,
        serviceId: turno.service_id,
        categoryId: turno.category_id,
      });
      const comisionDerivador = computeCommission(base, reglaDerivador);
      salida.referral = await devengarConcepto(tx, context, {
        appointmentId,
        professionalId: referredById,
        concept: "referral",
        baseMinor: base,
        amountMinor: comisionDerivador,
        ruleId: reglaDerivador?.id ?? null,
        earnedOn: turno.earned_on,
      });
    }

    const categoria = await tx.query(
      "SELECT category FROM staff.professional_category WHERE professional_id = $1",
      [turno.professional_id],
    );
    const category = categoria.rows[0]?.category as string | undefined;
    if (category) {
      const tarifas = await tx.query(
        `SELECT id, value_minor, valid_from::text AS valid_from, valid_to::text AS valid_to
           FROM staff.fee_rate WHERE category = $1`,
        [category],
      );
      const rates: FeeRate[] = tarifas.rows.map(
        (row: {
          id: string;
          value_minor: string;
          valid_from: string;
          valid_to: string | null;
        }) => ({
          id: row.id,
          category,
          valueMinor: BigInt(row.value_minor),
          validFrom: row.valid_from,
          validTo: row.valid_to,
        }),
      );
      const tarifa = resolveFeeRate(rates, { onDate: turno.earned_on, category });
      if (tarifa) {
        salida.fee = await devengarConcepto(tx, context, {
          appointmentId,
          professionalId: turno.professional_id,
          concept: "fee",
          baseMinor: tarifa.valueMinor,
          amountMinor: tarifa.valueMinor,
          ruleId: null,
          earnedOn: turno.earned_on,
        });
      }
    }

    return salida;
  });
}

/** Asigna o cambia el derivador de un turno (CMS-02). */
export async function setAppointmentReferral(
  context: StaffContext,
  appointmentId: string,
  referredById: string,
): Promise<{ appointmentId: string; referredById: string }> {
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO staff.appointment_referral (tenant_id, appointment_id, referred_by_id, created_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, appointment_id)
       DO UPDATE SET referred_by_id = $3, created_by = $4, created_at = now()`,
      [context.tenantId, appointmentId, referredById, context.userId ?? null],
    );
    return { appointmentId, referredById };
  });
}

/** Fija la categoría de un profesional, de la que depende su honorario por sesión (CMS-06). */
export async function setProfessionalCategory(
  context: StaffContext,
  professionalId: string,
  category: string,
): Promise<{ professionalId: string; category: string }> {
  return withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO staff.professional_category (tenant_id, professional_id, category, updated_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, professional_id)
       DO UPDATE SET category = $3, updated_by = $4, updated_at = now()`,
      [context.tenantId, professionalId, category, context.userId ?? null],
    );
    return { professionalId, category };
  });
}

export async function createFeeRate(
  context: StaffContext,
  input: { category: string; valueMinor: bigint; validFrom?: string },
): Promise<{ feeRateId: string }> {
  assertFeeRate({ category: input.category, valueMinor: input.valueMinor });
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO staff.fee_rate (tenant_id, id, category, value_minor, valid_from, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        context.tenantId,
        id,
        input.category,
        input.valueMinor,
        input.validFrom ?? new Date().toISOString().slice(0, 10),
        context.userId ?? null,
      ],
    );
    return { feeRateId: id };
  });
}

export async function listFeeRates(context: StaffContext, category?: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, category, value_minor, valid_from::text AS valid_from, valid_to::text AS valid_to
         FROM staff.fee_rate
        WHERE ($1::text IS NULL OR category = $1)
        ORDER BY valid_from DESC`,
      [category ?? null],
    );
    return rows.map((row: { value_minor: string }) => ({
      ...row,
      valueMinor: String(row.value_minor),
    }));
  });
}

/**
 * Revierte una comisión devengada (CMS-04): queda con su motivo y fecha, no desaparece, y ya no
 * cuenta como pendiente para liquidar. Una liquidada necesita un ajuste posterior, no esta vía.
 */
export async function reverseCommission(
  context: StaffContext,
  entryId: string,
  reason: string,
): Promise<{ entryId: string; status: "reversed" }> {
  if (!reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "revertir una comisión necesita un motivo");
  }
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query("SELECT id, status FROM staff.commission_entry WHERE id = $1", [
      entryId,
    ]);
    const entrada = rows[0];
    if (!entrada) throw new DomainError("NOT_FOUND", "la comisión no existe", { entryId });

    assertReversible(entrada.status as string);

    await tx.query(
      `UPDATE staff.commission_entry
          SET status = 'reversed', reversed_at = now(), reversed_reason = $2,
              updated_at = now(), version = version + 1
        WHERE id = $1`,
      [entryId, reason],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "staff.commission.reversed",
        tenantId: context.tenantId,
        payload: { entryId, reason },
      }),
    );

    return { entryId, status: "reversed" as const };
  });
}

/** Consulta agregada de comisiones por período, persona y concepto (CMS-07). */
export async function commissionsReport(
  context: StaffContext,
  input: { from: string; to: string; professionalId?: string; concept?: Concept },
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT ce.id, ce.professional_id, p.full_name AS professional_name, p.branch_id,
              ce.appointment_id, ce.concept, ce.base_minor, ce.amount_minor, ce.status,
              ce.earned_on::text AS earned_on
         FROM staff.commission_entry ce
         JOIN scheduling.professional p ON p.tenant_id = ce.tenant_id AND p.id = ce.professional_id
        WHERE ce.earned_on >= $1::date AND ce.earned_on <= $2::date
          AND ce.status <> 'reversed'
          AND ($3::uuid IS NULL OR ce.professional_id = $3::uuid)
          AND ($4::text IS NULL OR ce.concept = $4)
        ORDER BY ce.earned_on, p.full_name`,
      [input.from, input.to, input.professionalId ?? null, input.concept ?? null],
    );
    const filas = rows.map((row: { base_minor: string; amount_minor: string }) => ({
      ...row,
      baseMinor: String(row.base_minor),
      amountMinor: String(row.amount_minor),
    }));
    const totalMinor = filas.reduce(
      (suma: bigint, fila: { amount_minor: string }) => suma + BigInt(fila.amount_minor),
      0n,
    );
    return { rows: filas, totalMinor: totalMinor.toString(), count: filas.length };
  });
}

/** Comisiones pendientes de un profesional. */
export async function pendingCommissions(context: StaffContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, appointment_id, concept, base_minor, amount_minor, earned_on::text AS earned_on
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

interface SettlementCursor {
  [key: string]: string;
  p: string; // period_start de la última fila de la página anterior
  i: string; // id, desempate de `period_start` repetido
}

/** Liquidaciones de un profesional (o todas), paginadas por cursor (RT-10, HU-148). */
export async function listSettlements(
  context: StaffContext,
  professionalId?: string,
  page: { limit?: number; cursor?: string } = {},
) {
  const limit = Math.min(Math.max(page.limit ?? 50, 1), 200);
  const desde = page.cursor ? decodeCursor<SettlementCursor>(page.cursor) : null;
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
          AND ($3::text IS NULL OR (s.period_start, s.id) < ($3::date, $4::uuid))
        ORDER BY s.period_start DESC, s.id DESC
        LIMIT $2`,
      [professionalId ?? null, limit, desde?.p ?? null, desde?.i ?? null],
    );
    const settlements = rows.map((row: { total_minor: string }) => ({
      ...row,
      totalMinor: String(row.total_minor),
    }));
    const ultima = rows.at(-1) as { period_start: string; id: string } | undefined;
    const nextCursor =
      rows.length === limit && ultima
        ? encodeCursor({ p: ultima.period_start, i: ultima.id })
        : null;
    return { settlements, nextCursor };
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
      code: input.method === "cash" ? branchCashCode(branchId, currency) : `bank:${input.method}`,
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

// ---------------------------------------------------------------- objetivos comerciales (RRH-06, HU-045)

export async function setSalesTarget(
  context: StaffContext,
  input: { professionalId: string; periodStart: string; periodEnd: string; targetMinor: bigint },
): Promise<{ id: string }> {
  if (input.targetMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el objetivo debe ser mayor que cero");
  }
  if (input.periodEnd < input.periodStart) {
    throw new DomainError("VALIDATION_FAILED", "el fin del período debe ser posterior al inicio");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO staff.sales_target
         (tenant_id, id, professional_id, period_start, period_end, target_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        context.tenantId,
        id,
        input.professionalId,
        input.periodStart,
        input.periodEnd,
        input.targetMinor,
        context.userId ?? null,
      ],
    );
    return { id };
  });
}

/**
 * El avance nunca se guarda: se calcula en esta misma consulta, suma de `base_minor` (la venta
 * atribuida, no la comisión) de las entradas no reversadas de ese profesional dentro del período.
 */
export async function listSalesTargets(context: StaffContext, professionalId: string) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT t.id, t.period_start::text AS period_start, t.period_end::text AS period_end,
              t.target_minor,
              coalesce((
                SELECT sum(ce.base_minor) FROM staff.commission_entry ce
                 WHERE ce.professional_id = t.professional_id
                   AND ce.status <> 'reversed'
                   AND ce.earned_on BETWEEN t.period_start AND t.period_end
              ), 0) AS achieved_minor
         FROM staff.sales_target t
        WHERE t.professional_id = $1
        ORDER BY t.period_start DESC`,
      [professionalId],
    );
    return rows.map(
      (row: { target_minor: string; achieved_minor: string; [key: string]: unknown }) => ({
        ...row,
        percentage: Math.round((Number(row.achieved_minor) / Number(row.target_minor)) * 100),
      }),
    );
  });
}
