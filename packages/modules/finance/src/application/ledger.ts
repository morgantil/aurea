/**
 * Casos de uso de finanzas: asientos, cuenta corriente y caja.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  assertBalanced,
  assertCashOpen,
  assertCloseAllowed,
  assertCostBps,
  balanceOf,
  branchCashCode,
  cashDifference,
  expectedCash,
  feeAccountCode,
  financialCost,
  isPaymentMethodAvailable,
  type JournalLineInput,
  patientAccountCode,
  REVENUE_CODE,
} from "../domain/ledger.ts";

export interface FinanceContext {
  tenantId: TenantId;
  userId?: UserId;
}

/**
 * Busca o crea una cuenta. Las cuentas son un catálogo estable, no datos de movimiento.
 *
 * `currency` es obligatoria (HU-149): la columna tiene un valor por defecto `'ARS'` en la base
 * (migración ya aplicada, no se toca), pero esta función nunca confía en ese default — siempre
 * escribe la moneda que le llegó explícita.
 */
export async function ensureAccount(
  tx: Tx,
  tenantId: TenantId,
  input: { kind: string; code: string; patientId?: string; branchId?: string; currency: string },
): Promise<string> {
  const existente = await tx.query("SELECT id FROM finance.account WHERE kind = $1 AND code = $2", [
    input.kind,
    input.code,
  ]);
  if (existente.rows[0]) return existente.rows[0].id as string;

  const id = uuidv7();
  await tx.query(
    `INSERT INTO finance.account (tenant_id, id, kind, code, patient_id, branch_id, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      tenantId,
      id,
      input.kind,
      input.code,
      input.patientId ?? null,
      input.branchId ?? null,
      input.currency,
    ],
  );
  return id;
}

/**
 * Escribe un asiento. Valida el balance antes de tocar la base y usa la clave de idempotencia para
 * que un reintento no duplique el movimiento.
 */
export async function postJournal(
  tx: Tx,
  tenantId: TenantId,
  input: {
    kind: string;
    sourceType?: string;
    sourceId?: string;
    occurredAt?: string;
    currency: string;
    memo?: string;
    reversalOf?: string;
    idempotencyKey?: string;
    lines: JournalLineInput[];
  },
): Promise<{ entryId: string; duplicated: boolean }> {
  assertBalanced(input.lines);

  if (input.idempotencyKey) {
    const previo = await tx.query(
      "SELECT id FROM finance.journal_entry WHERE idempotency_key = $1",
      [input.idempotencyKey],
    );
    if (previo.rows[0]) return { entryId: previo.rows[0].id as string, duplicated: true };
  }

  const entryId = uuidv7();
  await tx.query(
    `INSERT INTO finance.journal_entry
       (tenant_id, id, kind, source_type, source_id, occurred_at, currency, memo, reversal_of, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      tenantId,
      entryId,
      input.kind,
      input.sourceType ?? null,
      input.sourceId ?? null,
      input.occurredAt ?? new Date().toISOString(),
      input.currency,
      input.memo ?? null,
      input.reversalOf ?? null,
      input.idempotencyKey ?? null,
    ],
  );

  for (const linea of input.lines) {
    await tx.query(
      `INSERT INTO finance.journal_line (tenant_id, entry_id, account_id, debit_minor, credit_minor)
       VALUES ($1, $2, $3, $4, $5)`,
      [tenantId, entryId, linea.accountId, linea.debitMinor, linea.creditMinor],
    );
  }

  return { entryId, duplicated: false };
}

/** Cargo al cliente por una venta: debita su cuenta y acredita ingresos. */
export async function chargeForSale(
  context: FinanceContext,
  input: { saleId: string; patientId: string; totalMinor: bigint; currency: string },
): Promise<{ entryId: string }> {
  const { currency } = input;
  return withTenantTx(context, async (tx) => {
    const paciente = await ensureAccount(tx, context.tenantId, {
      kind: "patient",
      code: patientAccountCode(input.patientId, currency),
      patientId: input.patientId,
      currency,
    });
    const ingresos = await ensureAccount(tx, context.tenantId, {
      kind: "revenue",
      code: REVENUE_CODE,
      currency,
    });

    const { entryId } = await postJournal(tx, context.tenantId, {
      kind: "sale",
      sourceType: "sale",
      sourceId: input.saleId,
      currency,
      memo: "Venta",
      idempotencyKey: `sale:${input.saleId}`,
      lines: [
        { accountId: paciente, debitMinor: input.totalMinor, creditMinor: 0n },
        { accountId: ingresos, debitMinor: 0n, creditMinor: input.totalMinor },
      ],
    });
    return { entryId };
  });
}

/**
 * Cargo genérico a la cuenta del cliente por un concepto que no es una venta (AGE-15, HU-091:
 * penalidad por cancelación fuera de plazo). Mismo asiento que `chargeForSale`, con `sourceType`
 * propio para no mezclar conceptos en la cuenta corriente.
 */
export async function chargePenalty(
  context: FinanceContext,
  input: {
    sourceType: string;
    sourceId: string;
    patientId: string;
    amountMinor: bigint;
    memo: string;
    currency: string;
  },
): Promise<{ entryId: string }> {
  const { currency } = input;
  return withTenantTx(context, async (tx) => {
    const paciente = await ensureAccount(tx, context.tenantId, {
      kind: "patient",
      code: patientAccountCode(input.patientId, currency),
      patientId: input.patientId,
      currency,
    });
    const ingresos = await ensureAccount(tx, context.tenantId, {
      kind: "revenue",
      code: REVENUE_CODE,
      currency,
    });

    const { entryId } = await postJournal(tx, context.tenantId, {
      kind: "penalty",
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      currency,
      memo: input.memo,
      idempotencyKey: `${input.sourceType}:${input.sourceId}`,
      lines: [
        { accountId: paciente, debitMinor: input.amountMinor, creditMinor: 0n },
        { accountId: ingresos, debitMinor: 0n, creditMinor: input.amountMinor },
      ],
    });
    return { entryId };
  });
}

/** Cobro: debita caja o banco según el medio y acredita la cuenta del cliente. */
export async function registerPayment(
  context: FinanceContext,
  input: {
    patientId: string;
    branchId: string;
    method: "cash" | "card" | "transfer" | "other" | "online";
    amountMinor: bigint;
    currency: string;
    idempotencyKey?: string;
  },
): Promise<{ paymentId: string; entryId: string; costMinor: string }> {
  if (input.amountMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el importe del cobro debe ser mayor que cero");
  }

  return withTenantTx(context, async (tx) => {
    const { rows: sucursalesDelMedio } = await tx.query(
      "SELECT branch_id FROM finance.payment_method_branch WHERE method = $1",
      [input.method],
    );
    if (
      !isPaymentMethodAvailable(
        sucursalesDelMedio.map((row: { branch_id: string }) => row.branch_id),
        input.branchId,
      )
    ) {
      throw new DomainError(
        "PRECONDITION_FAILED",
        `el medio "${input.method}" no está habilitado en esta sucursal`,
        { method: input.method, branchId: input.branchId },
      );
    }

    // si es efectivo, la caja tiene que estar abierta
    let cajaId: string | null = null;
    if (input.method === "cash") {
      const { rows } = await tx.query(
        "SELECT id, status FROM finance.cash_session WHERE branch_id = $1 AND status = 'open'",
        [input.branchId],
      );
      if (!rows[0]) {
        throw new DomainError(
          "PRECONDITION_FAILED",
          "la caja de esta sucursal está cerrada: reabrila si tenés permiso, o abrí una nueva",
        );
      }
      assertCashOpen(rows[0].status as "open" | "closed");
      cajaId = rows[0].id as string;
    }

    const { currency } = input;
    const paciente = await ensureAccount(tx, context.tenantId, {
      kind: "patient",
      code: patientAccountCode(input.patientId, currency),
      patientId: input.patientId,
      currency,
    });
    const contrapartida = await ensureAccount(tx, context.tenantId, {
      kind: input.method === "cash" ? "cash" : "bank",
      code:
        input.method === "cash" ? branchCashCode(input.branchId, currency) : `bank:${input.method}`,
      branchId: input.branchId,
      currency,
    });

    const paymentId = uuidv7();
    await tx.query(
      `INSERT INTO finance.payment
         (tenant_id, id, patient_id, branch_id, cash_session_id, method, amount_minor, currency, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        paymentId,
        input.patientId,
        input.branchId,
        cajaId,
        input.method,
        input.amountMinor,
        currency,
        context.userId ?? null,
      ],
    );

    const { entryId } = await postJournal(tx, context.tenantId, {
      kind: "payment",
      sourceType: "payment",
      sourceId: paymentId,
      currency,
      memo: `Cobro ${input.method}`,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      lines: [
        { accountId: contrapartida, debitMinor: input.amountMinor, creditMinor: 0n },
        { accountId: paciente, debitMinor: 0n, creditMinor: input.amountMinor },
      ],
    });

    // costo financiero del medio (FIN-07): asiento propio, aparte del cobro — lo que el cliente
    // pagó no cambia, lo que el negocio neta en el banco sí.
    const { rows: costoConfigurado } = await tx.query(
      "SELECT cost_bps FROM finance.payment_method_config WHERE method = $1",
      [input.method],
    );
    const costBps = costoConfigurado[0] ? Number(costoConfigurado[0].cost_bps) : 0;
    const costMinor = financialCost(costBps, input.amountMinor);
    if (costMinor > 0n) {
      const cuentaCosto = await ensureAccount(tx, context.tenantId, {
        kind: "fee",
        code: feeAccountCode(input.method),
        currency,
      });
      await postJournal(tx, context.tenantId, {
        kind: "fee",
        sourceType: "payment",
        sourceId: paymentId,
        currency,
        memo: `Costo financiero ${input.method}`,
        lines: [
          { accountId: cuentaCosto, debitMinor: costMinor, creditMinor: 0n },
          { accountId: contrapartida, debitMinor: 0n, creditMinor: costMinor },
        ],
      });
    }

    await publishEvent(
      tx,
      createEvent({
        type: "finance.payment.registered",
        tenantId: context.tenantId,
        payload: {
          paymentId,
          patientId: input.patientId,
          amountMinor: input.amountMinor.toString(),
          method: input.method,
          costMinor: costMinor.toString(),
        },
      }),
    );

    return { paymentId, entryId, costMinor: costMinor.toString() };
  });
}

/**
 * Reembolso (`COB-06`, `HU-060`): espejo exacto de `registerPayment` — debita la contrapartida
 * (banco/caja según el medio del pago original) y acredita de vuelta la cuenta del cliente, por
 * el importe reembolsado. No toca `finance.payment`: el estado del intento de pago online es
 * responsabilidad de `payments.payment_intent`, no de este asiento.
 */
export async function refundPayment(
  context: FinanceContext,
  input: { paymentId: string; amountMinor: bigint; reason: string; idempotencyKey?: string },
): Promise<{ entryId: string }> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "un reembolso necesita un motivo");
  }
  if (input.amountMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el importe del reembolso debe ser mayor que cero");
  }

  return withTenantTx(context, async (tx) => {
    const pago = await tx.query(
      "SELECT patient_id, branch_id, method, currency FROM finance.payment WHERE id = $1",
      [input.paymentId],
    );
    const fila = pago.rows[0];
    if (!fila) {
      throw new DomainError("NOT_FOUND", "el pago no existe", { paymentId: input.paymentId });
    }
    // la moneda del reembolso es la del pago original (HU-149): no se vuelve a resolver la del
    // tenant — si cambió desde entonces, este asiento igual tiene que cerrar con la cuenta en la
    // que se cargó el cobro.
    const currency = fila.currency as string;

    const paciente = await ensureAccount(tx, context.tenantId, {
      kind: "patient",
      code: patientAccountCode(fila.patient_id as string, currency),
      patientId: fila.patient_id as string,
      currency,
    });
    const contrapartida = await ensureAccount(tx, context.tenantId, {
      kind: fila.method === "cash" ? "cash" : "bank",
      code:
        fila.method === "cash"
          ? branchCashCode(fila.branch_id as string, currency)
          : `bank:${fila.method}`,
      branchId: fila.branch_id as string,
      currency,
    });

    const { entryId } = await postJournal(tx, context.tenantId, {
      kind: "refund",
      sourceType: "payment",
      sourceId: input.paymentId,
      currency,
      memo: `Reembolso: ${input.reason}`,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      lines: [
        { accountId: contrapartida, debitMinor: 0n, creditMinor: input.amountMinor },
        { accountId: paciente, debitMinor: input.amountMinor, creditMinor: 0n },
      ],
    });

    await publishEvent(
      tx,
      createEvent({
        type: "finance.payment.refunded",
        tenantId: context.tenantId,
        payload: {
          paymentId: input.paymentId,
          amountMinor: input.amountMinor.toString(),
          reason: input.reason,
        },
      }),
    );

    return { entryId };
  });
}

/** Saldo del cliente y sus últimos movimientos. */
export async function accountStatement(
  context: FinanceContext,
  patientId: string,
  limit = 50,
  restrictToOwner?: string,
) {
  await assertPatientInCartera(context, patientId, restrictToOwner);
  return withTenantTx(context, async (tx) => {
    const cuenta = await tx.query(
      "SELECT id FROM finance.account WHERE kind = 'patient' AND patient_id = $1",
      [patientId],
    );
    if (!cuenta.rows[0]) {
      return { balanceMinor: "0", movements: [] };
    }
    const accountId = cuenta.rows[0].id as string;

    const { rows } = await tx.query(
      `SELECT l.debit_minor, l.credit_minor, e.kind, e.occurred_at, e.memo, e.id AS entry_id,
              e.source_type, e.source_id, p.status AS payment_status
         FROM finance.journal_line l
         JOIN finance.journal_entry e ON e.tenant_id = l.tenant_id AND e.id = l.entry_id
         LEFT JOIN finance.payment p ON p.tenant_id = e.tenant_id AND p.id = e.source_id
        WHERE l.account_id = $1
        ORDER BY e.occurred_at DESC
        LIMIT $2`,
      [accountId, Math.min(limit, 200)],
    );

    const totales = await tx.query(
      "SELECT COALESCE(sum(debit_minor), 0) AS debits, COALESCE(sum(credit_minor), 0) AS credits FROM finance.journal_line WHERE account_id = $1",
      [accountId],
    );

    const saldo = balanceOf([
      {
        debitMinor: BigInt(totales.rows[0].debits),
        creditMinor: BigInt(totales.rows[0].credits),
      },
    ]);

    return {
      balanceMinor: saldo.toString(),
      movements: rows.map((row: Record<string, unknown>) => ({
        ...row,
        debitMinor: String(row.debit_minor),
        creditMinor: String(row.credit_minor),
      })),
    };
  });
}

// ---------------------------------------------------------------- caja

export async function openCashSession(
  context: FinanceContext,
  input: { branchId: string; openingMinor?: bigint },
): Promise<{ cashSessionId: string }> {
  return withTenantTx(context, async (tx) => {
    const abierta = await tx.query(
      "SELECT id FROM finance.cash_session WHERE branch_id = $1 AND status = 'open'",
      [input.branchId],
    );
    if (abierta.rows[0]) {
      throw new DomainError("CONFLICT", "ya hay una caja abierta en esta sucursal", {
        cashSessionId: abierta.rows[0].id,
      });
    }

    const id = uuidv7();
    await tx.query(
      `INSERT INTO finance.cash_session (tenant_id, id, branch_id, opening_minor, created_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [context.tenantId, id, input.branchId, input.openingMinor ?? 0n, context.userId ?? null],
    );
    await publishEvent(
      tx,
      createEvent({
        type: "finance.cash.opened",
        tenantId: context.tenantId,
        payload: { cashSessionId: id, branchId: input.branchId },
      }),
    );
    return { cashSessionId: id };
  });
}

/** Resumen del turno: apertura, cobros por medio y total esperado en efectivo. */
export async function cashSummary(context: FinanceContext, cashSessionId: string) {
  return withTenantTx(context, async (tx) => {
    const sesion = await tx.query(
      "SELECT id, branch_id, status, opening_minor, currency, opened_at FROM finance.cash_session WHERE id = $1",
      [cashSessionId],
    );
    const fila = sesion.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la caja no existe", { cashSessionId });

    const pagos = await tx.query(
      `SELECT method, COALESCE(sum(amount_minor), 0) AS total
         FROM finance.payment WHERE cash_session_id = $1 AND status = 'settled'
        GROUP BY method`,
      [cashSessionId],
    );

    const porMedio: Record<string, bigint> = {};
    for (const pago of pagos.rows) porMedio[pago.method] = BigInt(pago.total);

    const efectivo = porMedio.cash ?? 0n;
    const esperado = expectedCash({
      openingMinor: BigInt(fila.opening_minor),
      cashInMinor: efectivo,
      cashOutMinor: 0n,
    });

    return {
      cashSessionId,
      status: fila.status,
      currency: fila.currency,
      openingMinor: String(fila.opening_minor),
      byMethod: Object.fromEntries(Object.entries(porMedio).map(([k, v]) => [k, v.toString()])),
      expectedCashMinor: esperado.toString(),
    };
  });
}

/**
 * Cierra la caja con el efectivo contado.
 * Si falta plata, exige motivo: es la señal de que alguien tiene que explicar algo.
 */
export async function closeCashSession(
  context: FinanceContext,
  cashSessionId: string,
  input: { countedMinor: bigint; reason?: string },
): Promise<{ differenceMinor: string; kind: string }> {
  return withTenantTx(context, async (tx) => {
    const sesion = await tx.query(
      "SELECT status, branch_id, opening_minor FROM finance.cash_session WHERE id = $1 FOR UPDATE",
      [cashSessionId],
    );
    const fila = sesion.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la caja no existe", { cashSessionId });
    if (fila.status === "closed") {
      throw new DomainError("CONFLICT", "la caja ya está cerrada", { cashSessionId });
    }

    const pagos = await tx.query(
      `SELECT COALESCE(sum(amount_minor), 0) AS total FROM finance.payment
        WHERE cash_session_id = $1 AND method = 'cash' AND status = 'settled'`,
      [cashSessionId],
    );
    const esperado = expectedCash({
      openingMinor: BigInt(fila.opening_minor),
      cashInMinor: BigInt(pagos.rows[0].total),
      cashOutMinor: 0n,
    });

    const diferencia = cashDifference(esperado, input.countedMinor);
    assertCloseAllowed(diferencia, input.reason);

    await tx.query(
      `UPDATE finance.cash_session
          SET status = 'closed', closed_at = now(), expected_minor = $2, counted_minor = $3,
              difference_minor = $4, difference_reason = $5, updated_by = $6, version = version + 1
        WHERE id = $1`,
      [
        cashSessionId,
        esperado,
        input.countedMinor,
        diferencia.differenceMinor,
        input.reason ?? null,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "finance.cash.closed",
        tenantId: context.tenantId,
        payload: {
          cashSessionId,
          expectedMinor: esperado.toString(),
          countedMinor: input.countedMinor.toString(),
          differenceMinor: diferencia.differenceMinor.toString(),
        },
      }),
    );

    return { differenceMinor: diferencia.differenceMinor.toString(), kind: diferencia.kind };
  });
}

/**
 * Reabre una caja cerrada. El cierre anterior no se borra ni se pisa en silencio: queda en la
 * bitácora de auditoría (la llama quien expone esta función, con los datos que devolvemos acá)
 * antes de que esta misma función limpie el arqueo de la fila viva para que se pueda cerrar de
 * nuevo más tarde.
 */
export async function reopenCashSession(
  context: FinanceContext,
  cashSessionId: string,
  input: { reason: string },
): Promise<{
  branchId: string;
  previousExpectedMinor: string;
  previousCountedMinor: string;
  previousDifferenceMinor: string;
}> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la reapertura exige un motivo");
  }

  return withTenantTx(context, async (tx) => {
    const sesion = await tx.query(
      `SELECT status, branch_id, expected_minor, counted_minor, difference_minor
         FROM finance.cash_session WHERE id = $1 FOR UPDATE`,
      [cashSessionId],
    );
    const fila = sesion.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la caja no existe", { cashSessionId });
    if (fila.status !== "closed") {
      throw new DomainError("CONFLICT", "la caja no está cerrada", { cashSessionId });
    }

    await tx.query(
      `UPDATE finance.cash_session
          SET status = 'open', closed_at = NULL, expected_minor = NULL, counted_minor = NULL,
              difference_minor = NULL, difference_reason = NULL, updated_by = $2,
              version = version + 1
        WHERE id = $1`,
      [cashSessionId, context.userId ?? null],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "finance.cash.reopened",
        tenantId: context.tenantId,
        payload: { cashSessionId, reason: input.reason },
      }),
    );

    return {
      branchId: fila.branch_id as string,
      previousExpectedMinor: String(fila.expected_minor ?? 0),
      previousCountedMinor: String(fila.counted_minor ?? 0),
      previousDifferenceMinor: String(fila.difference_minor ?? 0),
    };
  });
}

/**
 * Última caja cerrada de una sucursal (HU-131): la pantalla la necesita para ofrecer "Reabrir
 * caja" sin que el usuario tenga que conocer el ID. Solo la más reciente, igual que el botón
 * "Reabrir periodo anterior" de SIAP (singular, no una lista para elegir).
 */
export async function lastClosedCashSession(
  context: FinanceContext,
  branchId: string,
): Promise<{ cashSessionId: string; closedAt: string } | null> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, closed_at FROM finance.cash_session
        WHERE branch_id = $1 AND status = 'closed'
        ORDER BY closed_at DESC LIMIT 1`,
      [branchId],
    );
    if (!rows[0]) return null;
    return { cashSessionId: rows[0].id as string, closedAt: rows[0].closed_at as string };
  });
}

/**
 * Verificación de invariantes: todo asiento balancea y los saldos se pueden recalcular.
 * Devuelve las discrepancias en lugar de lanzar, para que el trabajo nocturno las reporte.
 */
export async function checkInvariants(
  context: FinanceContext,
): Promise<{ checked: number; unbalanced: string[] }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT e.id, sum(l.debit_minor) AS debits, sum(l.credit_minor) AS credits
         FROM finance.journal_entry e
         JOIN finance.journal_line l ON l.tenant_id = e.tenant_id AND l.entry_id = e.id
        GROUP BY e.id
       HAVING sum(l.debit_minor) <> sum(l.credit_minor)`,
    );
    return { checked: rows.length, unbalanced: rows.map((row: { id: string }) => row.id) };
  });
}

// ---------------------------------------------------------------- medios de pago (FIN-07)

export async function setPaymentMethodCost(
  context: FinanceContext,
  input: { method: string; costBps: number },
): Promise<void> {
  assertCostBps(input.costBps);
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO finance.payment_method_config (tenant_id, method, cost_bps, created_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, method)
       DO UPDATE SET cost_bps = EXCLUDED.cost_bps, updated_at = now(), updated_by = $4,
                     version = finance.payment_method_config.version + 1`,
      [context.tenantId, input.method, input.costBps, context.userId ?? null],
    );
  });
}

export async function listPaymentMethodConfig(context: FinanceContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT method, cost_bps FROM finance.payment_method_config ORDER BY method",
    );
    return rows;
  });
}

export async function enablePaymentMethodBranch(
  context: FinanceContext,
  input: { method: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO finance.payment_method_branch (tenant_id, method, branch_id, created_by)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tenant_id, method, branch_id) DO NOTHING`,
      [context.tenantId, input.method, input.branchId, context.userId ?? null],
    );
  });
}

export async function disablePaymentMethodBranch(
  context: FinanceContext,
  input: { method: string; branchId: string },
): Promise<void> {
  await withTenantTx(context, async (tx) => {
    await tx.query(
      "DELETE FROM finance.payment_method_branch WHERE method = $1 AND branch_id = $2",
      [input.method, input.branchId],
    );
  });
}

export async function listPaymentMethodBranches(
  context: FinanceContext,
  method: string,
): Promise<string[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT branch_id FROM finance.payment_method_branch WHERE method = $1 ORDER BY branch_id",
      [method],
    );
    return rows.map((row: { branch_id: string }) => row.branch_id);
  });
}
