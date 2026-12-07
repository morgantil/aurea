/**
 * Ruta del tablero de retención (RET-09).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import { monthPeriod, type Period } from "@aurea/module-reports";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { retentionDashboard } from "../application/retention-dashboard.ts";
import type { EngagementContext } from "../application/segment.ts";

function contexto(request: FastifyRequest): EngagementContext {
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

/** Si no se indica período, se usa el mes en curso — misma convención que `reports`. */
function periodo(query: { from?: string; to?: string; month?: string }): Period {
  if (query.from && query.to) return { from: query.from, to: query.to };
  const mes = query.month ?? new Date().toISOString().slice(0, 7);
  return monthPeriod(mes);
}

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function retentionDashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/retention-dashboard", async (request, reply) => {
    try {
      await requirePermission("engagement.dashboard.read")(request as AuthedRequest, reply);
      const query = request.query as { from?: string; to?: string; month?: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await retentionDashboard(contexto(request), periodo(query), restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
