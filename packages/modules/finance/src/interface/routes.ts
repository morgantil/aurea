/**
 * Rutas de finanzas: cuenta corriente y caja.
 */

import { withTenantTx } from "@aurea/db";
import {
  DomainError,
  monedaDelTenant,
  parse,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { recordAccess } from "@aurea/module-audit";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  fiscalInvoiceStatus,
  getFiscalInvoiceForSale,
  issueFiscalInvoice,
  listFiscalInvoicesForPatient,
} from "../application/fiscal-invoice.ts";
import {
  accountStatement,
  cashSummary,
  chargeForSale,
  checkInvariants,
  closeCashSession,
  disablePaymentMethodBranch,
  enablePaymentMethodBranch,
  type FinanceContext,
  lastClosedCashSession,
  listPaymentMethodBranches,
  listPaymentMethodConfig,
  openCashSession,
  refundPayment,
  registerPayment,
  reopenCashSession,
  setPaymentMethodCost,
} from "../application/ledger.ts";

function contexto(request: FastifyRequest): FinanceContext {
  const tenantId = request.headers["x-tenant-id"];
  const userId = request.headers["x-user-id"];
  if (typeof tenantId !== "string" || !tenantId) {
    throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
  }
  return {
    tenantId: tenantId as TenantId,
    ...(typeof userId === "string" && userId ? { userId: userId as UserId } : {}),
  };
}

/**
 * Las rutas que identifican la caja por su `id` (no por sucursal) necesitan resolver la sucursal
 * *antes* de llamar a `requirePermission` para un permiso de alcance `branch`: si no, nunca hay
 * forma de decidir si corresponde a este usuario. Esto solo resuelve y deja la sucursal en
 * `request.query`; el llamado a `requirePermission` queda en cada ruta, a la vista.
 */
async function marcarSucursalDeLaCaja(
  request: FastifyRequest,
  cashSessionId: string,
): Promise<void> {
  const fila = await withTenantTx(contexto(request), async (tx) => {
    const { rows } = await tx.query("SELECT branch_id FROM finance.cash_session WHERE id = $1", [
      cashSessionId,
    ]);
    return rows[0] as { branch_id?: string } | undefined;
  });
  if (fila?.branch_id) {
    (request.query as Record<string, unknown>).branchId = fila.branch_id;
  }
}

/** Mismo criterio que `marcarSucursalDeLaCaja`: resuelve la sucursal de la venta antes del permiso. */
async function marcarSucursalDeLaVenta(request: FastifyRequest, saleId: string): Promise<void> {
  const fila = await withTenantTx(contexto(request), async (tx) => {
    const { rows } = await tx.query("SELECT branch_id FROM sales.sale WHERE id = $1", [saleId]);
    return rows[0] as { branch_id?: string } | undefined;
  });
  if (fila?.branch_id) {
    (request.query as Record<string, unknown>).branchId = fila.branch_id;
  }
}

/** Mismo criterio que `marcarSucursalDeLaCaja`: resuelve la sucursal del pago antes del permiso. */
async function marcarSucursalDelPago(request: FastifyRequest, paymentId: string): Promise<void> {
  const fila = await withTenantTx(contexto(request), async (tx) => {
    const { rows } = await tx.query("SELECT branch_id FROM finance.payment WHERE id = $1", [
      paymentId,
    ]);
    return rows[0] as { branch_id?: string } | undefined;
  });
  if (fila?.branch_id) {
    (request.query as Record<string, unknown>).branchId = fila.branch_id;
  }
}

function fallo(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function financeRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/finance/patients/:id/account", async (request, reply) => {
    try {
      await requirePermission("finance.account.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await accountStatement(contexto(request), id, undefined, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/finance/charges", async (request, reply) => {
    try {
      await requirePermission("finance.charge.write")(request as AuthedRequest, reply);
      const body = request.body as { saleId?: string; patientId?: string; amount?: string };
      if (!body?.saleId || !body?.patientId || !body?.amount) {
        throw new DomainError("VALIDATION_FAILED", "saleId, patientId y amount son obligatorios");
      }
      reply.code(201).send(
        await chargeForSale(contexto(request), {
          saleId: body.saleId,
          patientId: body.patientId,
          totalMinor: parse(body.amount, monedaDelTenant(request.headers)).amount,
          currency: monedaDelTenant(request.headers),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Emite el comprobante fiscal de una venta (COB-08/COB-09, HU-120). */
  app.post("/v1/finance/sales/:id/fiscal-invoice", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDeLaVenta(request, id);
      await requirePermission("finance.fiscal_invoice.write")(request as AuthedRequest, reply);
      reply.code(201).send(await issueFiscalInvoice(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/finance/sales/:id/fiscal-invoice", async (request, reply) => {
    try {
      await requirePermission("finance.fiscal_invoice.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const resultado = await getFiscalInvoiceForSale(contexto(request), id);
      if (!resultado) {
        throw new DomainError("NOT_FOUND", "esta venta todavía no tiene comprobante emitido", {
          saleId: id,
        });
      }
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Estado visible del comprobante fiscal (COB-10, HU-142): nunca 404, a diferencia de arriba. */
  app.get("/v1/finance/sales/:id/fiscal-invoice/status", async (request, reply) => {
    try {
      await requirePermission("finance.fiscal_invoice.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await fiscalInvoiceStatus(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Comprobantes del cliente (COB-09: "consultable desde su cuenta"). */
  app.get("/v1/finance/patients/:id/fiscal-invoices", async (request, reply) => {
    try {
      await requirePermission("finance.fiscal_invoice.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send({ fiscalInvoices: await listFiscalInvoicesForPatient(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/finance/payments", async (request, reply) => {
    try {
      await requirePermission("finance.payment.write")(request as AuthedRequest, reply);
      const body = request.body as {
        patientId?: string;
        branchId?: string;
        method?: "cash" | "card" | "transfer" | "other";
        amount?: string;
        idempotencyKey?: string;
      };
      if (!body?.patientId || !body?.branchId || !body?.method || !body?.amount) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "patientId, branchId, method y amount son obligatorios",
        );
      }
      reply.code(201).send(
        await registerPayment(contexto(request), {
          patientId: body.patientId,
          branchId: body.branchId,
          method: body.method,
          amountMinor: parse(body.amount, monedaDelTenant(request.headers)).amount,
          currency: monedaDelTenant(request.headers),
          ...(body.idempotencyKey ? { idempotencyKey: body.idempotencyKey } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Costo financiero y disponibilidad por sucursal de un medio de pago (FIN-07). */
  app.post("/v1/finance/payment-methods/:method/cost", async (request, reply) => {
    try {
      await requirePermission("finance.payment_method.write")(request as AuthedRequest, reply);
      const { method } = request.params as { method: string };
      const body = request.body as { costBps?: number };
      if (body?.costBps === undefined) {
        throw new DomainError("VALIDATION_FAILED", "costBps es obligatorio");
      }
      await setPaymentMethodCost(contexto(request), { method, costBps: body.costBps });
      reply.code(201).send({ method, costBps: body.costBps });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/finance/payment-methods", async (request, reply) => {
    try {
      await requirePermission("finance.payment_method.read")(request as AuthedRequest, reply);
      reply.send({ methods: await listPaymentMethodConfig(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/finance/payment-methods/:method/branches", async (request, reply) => {
    try {
      await requirePermission("finance.payment_method.write")(request as AuthedRequest, reply);
      const { method } = request.params as { method: string };
      const body = request.body as { branchId?: string };
      if (!body?.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      await enablePaymentMethodBranch(contexto(request), { method, branchId: body.branchId });
      reply.code(201).send({ method, branchId: body.branchId });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/finance/payment-methods/:method/branches", async (request, reply) => {
    try {
      await requirePermission("finance.payment_method.read")(request as AuthedRequest, reply);
      const { method } = request.params as { method: string };
      reply.send({ branchIds: await listPaymentMethodBranches(contexto(request), method) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/finance/payment-methods/:method/branches/:branchId", async (request, reply) => {
    try {
      await requirePermission("finance.payment_method.write")(request as AuthedRequest, reply);
      const { method, branchId } = request.params as { method: string; branchId: string };
      await disablePaymentMethodBranch(contexto(request), { method, branchId });
      reply.code(204).send();
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/finance/cash/open", async (request, reply) => {
    try {
      await requirePermission("finance.cash.open")(request as AuthedRequest, reply);
      const body = request.body as { branchId?: string; opening?: string };
      if (!body?.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      reply.code(201).send(
        await openCashSession(contexto(request), {
          branchId: body.branchId,
          ...(body.opening
            ? { openingMinor: parse(body.opening, monedaDelTenant(request.headers)).amount }
            : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Caja abierta de una sucursal: la pantalla necesita retomarla al recargar. */
  app.get("/v1/finance/cash/branch/:branchId", async (request, reply) => {
    try {
      await requirePermission("finance.cash.read", "branchId")(request as AuthedRequest, reply);
      const { branchId } = request.params as { branchId: string };
      const resultado = await withTenantTx(contexto(request), async (tx) =>
        tx.query(
          "SELECT id, status, opening_minor, expected_minor FROM finance.cash_session WHERE branch_id = $1 AND status = 'open' LIMIT 1",
          [branchId],
        ),
      );
      const fila = resultado.rows[0];
      if (!fila) {
        throw new DomainError("NOT_FOUND", "no hay una caja abierta en esta sucursal", {
          branchId,
        });
      }
      reply.send({ cashSessionId: fila.id });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/finance/cash/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDeLaCaja(request, id);
      await requirePermission("finance.cash.read")(request as AuthedRequest, reply);
      reply.send(await cashSummary(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/finance/cash/:id/close", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDeLaCaja(request, id);
      await requirePermission("finance.cash.close")(request as AuthedRequest, reply);
      const body = request.body as { counted?: string; reason?: string };
      if (!body?.counted) throw new DomainError("VALIDATION_FAILED", "counted es obligatorio");
      const resultado = await closeCashSession(contexto(request), id, {
        countedMinor: parse(body.counted, monedaDelTenant(request.headers)).amount,
        ...(body.reason ? { reason: body.reason } : {}),
      });
      await recordAccess(contexto(request), {
        action: "finance.cash.closed",
        entityType: "cash_session",
        entityId: id,
        detail: {
          countedMinor: parse(body.counted, monedaDelTenant(request.headers)).amount.toString(),
          differenceMinor: resultado.differenceMinor,
          kind: resultado.kind,
          ...(body.reason ? { reason: body.reason } : {}),
        },
      });
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Reapertura: el permiso es sensible (`finance.cash.reopen`) porque reabre lo que ya se cerró. */
  app.post("/v1/finance/cash/:id/reopen", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDeLaCaja(request, id);
      await requirePermission("finance.cash.reopen")(request as AuthedRequest, reply);
      const body = request.body as { reason?: string };
      if (!body?.reason) throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      const resultado = await reopenCashSession(contexto(request), id, { reason: body.reason });
      await recordAccess(contexto(request), {
        action: "finance.cash.reopened",
        entityType: "cash_session",
        entityId: id,
        detail: {
          reason: body.reason,
          previousExpectedMinor: resultado.previousExpectedMinor,
          previousCountedMinor: resultado.previousCountedMinor,
          previousDifferenceMinor: resultado.previousDifferenceMinor,
        },
      });
      reply.send({ cashSessionId: id, status: "open" });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Última caja cerrada de una sucursal (HU-131): para ofrecer "Reabrir caja" sin pedir el ID. */
  app.get("/v1/finance/cash/branch/:branchId/last-closed", async (request, reply) => {
    try {
      await requirePermission("finance.cash.read", "branchId")(request as AuthedRequest, reply);
      const { branchId } = request.params as { branchId: string };
      const resultado = await lastClosedCashSession(contexto(request), branchId);
      if (!resultado) {
        throw new DomainError("NOT_FOUND", "no hay ninguna caja cerrada en esta sucursal", {
          branchId,
        });
      }
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Reembolso parcial o total de un cobro (HU-131, HU-060): permiso sensible, igual que la reversa. */
  app.post("/v1/finance/payments/:id/refund", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDelPago(request, id);
      await requirePermission("finance.payment.refund")(request as AuthedRequest, reply);
      const body = request.body as { amount?: string; reason?: string };
      if (!body?.amount || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "amount y reason son obligatorios");
      }
      const resultado = await refundPayment(contexto(request), {
        paymentId: id,
        amountMinor: parse(body.amount, monedaDelTenant(request.headers)).amount,
        reason: body.reason,
      });
      await recordAccess(contexto(request), {
        action: "finance.payment.refunded",
        entityType: "payment",
        entityId: id,
        detail: { amountMinor: body.amount, reason: body.reason },
      });
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/finance/invariants", async (request, reply) => {
    try {
      await requirePermission("finance.invariants.read")(request as AuthedRequest, reply);
      reply.send(await checkInvariants(contexto(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
