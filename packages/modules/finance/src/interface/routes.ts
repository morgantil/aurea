/**
 * Rutas de finanzas: cuenta corriente y caja.
 */

import { withTenantTx } from "@aurea/db";
import { DomainError, parse, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  accountStatement,
  cashSummary,
  chargeForSale,
  checkInvariants,
  closeCashSession,
  type FinanceContext,
  openCashSession,
  registerPayment,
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

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function financeRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/finance/patients/:id/account", async (request, reply) => {
    try {
      await requirePermission("finance.account.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await accountStatement(contexto(request), id));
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
          totalMinor: parse(body.amount, "ARS").amount,
        }),
      );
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
          amountMinor: parse(body.amount, "ARS").amount,
          ...(body.idempotencyKey ? { idempotencyKey: body.idempotencyKey } : {}),
        }),
      );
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
          ...(body.opening ? { openingMinor: parse(body.opening, "ARS").amount } : {}),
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
      reply.send(
        await closeCashSession(contexto(request), id, {
          countedMinor: parse(body.counted, "ARS").amount,
          ...(body.reason ? { reason: body.reason } : {}),
        }),
      );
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
