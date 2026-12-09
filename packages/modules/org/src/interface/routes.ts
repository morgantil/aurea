/**
 * Rutas de organización.
 *
 * Mientras no exista identidad real (paso 0.7), el contexto de desarrollo se toma de las
 * cabeceras `x-tenant-id` y `x-user-id`. Es explícito y temporal: en producción esto no existe.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  addHoliday,
  createBranch,
  createLegalEntity,
  deactivateBranch,
  getTerminology,
  listBranches,
  listHolidays,
  listLegalEntities,
  type OrgContext,
  removeHoliday,
  resolveSettings,
  setCertificateExpiry,
  setSetting,
  setTerminology,
} from "../application/org.ts";
import type { ScopeType } from "../domain/org.ts";

function devContext(request: FastifyRequest): OrgContext {
  const tenantId = request.headers["x-tenant-id"];
  const userId = request.headers["x-user-id"];
  if (typeof tenantId !== "string" || typeof userId !== "string") {
    throw new DomainError("UNAUTHENTICATED", "faltan x-tenant-id y x-user-id");
  }
  return { tenantId: tenantId as TenantId, userId: userId as UserId };
}

function fail(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problem = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problem.status).type("application/problem+json").send(problem);
}

export async function orgRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/org/legal-entities", async (request, reply) => {
    try {
      await requirePermission("org.legal_entity.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const body = request.body as { legalName?: string; taxId?: string; taxCondition?: string };
      const result = await createLegalEntity(context, {
        legalName: body?.legalName ?? "",
        taxId: body?.taxId ?? "",
        taxCondition: body?.taxCondition ?? "",
      });
      reply.code(201).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/org/legal-entities", async (request, reply) => {
    try {
      reply.send({ legalEntities: await listLegalEntities(devContext(request)) });
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Configura el vencimiento del certificado fiscal (COB-08, HU-120). */
  app.put("/v1/org/legal-entities/:id/certificate", async (request, reply) => {
    try {
      await requirePermission("org.legal_entity.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { expiresAt?: string };
      if (!body?.expiresAt) {
        throw new DomainError("VALIDATION_FAILED", "expiresAt es obligatorio");
      }
      await setCertificateExpiry(devContext(request), id, body.expiresAt);
      reply.code(200).send({ ok: true });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.post("/v1/org/branches", async (request, reply) => {
    try {
      await requirePermission("org.branch.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const body = request.body as {
        name?: string;
        legalEntityId?: string;
        timeZone?: string;
        fiscalPoint?: string;
        address?: string;
      };
      const result = await createBranch(context, {
        name: body?.name ?? "",
        legalEntityId: body?.legalEntityId ?? "",
        timeZone: body?.timeZone ?? "America/Argentina/Buenos_Aires",
        ...(body?.fiscalPoint ? { fiscalPoint: body.fiscalPoint } : {}),
        ...(body?.address ? { address: body.address } : {}),
      });
      reply.code(201).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/org/branches", async (request, reply) => {
    try {
      reply.send({ branches: await listBranches(devContext(request)) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/org/branches/:id", async (request, reply) => {
    try {
      await requirePermission("org.branch.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const { id } = request.params as { id: string };
      const hard = (request.query as { hard?: string })?.hard === "true";
      reply.send(await deactivateBranch(context, id, { hard }));
    } catch (error) {
      fail(reply, error);
    }
  });

  /** Feriados del negocio (ORG-03): se suman al calendario propio de cada sucursal. */
  app.post("/v1/org/holidays", async (request, reply) => {
    try {
      await requirePermission("org.holiday.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const body = request.body as { day?: string; name?: string; country?: string };
      const result = await addHoliday(context, {
        day: body?.day ?? "",
        name: body?.name ?? "",
        ...(body?.country ? { country: body.country } : {}),
      });
      reply.code(201).send(result);
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/org/holidays", async (request, reply) => {
    try {
      const query = request.query as { year?: string };
      reply.send({ holidays: await listHolidays(devContext(request), query.year) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.delete("/v1/org/holidays/:id", async (request, reply) => {
    try {
      await requirePermission("org.holiday.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      await removeHoliday(devContext(request), id);
      reply.code(204).send();
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/org/settings", async (request, reply) => {
    try {
      const context = devContext(request);
      const query = request.query as { keys?: string; branchId?: string };
      const keys = (query.keys ?? "").split(",").filter(Boolean);
      if (keys.length === 0) {
        throw new DomainError("VALIDATION_FAILED", "indicá al menos una clave en ?keys=");
      }
      reply.send({ settings: await resolveSettings(context, keys, query.branchId) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.put("/v1/org/settings", async (request, reply) => {
    try {
      await requirePermission("org.setting.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const body = request.body as {
        key?: string;
        value?: unknown;
        scopeType?: ScopeType;
        scopeId?: string;
      };
      if (!body?.key || !body?.scopeType) {
        throw new DomainError("VALIDATION_FAILED", "key y scopeType son obligatorios");
      }
      reply.send(
        await setSetting(context, {
          key: body.key,
          value: body.value,
          scopeType: body.scopeType,
          ...(body.scopeId ? { scopeId: body.scopeId } : {}),
        }),
      );
    } catch (error) {
      fail(reply, error);
    }
  });

  app.get("/v1/org/terminology", async (request, reply) => {
    try {
      const context = devContext(request);
      const query = request.query as { keys?: string };
      const keys = (query.keys ?? "party.singular,appointment.singular").split(",").filter(Boolean);
      reply.send({ terminology: await getTerminology(context, keys) });
    } catch (error) {
      fail(reply, error);
    }
  });

  app.put("/v1/org/terminology", async (request, reply) => {
    try {
      await requirePermission("org.setting.write")(request as AuthedRequest, reply);
      const context = devContext(request);
      const body = request.body as { values?: Record<string, string> };
      if (!body?.values || Object.keys(body.values).length === 0) {
        throw new DomainError("VALIDATION_FAILED", "values es obligatorio");
      }
      await setTerminology(context, body.values);
      reply.send({ updated: Object.keys(body.values).length });
    } catch (error) {
      fail(reply, error);
    }
  });
}
