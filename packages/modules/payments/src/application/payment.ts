/**
 * Casos de uso de pagos: iniciar el pago del saldo y procesar el aviso del proveedor.
 */
import { withPlatformTx, withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import {
  accountStatement,
  refundPayment as postRefundEntry,
  registerPayment,
} from "@aurea/module-finance";
import { resolveSettingsAnonimo } from "@aurea/module-org";
import { assertHasBalance, type PaymentPort, type ProviderPayment } from "../domain/payment.ts";
import { allActiveCredentials, resolveActiveCredential } from "./credential.ts";
import { getPaymentPort, paymentPortForToken } from "./port.ts";

export interface PaymentsContext {
  tenantId: TenantId;
  userId?: UserId;
}

/**
 * Moneda del negocio (HU-149, `AGENTS.md`: nada de hardcodear configuración de negocio).
 *
 * Esta función existe porque, a diferencia del resto de los módulos (que la resuelven en la
 * interfaz con `monedaDelTenant(request.headers)`, HU-127), acá hay dos llamadores sin esa
 * cabecera: el webhook de Mercado Pago (lo llama el proveedor, no hay request de nuestro
 * frontend) y el pago desde el portal del paciente (se autentica con un token propio, no con
 * `x-tenant-id`/`x-user-id`). Se resuelve igual contra `app.setting`, pero sin exigir un usuario
 * autenticado — no hay a quién auditarle una lectura. Sin configuración, "ARS": mismo criterio
 * documentado en `monedaDelTenant`.
 */
async function monedaDelNegocio(tenantId: TenantId): Promise<string> {
  const [resuelto] = await resolveSettingsAnonimo(tenantId, ["finance.currency"]);
  return typeof resuelto?.value === "string" ? resuelto.value : "ARS";
}

/**
 * El puerto para un pago de este negocio: su credencial propia si configuró y activó una, el
 * token global si nunca configuró nada (compatibilidad). Si configuró alguna vez pero ninguna
 * quedó activa, los cobros online quedan deshabilitados con un motivo claro — nunca se cae al
 * token global ni a una credencial de otro entorno (`COB-01`, ver supuestos de `HU-062`).
 */
async function resolvePaymentPort(
  context: PaymentsContext,
  branchId?: string,
): Promise<PaymentPort> {
  const resuelta = await resolveActiveCredential(context, branchId);
  if (resuelta.accessToken) return paymentPortForToken(resuelta.accessToken);
  if (resuelta.hasAnyCredential) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "los cobros online están deshabilitados: el negocio configuró credenciales de pasarela pero ninguna está activa",
    );
  }
  return getPaymentPort();
}

/**
 * El aviso de Mercado Pago no dice de qué negocio es: se prueba contra cada credencial propia
 * activa (y al final contra el token global) hasta que una la reconozca — ver supuestos de
 * `HU-062` sobre por qué esto no escala sin la integración OAuth real de Mercado Pago.
 */
async function fetchPaymentAcrossCredentials(providerPaymentId: string): Promise<ProviderPayment> {
  const credenciales = await allActiveCredentials();
  for (const credencial of credenciales) {
    try {
      const pago = await paymentPortForToken(credencial.accessToken).fetchPayment(
        providerPaymentId,
      );
      if (pago.externalReference) return pago;
    } catch {
      // esta credencial no es la correcta (o Mercado Pago no deja ver un pago de otra cuenta):
      // se sigue probando con la próxima
    }
  }
  try {
    return await getPaymentPort().fetchPayment(providerPaymentId);
  } catch {
    return { status: "other", amountMinor: 0n, externalReference: null };
  }
}

/** Inicia el pago del saldo total del paciente. */
export async function createBalancePayment(
  context: PaymentsContext,
  input: { patientId: string },
): Promise<{ paymentIntentId: string; initPoint: string }> {
  const estado = await accountStatement(context, input.patientId);
  const balanceMinor = BigInt(estado.balanceMinor);
  assertHasBalance(balanceMinor);

  const { id, branchId } = await withTenantTx(context, async (tx) => {
    const sucursal = await tx.query("SELECT id FROM app.branch WHERE active ORDER BY name LIMIT 1");
    if (!sucursal.rows[0]) {
      throw new DomainError("PRECONDITION_FAILED", "el negocio no tiene una sucursal activa");
    }
    const branchId = sucursal.rows[0].id as string;
    const id = uuidv7();

    await tx.query(
      `INSERT INTO payments.payment_intent
         (tenant_id, id, patient_id, branch_id, external_id, amount_minor, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [context.tenantId, id, input.patientId, branchId, id, balanceMinor, context.userId ?? null],
    );

    return { id, branchId };
  });

  const puerto = await resolvePaymentPort(context, branchId);
  const preferencia = await puerto.createPreference({
    externalReference: id,
    amountMinor: balanceMinor,
    currency: await monedaDelNegocio(context.tenantId),
    description: "Saldo de cuenta — AUREA",
    notificationUrl: `${process.env.API_PUBLIC_URL ?? ""}/v1/payments/webhooks/mercadopago`,
  });

  return { paymentIntentId: id, initPoint: preferencia.initPoint };
}

/** Sin especificar: 30 minutos para pagar la seña antes de que el turno se libere solo. */
const DEPOSIT_EXPIRATION_MINUTES = 30;

/**
 * Inicia el pago de la seña de un turno recién reservado (`COB-03`, `HU-063`). El turno sigue en
 * `scheduled` — ya ocupa el horario — y se libera solo si la seña vence sin pagarse (ver
 * `expirePendingDeposits`, que corre desde el trabajador).
 */
export async function createDepositPayment(
  context: PaymentsContext,
  input: { patientId: string; appointmentId: string; branchId: string; amountMinor: bigint },
): Promise<{ paymentIntentId: string; initPoint: string; amountMinor: string; expiresAt: string }> {
  if (input.amountMinor <= 0n) {
    throw new DomainError("VALIDATION_FAILED", "el importe de la seña debe ser mayor que cero");
  }
  const expiresAt = new Date(Date.now() + DEPOSIT_EXPIRATION_MINUTES * 60_000);

  const id = await withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO payments.payment_intent
         (tenant_id, id, patient_id, branch_id, purpose, appointment_id, external_id,
          amount_minor, expires_at, created_by)
       VALUES ($1,$2,$3,$4,'deposit',$5,$6,$7,$8,$9)`,
      [
        context.tenantId,
        id,
        input.patientId,
        input.branchId,
        input.appointmentId,
        id,
        input.amountMinor,
        expiresAt.toISOString(),
        context.userId ?? null,
      ],
    );
    return id;
  });

  const puerto = await resolvePaymentPort(context, input.branchId);
  const preferencia = await puerto.createPreference({
    externalReference: id,
    amountMinor: input.amountMinor,
    currency: await monedaDelNegocio(context.tenantId),
    description: "Seña de turno — AUREA",
    notificationUrl: `${process.env.API_PUBLIC_URL ?? ""}/v1/payments/webhooks/mercadopago`,
  });

  return {
    paymentIntentId: id,
    initPoint: preferencia.initPoint,
    amountMinor: input.amountMinor.toString(),
    expiresAt: expiresAt.toISOString(),
  };
}

/**
 * Para el trabajador: intentos de seña vencidos sin pagar, marcados `cancelled`. Devuelve qué
 * turno corresponde a cada uno para que el trabajador lo cancele con
 * `scheduling.changeAppointmentStatus` — esa función ya publica el evento que cancela
 * recordatorios y ofrece el hueco a la lista de espera, así que no hay nada más que reconectar.
 */
export async function expirePendingDeposits(
  context: PaymentsContext,
): Promise<{ appointmentId: string; paymentIntentId: string }[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE payments.payment_intent
          SET status = 'cancelled', updated_at = now(), version = version + 1
        WHERE purpose = 'deposit' AND status = 'pending' AND expires_at < now()
        RETURNING id, appointment_id`,
    );
    return rows.map((fila: Record<string, unknown>) => ({
      paymentIntentId: fila.id as string,
      appointmentId: fila.appointment_id as string,
    }));
  });
}

/**
 * Procesa el aviso de Mercado Pago. El cuerpo del webhook solo dice "fijate este pago" — nunca se
 * confía en su contenido, siempre se confirma con el proveedor antes de acreditar nada.
 *
 * Resuelve el negocio igual que `portal.authenticate`: sin cabecera de tenant, busca el
 * `payment_intent` por su `external_id` en una transacción de plataforma.
 */
export async function handleMercadoPagoWebhook(payload: {
  type?: string;
  data?: { id?: string };
}): Promise<void> {
  if (payload.type !== "payment" || !payload.data?.id) return;
  const providerPaymentId = payload.data.id;

  const pago = await fetchPaymentAcrossCredentials(providerPaymentId);
  if (!pago.externalReference) return;

  const tenantId = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT tenant_id FROM payments.payment_intent WHERE external_id = $1",
      [pago.externalReference],
    );
    return (rows[0]?.tenant_id as TenantId | undefined) ?? null;
  });
  if (!tenantId) return; // de otra integración, o un intento ya cancelado: no es un error nuestro

  const intento = await withTenantTx({ tenantId }, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, patient_id, branch_id, amount_minor, status FROM payments.payment_intent WHERE external_id = $1",
      [pago.externalReference],
    );
    return rows[0] ?? null;
  });
  if (intento?.status !== "pending") return; // ya resuelto: webhook idempotente

  if (pago.status === "approved") {
    const { paymentId } = await registerPayment(
      { tenantId },
      {
        patientId: intento.patient_id as string,
        branchId: intento.branch_id as string,
        method: "online",
        amountMinor: BigInt(intento.amount_minor as string),
        currency: await monedaDelNegocio(tenantId),
        idempotencyKey: `payment-intent:${intento.id}`,
      },
    );
    await withTenantTx({ tenantId }, async (tx) => {
      await tx.query(
        `UPDATE payments.payment_intent
            SET status = 'paid', payment_id = $2, provider_payment_id = $3,
                updated_at = now(), version = version + 1
          WHERE id = $1 AND status = 'pending'`,
        [intento.id, paymentId, providerPaymentId],
      );
    });
  } else if (pago.status === "rejected") {
    await withTenantTx({ tenantId }, async (tx) => {
      await tx.query(
        `UPDATE payments.payment_intent
            SET status = 'rejected', provider_payment_id = $2, updated_at = now(), version = version + 1
          WHERE id = $1 AND status = 'pending'`,
        [intento.id, providerPaymentId],
      );
    });
  }
  // 'pending'/'other': se deja igual, Mercado Pago vuelve a avisar cuando cambie
}

export interface ReconciliationGap {
  providerPaymentId: string;
  tenantId: string | null;
  amountMinor: string;
  externalReference: string | null;
  dateApproved: string | null;
  reason: "missing" | "status_mismatch";
}

/**
 * Conciliación con Mercado Pago (`COB-07`, `HU-059`/`HU-112`): operación de plataforma, no de un
 * negocio — pero cubre tanto la cuenta compartida como la credencial propia de cada negocio que
 * configuró una (`COB-01`, `HU-062`); cada una es una cuenta de Mercado Pago distinta, con sus
 * propios pagos aprobados.
 */
export async function reconcilePayments(input: {
  from: string;
  to: string;
}): Promise<{ checked: number; gaps: ReconciliationGap[] }> {
  const credenciales = await allActiveCredentials();
  const lotes = await Promise.all([
    getPaymentPort().listApprovedPayments(input),
    ...credenciales.map((credencial) =>
      paymentPortForToken(credencial.accessToken).listApprovedPayments(input),
    ),
  ]);
  const aprobados = lotes.flat();
  const huecos: ReconciliationGap[] = [];

  await withPlatformTx(async (tx) => {
    for (const pago of aprobados) {
      const { rows } = await tx.query(
        `SELECT tenant_id, status FROM payments.payment_intent
          WHERE provider_payment_id = $1 OR external_id = $2
          LIMIT 1`,
        [pago.id, pago.externalReference],
      );
      const intento = rows[0];

      if (!intento) {
        huecos.push({
          providerPaymentId: pago.id,
          tenantId: null,
          amountMinor: pago.amountMinor.toString(),
          externalReference: pago.externalReference,
          dateApproved: pago.dateApproved,
          reason: "missing",
        });
      } else if (intento.status !== "paid") {
        huecos.push({
          providerPaymentId: pago.id,
          tenantId: intento.tenant_id as string,
          amountMinor: pago.amountMinor.toString(),
          externalReference: pago.externalReference,
          dateApproved: pago.dateApproved,
          reason: "status_mismatch",
        });
      }
    }
  });

  return { checked: aprobados.length, gaps: huecos };
}

/**
 * Reembolso, total o parcial, de un pago online ya acreditado (`COB-06`, `HU-060`). Lo inicia el
 * negocio (permiso `payments.refund.write`), no el paciente.
 */
export async function refundBalancePayment(
  context: PaymentsContext,
  input: { paymentIntentId: string; amountMinor?: bigint; reason: string },
): Promise<{ refundId: string; amountMinor: string; entryId: string }> {
  if (!input.reason?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "un reembolso necesita un motivo");
  }

  const intento = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT pi.id, pi.branch_id, pi.payment_id, pi.provider_payment_id, pi.amount_minor, pi.status,
              COALESCE(
                (SELECT sum(r.amount_minor) FROM payments.refund r WHERE r.payment_intent_id = pi.id),
                0
              ) AS refunded
         FROM payments.payment_intent pi
        WHERE pi.id = $1`,
      [input.paymentIntentId],
    );
    return rows[0] ?? null;
  });
  if (!intento) {
    throw new DomainError("NOT_FOUND", "el intento de pago no existe", {
      paymentIntentId: input.paymentIntentId,
    });
  }
  if (intento.status !== "paid" || !intento.provider_payment_id || !intento.payment_id) {
    throw new DomainError(
      "PRECONDITION_FAILED",
      "solo se puede reembolsar un pago que ya se acreditó",
    );
  }

  const totalMinor = BigInt(intento.amount_minor);
  const yaReembolsado = BigInt(intento.refunded);
  const disponible = totalMinor - yaReembolsado;
  const monto = input.amountMinor ?? disponible;

  if (monto <= 0n || monto > disponible) {
    throw new DomainError("VALIDATION_FAILED", "el importe del reembolso no es válido", {
      amountMinor: monto.toString(),
      disponible: disponible.toString(),
    });
  }

  const puertoReembolso = await resolvePaymentPort(context, intento.branch_id as string);
  const reembolso = await puertoReembolso.refundPayment(
    intento.provider_payment_id as string,
    monto,
  );
  if (reembolso.status !== "approved") {
    throw new DomainError("PRECONDITION_FAILED", "el proveedor no aprobó el reembolso", {
      status: reembolso.status,
    });
  }

  const { entryId } = await postRefundEntry(context, {
    paymentId: intento.payment_id as string,
    amountMinor: monto,
    reason: input.reason,
    idempotencyKey: `refund:${intento.id}:${reembolso.id}`,
  });

  const refundId = uuidv7();
  await withTenantTx(context, async (tx) => {
    await tx.query(
      `INSERT INTO payments.refund
         (tenant_id, id, payment_intent_id, provider_refund_id, amount_minor, reason, entry_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        refundId,
        intento.id,
        reembolso.id,
        monto,
        input.reason,
        entryId,
        context.userId ?? null,
      ],
    );

    if (yaReembolsado + monto >= totalMinor) {
      await tx.query(
        `UPDATE payments.payment_intent
            SET status = 'refunded', updated_at = now(), version = version + 1
          WHERE id = $1`,
        [intento.id],
      );
    }
  });

  return { refundId, amountMinor: monto.toString(), entryId };
}
