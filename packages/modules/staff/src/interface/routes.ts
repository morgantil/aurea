/**
 * Rutas de comisiones y liquidación.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  accrueForAppointment,
  commissionsReport,
  createFeeRate,
  createRule,
  listFeeRates,
  listRules,
  listSalesTargets,
  listSettlements,
  paySettlement,
  pendingCommissions,
  reverseCommission,
  type SettlementPaymentMethod,
  type StaffContext,
  setAppointmentReferral,
  setProfessionalCategory,
  setSalesTarget,
  settle,
} from "../application/commission.ts";
import type { Concept, RuleKind, RuleScope } from "../domain/commission.ts";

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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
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
          `SELECT p.id, p.full_name, p.branch_id, p.active, pc.category,
                  p.specialty, p.document, p.license_number, p.hire_date::text AS hire_date
             FROM scheduling.professional p
             LEFT JOIN staff.professional_category pc
               ON pc.tenant_id = p.tenant_id AND pc.professional_id = p.id
            WHERE p.active ORDER BY p.full_name`,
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
      const query = request.query as { professionalId?: string; limit?: string; cursor?: string };
      reply.send(
        await listSettlements(contexto(request), query.professionalId, {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        }),
      );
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

  /** Asigna quién derivó un turno (CMS-02): su comisión se devenga aparte, al mismo tiempo. */
  app.put("/v1/staff/appointments/:id/referral", async (request, reply) => {
    try {
      await requirePermission("staff.referral.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { referredById?: string };
      if (!body?.referredById) {
        throw new DomainError("VALIDATION_FAILED", "referredById es obligatorio");
      }
      reply.send(await setAppointmentReferral(contexto(request), id, body.referredById));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Fija la categoría de un profesional, de la que depende su honorario por sesión (CMS-06). */
  app.post("/v1/staff/professionals/:id/category", async (request, reply) => {
    try {
      await requirePermission("staff.category.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { category?: string };
      if (!body?.category?.trim()) {
        throw new DomainError("VALIDATION_FAILED", "category es obligatoria");
      }
      reply.send(await setProfessionalCategory(contexto(request), id, body.category));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/staff/fee-rates", async (request, reply) => {
    try {
      await requirePermission("staff.fee_rate.write")(request as AuthedRequest, reply);
      const body = request.body as { category?: string; valueMinor?: number; validFrom?: string };
      if (!body?.category || body.valueMinor === undefined) {
        throw new DomainError("VALIDATION_FAILED", "category y valueMinor son obligatorios");
      }
      reply.code(201).send(
        await createFeeRate(contexto(request), {
          category: body.category,
          valueMinor: BigInt(body.valueMinor),
          ...(body.validFrom ? { validFrom: body.validFrom } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/staff/fee-rates", async (request, reply) => {
    try {
      const query = request.query as { category?: string };
      reply.send({ feeRates: await listFeeRates(contexto(request), query.category) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Revierte una comisión devengada (CMS-04): queda con su motivo, no desaparece. */
  app.post("/v1/staff/commissions/:entryId/reverse", async (request, reply) => {
    try {
      await requirePermission("staff.commission.reverse")(request as AuthedRequest, reply);
      const { entryId } = request.params as { entryId: string };
      const body = request.body as { reason?: string };
      if (!body?.reason?.trim()) {
        throw new DomainError("VALIDATION_FAILED", "reason es obligatorio");
      }
      reply.send(await reverseCommission(contexto(request), entryId, body.reason));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Reporte de comisiones por período, persona y concepto (CMS-07). Lectura sensible: dinero. */
  app.get("/v1/staff/commissions/report", async (request, reply) => {
    try {
      await requirePermission("staff.commission.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        professionalId?: string;
        concept?: Concept;
      };
      if (!query.from || !query.to) {
        throw new DomainError("VALIDATION_FAILED", "from y to son obligatorios");
      }
      reply.send(
        await commissionsReport(contexto(request), {
          from: query.from,
          to: query.to,
          ...(query.professionalId ? { professionalId: query.professionalId } : {}),
          ...(query.concept ? { concept: query.concept } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Fija un objetivo comercial por período (RRH-06). El avance nunca se carga, se calcula. */
  app.post("/v1/staff/targets", async (request, reply) => {
    try {
      await requirePermission("staff.target.write")(request as AuthedRequest, reply);
      const body = request.body as {
        professionalId?: string;
        periodStart?: string;
        periodEnd?: string;
        targetMinor?: number;
      };
      if (!body?.professionalId || !body?.periodStart || !body?.periodEnd || !body.targetMinor) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "professionalId, periodStart, periodEnd y targetMinor son obligatorios",
        );
      }
      reply.code(201).send(
        await setSalesTarget(contexto(request), {
          professionalId: body.professionalId,
          periodStart: body.periodStart,
          periodEnd: body.periodEnd,
          targetMinor: BigInt(body.targetMinor),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Avance de los objetivos comerciales de un profesional (RRH-06). Lectura sensible: dinero. */
  app.get("/v1/staff/targets", async (request, reply) => {
    try {
      await requirePermission("staff.target.read")(request as AuthedRequest, reply);
      const query = request.query as { professionalId?: string };
      if (!query.professionalId) {
        throw new DomainError("VALIDATION_FAILED", "professionalId es obligatorio");
      }
      reply.send({ targets: await listSalesTargets(contexto(request), query.professionalId) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
