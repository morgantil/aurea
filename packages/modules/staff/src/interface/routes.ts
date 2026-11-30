/**
 * Rutas de comisiones y liquidación.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  accrueForAppointment,
  createRule,
  listRules,
  listSettlements,
  paySettlement,
  pendingCommissions,
  type SettlementPaymentMethod,
  type StaffContext,
  settle,
} from "../application/commission.ts";
import type { RuleKind, RuleScope } from "../domain/commission.ts";

function contexto(request: FastifyRequest): StaffContext {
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

export async function staffRoutes(app: FastifyInstance): Promise<void> {
  /** Profesionales activos del negocio, para elegir a quién liquidar. */
  app.get("/v1/staff/professionals", async (request, reply) => {
    try {
      const { withTenantTx } = await import("@aurea/db");
      const filas = await withTenantTx(contexto(request), async (tx) => {
        const { rows } = await tx.query(
          "SELECT id, full_name, branch_id, active FROM scheduling.professional WHERE active ORDER BY full_name",
        );
        return rows;
      });
      reply.send({ professionals: filas });
    } catch (error) {
      fallo(reply, error);
    }
  });
  app.get("/v1/staff/rules", async (request, reply) => {
    try {
      const query = request.query as { professionalId?: string };
      reply.send({ rules: await listRules(contexto(request), query.professionalId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/staff/rules", async (request, reply) => {
    try {
      await requirePermission("staff.rule.write")(request as AuthedRequest, reply);
      const body = request.body as {
        professionalId?: string;
        kind?: RuleKind;
        value?: number;
        scope?: RuleScope;
        serviceId?: string;
        categoryId?: string;
        validFrom?: string;
      };
      if (!body?.professionalId || !body?.kind || body.value === undefined) {
        throw new DomainError("VALIDATION_FAILED", "professionalId, kind y value son obligatorios");
      }
      reply.code(201).send(
        await createRule(contexto(request), {
          professionalId: body.professionalId,
          kind: body.kind,
          value: BigInt(body.value),
          ...(body.scope ? { scope: body.scope } : {}),
          ...(body.serviceId ? { serviceId: body.serviceId } : {}),
          ...(body.categoryId ? { categoryId: body.categoryId } : {}),
          ...(body.validFrom ? { validFrom: body.validFrom } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/staff/appointments/:id/accrue", async (request, reply) => {
    try {
      await requirePermission("staff.commission.accrue")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await accrueForAppointment(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/staff/professionals/:id/commissions", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ commissions: await pendingCommissions(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/staff/professionals/:id/settle", async (request, reply) => {
    try {
      await requirePermission("staff.settlement.settle")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { month?: string; half?: 1 | 2 };
      if (!body?.month || (body.half !== 1 && body.half !== 2)) {
        throw new DomainError("VALIDATION_FAILED", "month y half (1 o 2) son obligatorios");
      }
      reply.code(201).send(
        await settle(contexto(request), {
          professionalId: id,
          month: body.month,
          half: body.half,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/staff/settlements", async (request, reply) => {
    try {
      const query = request.query as { professionalId?: string };
      reply.send({ settlements: await listSettlements(contexto(request), query.professionalId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/staff/settlements/:id/pay", async (request, reply) => {
    try {
      await requirePermission("staff.settlement.pay")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { method?: SettlementPaymentMethod };
      if (!body?.method || !["cash", "transfer", "other"].includes(body.method)) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "method es obligatorio (cash, transfer u other)",
        );
      }
      reply.code(201).send(await paySettlement(contexto(request), id, { method: body.method }));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
