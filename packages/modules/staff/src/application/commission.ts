/**
 * Casos de uso de comisiones y liquidación.
 */

import { publishEvent, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  type AccrualRow,
  assertNotSettled,
  assertPeriodNotSettled,
  assertRule,
  assertSettleable,
  type CommissionRule,
  computeCommission,
  type RuleKind,
  type RuleScope,
  resolveRule,
  settlementPeriod,
  summarizeSettlement,
} from "../domain/commission.ts";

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
      `SELECT id, professional_id, period_start::text AS period_start, period_end::text AS period_end,
              total_minor, currency, status, paid_at
         FROM staff.settlement
        WHERE ($1::uuid IS NULL OR professional_id = $1::uuid)
        ORDER BY period_start DESC LIMIT 50`,
      [professionalId ?? null],
    );
    return rows.map((row: { total_minor: string }) => ({
      ...row,
      totalMinor: String(row.total_minor),
    }));
  });
}
