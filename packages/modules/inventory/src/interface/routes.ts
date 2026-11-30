/**
 * Rutas de inventario.
 */

import { DomainError, parse, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { listServiceConsumption, removeServiceConsumption } from "../application/consumption.ts";
import {
  adjustStock,
  consumeForAppointment,
  createProduct,
  type InventoryContext,
  listProducts,
  movements,
  moveStock,
  setConsumption,
  stockByBranch,
} from "../application/inventory.ts";
import type { MovementKind } from "../domain/inventory.ts";

function contexto(request: FastifyRequest): InventoryContext {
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

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/inventory/products", async (request, reply) => {
    try {
      reply.send({ products: await listProducts(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/products", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const body = request.body as {
        code?: string;
        name?: string;
        unit?: string;
        cost?: string;
        price?: string;
        minStock?: number;
      };
      if (!body?.code || !body?.name) {
        throw new DomainError("VALIDATION_FAILED", "code y name son obligatorios");
      }
      reply.code(201).send(
        await createProduct(contexto(request), {
          code: body.code,
          name: body.name,
          ...(body.unit ? { unit: body.unit } : {}),
          ...(body.cost ? { costMinor: parse(body.cost, "ARS").amount } : {}),
          ...(body.price ? { priceMinor: parse(body.price, "ARS").amount } : {}),
          ...(body.minStock !== undefined ? { minStock: body.minStock } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/movements", async (request, reply) => {
    try {
      await requirePermission("inventory.movement.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        productId?: string;
        kind?: MovementKind;
        quantity?: number;
        reason?: string;
        reference?: string;
      };
      if (!body?.branchId || !body?.productId || !body?.kind || body.quantity === undefined) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del movimiento");
      }
      reply.code(201).send(
        await moveStock(contexto(request), {
          branchId: body.branchId,
          productId: body.productId,
          kind: body.kind,
          quantity: body.quantity,
          ...(body.reason ? { reason: body.reason } : {}),
          ...(body.reference ? { reference: body.reference } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/adjust", async (request, reply) => {
    try {
      await requirePermission("inventory.movement.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        productId?: string;
        counted?: number;
        reason?: string;
      };
      if (!body?.branchId || !body?.productId || body.counted === undefined) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del ajuste");
      }
      reply.send(
        await adjustStock(contexto(request), {
          branchId: body.branchId,
          productId: body.productId,
          counted: body.counted,
          reason: body.reason ?? "",
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/stock", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      reply.send({ stock: await stockByBranch(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/products/:id/movements", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const query = request.query as { branchId?: string };
      reply.send({ movements: await movements(contexto(request), id, query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/services/:id/consumption", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await listServiceConsumption(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/inventory/services/:id/consumption/:productId", async (request, reply) => {
    try {
      await requirePermission("inventory.consumption.write")(request as AuthedRequest, reply);
      const { id, productId } = request.params as { id: string; productId: string };
      reply.send(await removeServiceConsumption(contexto(request), id, productId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/services/:id/consumption", async (request, reply) => {
    try {
      await requirePermission("inventory.consumption.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { productId?: string; quantity?: number };
      if (!body?.productId || body.quantity === undefined) {
        throw new DomainError("VALIDATION_FAILED", "productId y quantity son obligatorios");
      }
      reply.code(201).send(
        await setConsumption(contexto(request), {
          serviceId: id,
          productId: body.productId,
          quantity: body.quantity,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/appointments/:id/consume", async (request, reply) => {
    try {
      await requirePermission("inventory.consume")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await consumeForAppointment(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
