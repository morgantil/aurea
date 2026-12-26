/**
 * Rutas de reportes.
 *
 * Los nueve reportes comparten un permiso (`reports.read`): son datos de dinero, agenda y ventas
 * del negocio — sensibles por el mismo criterio que ya usa `ADR-012` (dinero, salud, auditoría,
 * retención, facturación), y antes de esta revisión ninguno lo pedía.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { recordAccess } from "@aurea/module-audit";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  agendaDetail,
  appointmentsSummary,
  cashControl,
  clientsAtRisk,
  dashboard,
  firstVisits,
  inventoryConsumption,
  inventoryMovements,
  noShowReport,
  paymentsByMethod,
  professionalProduction,
  profitability,
  profitabilityByPaymentMethod,
  profitabilityByService,
  quotesReport,
  type ReportsContext,
  retention,
  revenueRanking,
  revenueSummary,
  salesReport,
  signupCohorts,
  topServices,
} from "../application/reports.ts";
import { toCsv } from "../domain/export.ts";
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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

/**
 * Si pidieron `?format=csv`, responde el archivo y deja el registro de acceso (REP-03). Si no,
 * no hace nada: quien llama sigue con su respuesta JSON de siempre.
 */
async function siCsv(
  request: FastifyRequest,
  reply: FastifyReply,
  reportName: string,
  rows: Record<string, unknown>[],
): Promise<boolean> {
  const query = request.query as { format?: string };
  if (query.format !== "csv") return false;

  await recordAccess(contexto(request), {
    action: "reports.export",
    entityType: "report",
    detail: { report: reportName, format: "csv", query: request.query as Record<string, unknown> },
  });

  reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${reportName}.csv"`)
    .send(toCsv(rows));
  return true;
}

export async function reportsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/reports/dashboard", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await dashboard(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/revenue", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await revenueSummary(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/appointments", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await appointmentsSummary(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/top-services", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        limit?: string;
        branchId?: string;
      };
      const services = await topServices(
        contexto(request),
        periodo(query),
        query.limit ? Number(query.limit) : 10,
        query.branchId,
      );
      if (await siCsv(request, reply, "top-services", services)) return;
      reply.send({ services });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/retention", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await retention(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/payments", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const methods = await paymentsByMethod(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "payments", methods)) return;
      reply.send({ methods });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/cash-control", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await cashControl(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "cash-control", resultado.sessions)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/first-visits", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await firstVisits(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "first-visits", resultado.patients)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/profitability", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await profitability(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "profitability", resultado.sessions)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Rentabilidad agrupada por servicio y sucursal del período (REP-08, HU-121). */
  app.get("/v1/reports/profitability-by-service", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await profitabilityByService(
        contexto(request),
        periodo(query),
        query.branchId,
      );
      if (await siCsv(request, reply, "profitability-by-service", resultado.services)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/reports/agenda-detail", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await agendaDetail(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "agenda-detail", resultado.appointments)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Producción por profesional del período: sesiones, ingreso y servicios prestados (REP-07). */
  app.get("/v1/reports/professional-production", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await professionalProduction(
        contexto(request),
        periodo(query),
        query.branchId,
      );
      const filas = resultado.professionals.flatMap((p) =>
        p.services.map((s) => ({
          professionalId: p.professionalId,
          professionalName: p.professionalName,
          serviceName: s.serviceName,
          sessions: s.sessions,
          revenueMinor: s.revenueMinor,
        })),
      );
      if (await siCsv(request, reply, "professional-production", filas)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Rentabilidad por medio de pago del período: ingreso, costo financiero y margen (REP-09). */
  app.get("/v1/reports/payment-method-profitability", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await profitabilityByPaymentMethod(
        contexto(request),
        periodo(query),
        query.branchId,
      );
      if (await siCsv(request, reply, "payment-method-profitability", resultado.methods)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Ventas por asesor, origen y estado del período (REP-06). */
  app.get("/v1/reports/sales", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await salesReport(contexto(request), periodo(query), query.branchId);
      if (await siCsv(request, reply, "sales", resultado.sales)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Presupuestos del período: pendientes vs. convertidos (REP-06). */
  app.get("/v1/reports/quotes", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      reply.send(await quotesReport(contexto(request), periodo(query), query.branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Inasistencias del período, filtrables por cliente, profesional y sucursal (AGE-16). */
  app.get("/v1/reports/no-shows", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        patientId?: string;
        professionalId?: string;
        branchId?: string;
      };
      const resultado = await noShowReport(contexto(request), periodo(query), {
        ...(query.patientId ? { patientId: query.patientId } : {}),
        ...(query.professionalId ? { professionalId: query.professionalId } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
      });
      if (await siCsv(request, reply, "no-shows", resultado.noShows)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Consumo de insumos por período y sucursal, valuado al costo vigente (REP-11). */
  app.get("/v1/reports/inventory-consumption", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
      };
      const resultado = await inventoryConsumption(
        contexto(request),
        periodo(query),
        query.branchId,
      );
      if (await siCsv(request, reply, "inventory-consumption", resultado.products)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Movimientos de insumos del período: auditoría completa, filtrable por sucursal e insumo (REP-11). */
  app.get("/v1/reports/inventory-movements", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
        productId?: string;
      };
      const resultado = await inventoryMovements(contexto(request), periodo(query), {
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.productId ? { productId: query.productId } : {}),
      });
      if (await siCsv(request, reply, "inventory-movements", resultado.movements)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Cohortes de alta por mes: cuántos pacientes y qué porcentaje se retuvo alguna vez (REP-10). */
  app.get("/v1/reports/client-cohorts", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as { months?: string };
      const resultado = await signupCohorts(
        contexto(request),
        query.months ? Number(query.months) : undefined,
      );
      if (await siCsv(request, reply, "client-cohorts", resultado.cohorts)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Clientes activos sin turnos ni presupuestos en 360 días (REP-10). */
  app.get("/v1/reports/clients-at-risk", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as { branchId?: string };
      const resultado = await clientsAtRisk(contexto(request), query.branchId);
      if (await siCsv(request, reply, "clients-at-risk", resultado.patients)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Ranking de clientes por facturación del período (REP-10). */
  app.get("/v1/reports/client-revenue-ranking", async (request, reply) => {
    try {
      await requirePermission("reports.read")(request as AuthedRequest, reply);
      const query = request.query as {
        from?: string;
        to?: string;
        month?: string;
        branchId?: string;
        limit?: string;
      };
      const resultado = await revenueRanking(
        contexto(request),
        periodo(query),
        query.branchId,
        query.limit ? Number(query.limit) : undefined,
      );
      if (await siCsv(request, reply, "client-revenue-ranking", resultado.ranking)) return;
      reply.send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });
}
