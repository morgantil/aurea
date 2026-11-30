/**
 * Rutas de reportes.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  agendaDetail,
  appointmentsSummary,
  cashControl,
  dashboard,
  firstVisits,
  paymentsByMethod,
  profitability,
  type ReportsContext,
  retention,
  revenueSummary,
  topServices,
} from "../application/reports.ts";
import { monthPeriod, type Period } from "../domain/metrics.ts";

function contexto(request: FastifyRequest): ReportsContext {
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

/** Si no se indica período, se usa el mes en curso. */
function periodo(query: { from?: string; to?: string; month?: string }): Period {
  if (query.from && query.to) return { from: query.from, to: query.to };
  const mes = query.month ?? new Date().toISOString().slice(0, 7);
  return monthPeriod(mes);
}

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function reportsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/reports/dashboard", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await dashboard(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/revenue", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await revenueSummary(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/appointments", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await appointmentsSummary(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/top-services", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string; limit?: string };
      reply.send({
        services: await topServices(
          contexto(request),
          periodo(query),
          query.limit ? Number(query.limit) : 10,
        ),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/retention", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await retention(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/payments", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send({ methods: await paymentsByMethod(contexto(request), periodo(query)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/cash-control", async (request, reply) => {
    try {
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await cashControl(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/first-visits", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await firstVisits(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/profitability", async (request, reply) => {
    try {
      const query = request.query as { from?: string; to?: string; month?: string };
      reply.send(await profitability(contexto(request), periodo(query)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/agenda-detail", async (request, reply) => {
    try {
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await agendaDetail(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
