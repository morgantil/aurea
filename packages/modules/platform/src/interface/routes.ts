/**
 * Rutas de plataforma.
 *
 * Solo operadores: `POST /v1/platform/auth/login` emite un token de sesión con contraseña
 * (PLT-12, ADR-014, HU-117); el resto de las rutas lo exige vía `requireOperator`.
 */

import { withPlatformTx } from "@aurea/db";
import { DomainError, type TenantId, toProblem } from "@aurea/kernel";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { cancelClosure, requestClosure } from "../application/closure.ts";
import { listErrors } from "../application/error-log.ts";
import { exportTenantData } from "../application/export-tenant.ts";
import {
  cambiarEstadoFactura,
  emitirFacturasDelPeriodo,
  listarFacturas,
} from "../application/invoices.ts";
import { enabledModules, listFlags, setFlag, toggleModule } from "../application/modules.ts";
import {
  authenticateOperator,
  loginOperator,
  type Operador,
} from "../application/operator-auth.ts";
import {
  asignarPlan,
  cambiarEstadoPlan,
  crearPlan,
  listarPlanes,
  previsualizarCambioPlan,
} from "../application/plans.ts";
import { cancelarAlta, provisionTenantComplete } from "../application/provision-complete.ts";
import { changeTenantStatus, resolveTenantByHost } from "../application/resolve-tenant.ts";
import { resumenNegocio } from "../application/summary.ts";
import { abrirSoporte, cerrarSoporte } from "../application/support.ts";
import { listarCentros, type OrdenCentros } from "../application/tenant-listing.ts";
import { usageReport } from "../application/usage-report.ts";
import type { TenantStatus } from "../domain/tenant.ts";
import { MODULE_CATALOG } from "../domain/tenant.ts";

/**
 * Resuelve el token a un superadmin concreto.
 *
 * Ya no hay un secreto compartido: cada operador tiene su token y la auditoría sabe quién entró.
 */
async function requireOperator(request: FastifyRequest): Promise<Operador> {
  const header = request.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return authenticateOperator(token);
}

function fail(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

export async function platformRoutes(app: FastifyInstance): Promise<void> {
  /** Login del superadmin (PLT-12, ADR-014, HU-117): sin sesión todavía, es justamente esto. */
  app.post("/v1/platform/auth/login", async (request, reply) => {
    try {
      const body = request.body as { email?: string; password?: string };
      if (!body?.email || !body?.password) {
        throw new DomainError("VALIDATION_FAILED", "email y password son obligatorios");
      }
      const resultado = await loginOperator(body.email, body.password);
      reply.code(200).send(resultado);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/platform/tenants", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const body = request.body as {
        name?: string;
        subdomain?: string;
        planId?: string;
        adminEmail?: string;
        adminName?: string;
      };
      if (!body?.name || !body?.subdomain) {
        throw new DomainError("VALIDATION_FAILED", "nombre y subdominio son obligatorios");
      }
      if (!body.adminEmail || !body.adminName) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "el administrador del centro es obligatorio: correo y nombre",
        );
      }
      const result = await provisionTenantComplete({
        name: body.name,
        subdomain: body.subdomain,
        adminEmail: body.adminEmail,
        adminName: body.adminName,
        actorId: operador.id,
        ...(body.planId ? { planId: body.planId } : {}),
      });
      reply.code(201).send({
        tenantId: result.tenantId,
        host: result.host,
        status: result.status,
        admin: result.admin,
      });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Cancela un alta que quedó en «Falló»: libera el subdominio para reintentar desde cero. */
  app.delete("/v1/platform/tenants/:id", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      reply.send(await cancelarAlta(id));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Abre una sesión de soporte sobre un centro; el servidor resuelve el administrador. */
  app.post("/v1/platform/tenants/:id/support-sessions", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string; minutes?: number };
      reply.code(201).send(
        await abrirSoporte({
          tenantId: id,
          operatorId: operador.id,
          reason: body?.reason ?? "",
          ...(body?.minutes ? { minutes: body.minutes } : {}),
        }).catch((error: unknown) => {
          // sin esto el 500 no dice nada y diagnosticar es adivinar
          console.error(
            "soporte:",
            error instanceof Error ? `${error.message}\n${error.stack}` : error,
          );
          throw error;
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/platform/tenants/:id/support-sessions/:sessionId", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id, sessionId } = request.params as { id: string; sessionId: string };
      reply.send(await cerrarSoporte({ tenantId: id, sessionId, operatorId: operador.id }));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Catálogo completo de planes, con precio y cuántos centros usa cada uno. */
  app.get("/v1/platform/plans", async (request, reply) => {
    try {
      await requireOperator(request);
      reply.send(await listarPlanes());
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Crea un plan nuevo en el catálogo (HU-005.5). */
  app.post("/v1/platform/plans", async (request, reply) => {
    try {
      await requireOperator(request);
      const body = request.body as {
        code?: string;
        name?: string;
        priceMinor?: string;
        currency?: string;
        limits?: { metric: string; value: number | null }[];
      };
      if (!body?.code || !body?.name || body.priceMinor === undefined || !body?.currency) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "code, name, priceMinor y currency son obligatorios",
        );
      }
      reply.code(201).send(
        await crearPlan({
          code: body.code,
          name: body.name,
          priceMinor: BigInt(body.priceMinor),
          currency: body.currency,
          ...(body.limits ? { limits: body.limits } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Facturas que la plataforma le emite a los centros. */
  app.get("/v1/platform/invoices", async (request, reply) => {
    try {
      await requireOperator(request);
      reply.send(await listarFacturas());
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Emite las facturas del período para los centros activos con plan. */
  app.post("/v1/platform/invoices/run", async (request, reply) => {
    try {
      await requireOperator(request);
      const body = request.body as { month?: string };
      reply.code(201).send(await emitirFacturasDelPeriodo(body?.month));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Marca una factura como pagada o la anula con motivo. */
  app.post("/v1/platform/invoices/:id/status", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { action?: "pagar" | "anular"; reason?: string };
      if (body?.action !== "pagar" && body?.action !== "anular") {
        throw new DomainError("VALIDATION_FAILED", "action debe ser pagar o anular");
      }
      reply.send(await cambiarEstadoFactura(id, body.action, body.reason));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Activa o desactiva un plan. Un plan en uso no se puede desactivar. */
  app.post("/v1/platform/plans/:id/status", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { active?: boolean };
      if (typeof body?.active !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "active es obligatorio");
      }
      reply.send(await cambiarEstadoPlan(id, body.active));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Previsualiza el prorrateo de cambiar a este plan, sin confirmarlo (HU-005.3). */
  app.get("/v1/platform/tenants/:id/plan/preview", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const query = request.query as { planId?: string };
      if (!query?.planId) throw new DomainError("VALIDATION_FAILED", "planId es obligatorio");
      reply.send(await previsualizarCambioPlan(id, query.planId));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Asigna un plan a un centro. */
  app.post("/v1/platform/tenants/:id/plan", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { planId?: string };
      if (!body?.planId) throw new DomainError("VALIDATION_FAILED", "planId es obligatorio");
      reply.send(await asignarPlan(id, body.planId, operador.id));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Números del negocio: centros, estados y facturación mensual estimada. */
  app.get("/v1/platform/summary", async (request, reply) => {
    try {
      await requireOperator(request);
      reply.send(await resumenNegocio());
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/platform/tenants", async (request, reply) => {
    try {
      await requireOperator(request);
      const query = request.query as { limit?: string; offset?: string; sort?: string };
      const ordenesValidos: OrdenCentros[] = ["created_at", "mrr", "last_access"];
      const sort = ordenesValidos.includes(query.sort as OrdenCentros)
        ? (query.sort as OrdenCentros)
        : "created_at";
      const resultado = await listarCentros({
        ...(query.limit ? { limit: Number(query.limit) } : {}),
        ...(query.offset ? { offset: Number(query.offset) } : {}),
        sort,
      });
      reply.send(resultado);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/platform/tenants/:id", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id } = request.params as { id: string };
      const tenant = await withPlatformTx(async (tx) => {
        const { rows } = await tx.query(
          `SELECT t.id, t.name, t.status, t.plan_id, t.closes_at, r.host
             FROM platform.tenant t
             LEFT JOIN platform.tenant_route r ON r.tenant_id = t.id
            WHERE t.id = $1`,
          [id],
        );
        return rows[0];
      });
      if (!tenant) throw new DomainError("NOT_FOUND", "el negocio no existe", { id });
      reply.send({ tenant, modules: await enabledModules(id) });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Uso y métricas por negocio, por período (PLT-09, HU-090). Sin fechas, usa el mes en curso. */
  app.get("/v1/platform/tenants/:id/usage", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const query = request.query as { from?: string; to?: string };
      reply.send(
        await usageReport(id as TenantId, {
          ...(query.from ? { from: query.from } : {}),
          ...(query.to ? { to: query.to } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Errores (5xx) de un negocio, paginados por cursor (PLT-09, HU-159). */
  app.get("/v1/platform/tenants/:id/errors", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: string; cursor?: string };
      reply.send(
        await listErrors(id as TenantId, {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/platform/tenants/:id/status", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id } = request.params as { id: string };
      const { status } = request.body as { status?: TenantStatus };
      if (!status) throw new DomainError("VALIDATION_FAILED", "status es obligatorio");
      await changeTenantStatus(id, status);
      reply.send({ tenantId: id, status });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Cierre con período de gracia (PLT-11): nunca cierra de una. */
  app.post("/v1/platform/tenants/:id/request-closure", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { graceDays?: number };
      reply.send(await requestClosure(id, body?.graceDays));
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/platform/tenants/:id/cancel-closure", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      reply.send(await cancelClosure(id));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Exportación completa de los datos del negocio, en formato abierto (PLT-11). */
  app.get("/v1/platform/tenants/:id/export", async (request, reply) => {
    try {
      await requireOperator(request);
      const { id } = request.params as { id: string };
      reply.send(await exportTenantData(id));
    } catch (error) {
      fail(reply, error);
    }
  });

  /**
   * Catálogo de módulos con sus dependencias (HU-156): lo necesita el panel para armar los
   * toggles de activación sin que el cliente web tenga que conocer `MODULE_CATALOG` a mano.
   */
  app.get("/v1/platform/modules", async (request, reply) => {
    try {
      await requireOperator(request);
      reply.send({ modules: MODULE_CATALOG });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/platform/tenants/:id/modules", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const { id } = request.params as { id: string };
      const body = request.body as { module?: string; enabled?: boolean; branchId?: string };
      if (!body?.module || typeof body.enabled !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "module y enabled son obligatorios");
      }
      const result = await toggleModule({
        tenantId: id,
        moduleKey: body.module,
        enabled: body.enabled,
        ...(body.branchId ? { branchId: body.branchId } : {}),
      });
      reply.send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Lista todos los flags, globales y por negocio (HU-157). */
  app.get("/v1/platform/flags", async (request, reply) => {
    try {
      await requireOperator(request);
      reply.send({ flags: await listFlags() });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/platform/flags", async (request, reply) => {
    try {
      const operador = await requireOperator(request);
      const body = request.body as { key?: string; enabled?: boolean; tenantId?: string };
      if (!body?.key || typeof body.enabled !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "key y enabled son obligatorios");
      }
      await setFlag({
        key: body.key,
        enabled: body.enabled,
        ...(body.tenantId ? { tenantId: body.tenantId } : {}),
      });
      reply.send({ key: body.key, enabled: body.enabled });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Resolución pública por host: la usa la web para saber a qué negocio sirve. */
  app.get("/v1/tenant/resolve", async (request, reply) => {
    try {
      const host = (request.query as { host?: string })?.host ?? request.headers.host ?? "";
      const tenant = await resolveTenantByHost(host);
      reply.send(tenant);
    } catch (error) {
      fail(reply, error);
    }
  });
}

export { resolveTenantByHost };
