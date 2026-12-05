/**
 * Rutas de cobros e imputación.
 *
 * Hallazgo de `HU-060` (ver `pendientes.md`): hasta el 2026-12-04 ninguna de las cuatro rutas
 * declaraba `requirePermission` — invisible para `check-authz.mjs`, que solo escaneaba
 * `routes.ts` a secas y nunca miró este archivo. Corregido junto con el escáner.
 */

import { withTenantTx } from "@aurea/db";
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  applyPaymentToSales,
  paymentDetail,
  receivablesAging,
  reversePayment,
} from "../application/collections.ts";
import type { FinanceContext } from "../application/ledger.ts";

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

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

/**
 * `finance.payment.reverse` es de alcance sucursal, pero el cuerpo de `/reverse` solo manda
 * `reason` — hay que resolver la sucursal del pago *antes* de llamar a `requirePermission`,
 * mismo criterio que ya usa `financeRoutes` para la caja.
 */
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

export async function collectionsRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/collections/payments/:id/apply", async (request, reply) => {
    try {
      await requirePermission("finance.payment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        patientId?: string;
        branchId?: string;
        preferSaleIds?: string[];
      };
      if (!body?.patientId || !body?.branchId) {
        throw new DomainError("VALIDATION_FAILED", "patientId y branchId son obligatorios");
      }
      reply.send(
        await applyPaymentToSales(contexto(request), {
          paymentId: id,
          patientId: body.patientId,
          branchId: body.branchId,
          ...(body.preferSaleIds ? { preferSaleIds: body.preferSaleIds } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/collections/payments/:id", async (request, reply) => {
    try {
      await requirePermission("finance.account.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await paymentDetail(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/collections/payments/:id/reverse", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      await marcarSucursalDelPago(request, id);
      await requirePermission("finance.payment.reverse")(request as AuthedRequest, reply);
      const body = request.body as { reason?: string };
      reply.send(await reversePayment(contexto(request), id, body?.reason ?? ""));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/collections/aging", async (request, reply) => {
    try {
      await requirePermission("finance.account.read")(request as AuthedRequest, reply);
      const query = request.query as { asOf?: string };
      reply.send(await receivablesAging(contexto(request), query.asOf));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
