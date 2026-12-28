/**
 * Casos de uso de suscripciones.
 */

import { publishEvent, withPlatformTx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  assertWithinLimit,
  type Cycle,
  canOperate,
  type LimitMetric,
  monthlyCycle,
  proratedChange,
  type SubscriptionStatus,
  type UsageSnapshot,
} from "../domain/subscription.ts";

export interface BillingContext {
  tenantId: TenantId;
  userId?: UserId;
}

/** Uso actual del negocio en cada métrica del plan. */
export async function usage(context: BillingContext): Promise<UsageSnapshot[]> {
  return withTenantTx(context, async (tx) => {
    const usuarios = await tx.query(
      "SELECT count(*)::int AS n FROM iam.app_user WHERE status = 'active'",
    );
    const sucursales = await tx.query("SELECT count(*)::int AS n FROM app.branch WHERE active");
    const pacientes = await tx.query("SELECT count(*)::int AS n FROM crm.patient");
    const almacenamiento = await tx.query(
      "SELECT COALESCE(sum(size_bytes), 0) AS total FROM documents.document WHERE status = 'stored'",
    );
    const mensajes = await tx.query(
      "SELECT count(*)::int AS n FROM comms.message WHERE created_at >= date_trunc('month', now())",
    );

    return [
      { metric: "seats" as LimitMetric, used: usuarios.rows[0].n, limit: null },
      { metric: "branches" as LimitMetric, used: sucursales.rows[0].n, limit: null },
      { metric: "patients" as LimitMetric, used: pacientes.rows[0].n, limit: null },
      {
        metric: "storage_mb" as LimitMetric,
        used: Math.ceil(Number(almacenamiento.rows[0].total) / (1024 * 1024)),
        limit: null,
      },
      { metric: "messages_month" as LimitMetric, used: mensajes.rows[0].n, limit: null },
    ];
  });
}

/** Uso con los topes del plan aplicados. */
export async function usageWithLimits(context: BillingContext): Promise<UsageSnapshot[]> {
  const uso = await usage(context);
  const suscripcion = await currentSubscription(context);

  if (!suscripcion) return uso;

  const limites = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT metric, limit_value FROM platform.plan_limit WHERE plan_code = $1",
      [suscripcion.plan_code],
    );
    const mapa = new Map<string, number | null>();
    for (const fila of rows) {
      mapa.set(fila.metric, fila.limit_value === null ? null : Number(fila.limit_value));
    }
    return mapa;
  });

  return uso.map((fila) => ({
    ...fila,
    limit: limites.has(fila.metric) ? (limites.get(fila.metric) ?? null) : null,
  }));
}

export async function currentSubscription(context: BillingContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, plan_code, status, price_minor, currency, seats,
              current_period_start::text AS current_period_start,
              current_period_end::text AS current_period_end,
              trial_ends_at, cancelled_at
         FROM billing.subscription
        WHERE status IN ('active', 'past_due', 'trial')
        LIMIT 1`,
    );
    return rows[0] ?? null;
  });
}

/** Crea o reemplaza la suscripción del negocio. */
export async function subscribe(
  context: BillingContext,
  input: {
    planCode: string;
    priceMinor: bigint;
    seats?: number;
    trial?: boolean;
  },
): Promise<{ subscriptionId: string; cycle: Cycle }> {
  if (!input.planCode?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "planCode es obligatorio");
  }

  // la moneda de la suscripción es la del plan (HU-149): no hay un input separado que pueda
  // quedar sin pasarse y caer, en silencio, en un literal `"ARS"`.
  const plan = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query("SELECT code, currency FROM platform.plan WHERE code = $1", [
      input.planCode,
    ]);
    return rows[0] ?? null;
  });
  if (!plan) throw new DomainError("NOT_FOUND", "el plan no existe", { planCode: input.planCode });

  const ciclo = monthlyCycle(new Date().toISOString().slice(0, 10));
  const estado: SubscriptionStatus = input.trial ? "trial" : "active";

  return withTenantTx(context, async (tx) => {
    const existente = await tx.query(
      "SELECT id FROM billing.subscription WHERE status IN ('active', 'past_due', 'trial')",
    );
    if (existente.rows[0]) {
      throw new DomainError("CONFLICT", "el negocio ya tiene una suscripción viva", {
        subscriptionId: existente.rows[0].id,
      });
    }

    const id = uuidv7();
    await tx.query(
      `INSERT INTO billing.subscription
         (tenant_id, id, plan_code, status, price_minor, currency, seats, current_period_start, current_period_end, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        context.tenantId,
        id,
        input.planCode,
        estado,
        input.priceMinor,
        plan.currency,
        input.seats ?? 1,
        ciclo.start,
        ciclo.end,
        context.userId ?? null,
      ],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "billing.subscription.created",
        tenantId: context.tenantId,
        payload: { subscriptionId: id, planCode: input.planCode },
      }),
    );

    return { subscriptionId: id, cycle: ciclo };
  });
}

/**
 * Cambio de plan con prorrateo.
 * El importe de la diferencia se calcula por días restantes y queda como detalle de factura.
 */
export async function changePlan(
  context: BillingContext,
  input: { planCode: string; priceMinor: bigint; changeDate?: string },
) {
  const cambio = input.changeDate ?? new Date().toISOString().slice(0, 10);

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, plan_code, price_minor, current_period_start::text AS inicio, current_period_end::text AS fin
         FROM billing.subscription WHERE status IN ('active', 'past_due', 'trial') FOR UPDATE`,
    );
    const actual = rows[0];
    if (!actual) throw new DomainError("NOT_FOUND", "el negocio no tiene suscripción");

    const ciclo: Cycle = { start: actual.inicio, end: actual.fin };
    const prorrateo = proratedChange({
      fromPriceMinor: BigInt(actual.price_minor),
      toPriceMinor: input.priceMinor,
      cycle: ciclo,
      changeDate: cambio,
    });

    await tx.query(
      `UPDATE billing.subscription
          SET plan_code = $2, price_minor = $3, updated_at = now(), updated_by = $4, version = version + 1
        WHERE id = $1`,
      [actual.id, input.planCode, input.priceMinor, context.userId ?? null],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "billing.subscription.changed",
        tenantId: context.tenantId,
        payload: {
          subscriptionId: actual.id,
          from: actual.plan_code,
          to: input.planCode,
          proratedMinor: prorrateo.amountMinor.toString(),
          kind: prorrateo.kind,
        },
      }),
    );

    return {
      subscriptionId: actual.id,
      from: actual.plan_code,
      to: input.planCode,
      prorated: {
        amountMinor: prorrateo.amountMinor.toString(),
        kind: prorrateo.kind,
        daysRemaining: prorrateo.daysRemaining,
        daysInCycle: prorrateo.daysInCycle,
      },
    };
  });
}

/** Emite la factura del período actual con el detalle del plan. */
export async function issueInvoice(context: BillingContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, plan_code, price_minor, currency, current_period_start::text AS inicio,
              current_period_end::text AS fin
         FROM billing.subscription WHERE status IN ('active', 'past_due', 'trial')`,
    );
    const suscripcion = rows[0];
    if (!suscripcion) throw new DomainError("NOT_FOUND", "el negocio no tiene suscripción");

    const numero = `AR-${Date.now().toString(36).toUpperCase()}`;
    const id = uuidv7();
    await tx.query(
      `INSERT INTO billing.invoice
         (tenant_id, id, number, period_start, period_end, subtotal_minor, total_minor, currency, status, detail, issued_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7,'issued',$8,now(),$9)`,
      [
        context.tenantId,
        id,
        numero,
        suscripcion.inicio,
        suscripcion.fin,
        suscripcion.price_minor,
        suscripcion.currency,
        JSON.stringify([
          {
            concept: `Plan ${suscripcion.plan_code}`,
            amountMinor: String(suscripcion.price_minor),
          },
        ]),
        context.userId ?? null,
      ],
    );

    return { invoiceId: id, number: numero, totalMinor: String(suscripcion.price_minor) };
  });
}

export async function listInvoices(context: BillingContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, number, period_start::text AS period_start, period_end::text AS period_end,
              total_minor, currency, status, issued_at
         FROM billing.invoice ORDER BY issued_at DESC NULLS LAST LIMIT 24`,
    );
    return rows.map((row: { total_minor: string }) => ({
      ...row,
      totalMinor: String(row.total_minor),
    }));
  });
}

/**
 * Control de límite para usar desde otros módulos.
 * Si el negocio no tiene suscripción, no se aplica tope: se respeta lo existente.
 */
export async function assertCanAdd(
  context: BillingContext,
  metric: LimitMetric,
  adding = 1,
): Promise<void> {
  const suscripcion = await currentSubscription(context);
  if (!suscripcion) return;

  const estado = canOperate(suscripcion.status as SubscriptionStatus);
  if (!estado.allowed) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      estado.reason ?? "la suscripción no permite operar",
    );
  }

  const uso = await usageWithLimits(context);
  const fila = uso.find((item) => item.metric === metric);
  if (!fila) return;

  assertWithinLimit(fila, adding);
}
