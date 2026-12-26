/**
 * Rutas de catálogo.
 */

import {
  DomainError,
  monedaDelTenant,
  parse,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  type CatalogContext,
  createCategory,
  createPackage,
  createService,
  disableServiceBranch,
  enableServiceBranch,
  listCategories,
  listServiceBranches,
  listServices,
  setPrice,
} from "../application/catalog.ts";

function contexto(request: FastifyRequest): CatalogContext {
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

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/catalog/services", async (request, reply) => {
    try {
      const query = request.query as {
        branchId?: string;
        onDate?: string;
        includeInactive?: string;
      };
      reply.send({
        services: await listServices(contexto(request), {
          ...(query.branchId ? { branchId: query.branchId } : {}),
          ...(query.onDate ? { onDate: query.onDate } : {}),
          ...(query.includeInactive === "true" ? { includeInactive: true } : {}),
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/catalog/services", async (request, reply) => {
    try {
      await requirePermission("catalog.service.write")(request as AuthedRequest, reply);
      const body = request.body as {
        code?: string;
        name?: string;
        durationMinutes?: number;
        categoryId?: string;
        price?: string;
        branchId?: string;
      };
      const precio = body?.price
        ? parse(body.price, monedaDelTenant(request.headers)).amount
        : undefined;
      const resultado = await createService(contexto(request), {
        code: body?.code ?? "",
        name: body?.name ?? "",
        durationMinutes: Number(body?.durationMinutes ?? 0),
        ...(body?.categoryId ? { categoryId: body.categoryId } : {}),
        ...(precio !== undefined ? { priceMinor: precio } : {}),
        ...(body?.branchId ? { branchId: body.branchId } : {}),
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/catalog/services/:id/prices", async (request, reply) => {
    try {
      await requirePermission("catalog.price.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { amount?: string; branchId?: string; validFrom?: string };
      if (!body?.amount) throw new DomainError("VALIDATION_FAILED", "amount es obligatorio");
      const monto = parse(body.amount, monedaDelTenant(request.headers)).amount;
      reply.code(201).send(
        await setPrice(contexto(request), {
          serviceId: id,
          amountMinor: monto,
          ...(body.branchId ? { branchId: body.branchId } : {}),
          ...(body.validFrom ? { validFrom: body.validFrom } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Categorías del catálogo (CAT-10). */
  app.post("/v1/catalog/categories", async (request, reply) => {
    try {
      await requirePermission("catalog.category.write")(request as AuthedRequest, reply);
      const body = request.body as { name?: string; sortOrder?: number };
      reply.code(201).send(
        await createCategory(contexto(request), {
          name: body?.name ?? "",
          ...(body?.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/catalog/categories", async (request, reply) => {
    try {
      reply.send({ categories: await listCategories(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Disponibilidad de un servicio por sucursal (CAT-09). */
  app.post("/v1/catalog/services/:id/branches", async (request, reply) => {
    try {
      await requirePermission("catalog.service.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { branchId?: string };
      if (!body?.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      await enableServiceBranch(contexto(request), { serviceId: id, branchId: body.branchId });
      reply.code(201).send({ serviceId: id, branchId: body.branchId });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/catalog/services/:id/branches", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ branchIds: await listServiceBranches(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/catalog/services/:id/branches/:branchId", async (request, reply) => {
    try {
      await requirePermission("catalog.service.write")(request as AuthedRequest, reply);
      const { id, branchId } = request.params as { id: string; branchId: string };
      await disableServiceBranch(contexto(request), { serviceId: id, branchId });
      reply.code(204).send();
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/catalog/packages", async (request, reply) => {
    try {
      await requirePermission("catalog.package.write")(request as AuthedRequest, reply);
      const body = request.body as {
        code?: string;
        name?: string;
        price?: string;
        items?: { serviceId?: string; productId?: string; quantity: number }[];
      };
      if (!body?.price) throw new DomainError("VALIDATION_FAILED", "price es obligatorio");
      const resultado = await createPackage(contexto(request), {
        code: body.code ?? "",
        name: body.name ?? "",
        priceMinor: parse(body.price, monedaDelTenant(request.headers)).amount,
        items: body.items ?? [],
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });
}
