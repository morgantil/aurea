/**
 * Rutas de inventario.
 */

import {
  type AdjustmentInput,
  type CurrencyCode,
  DomainError,
  monedaDelTenant,
  parse,
  type RoundingMode,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { listServiceConsumption, removeServiceConsumption } from "../application/consumption.ts";
import {
  activateProduct,
  adjustStock,
  applyProductPriceUpdate,
  consumeForAppointment,
  consumeLot,
  createProduct,
  createSupplier,
  deactivateProduct,
  disableProductBranch,
  enableProductBranch,
  type InventoryContext,
  listLots,
  listProductBranches,
  listProducts,
  listSuppliers,
  movements,
  moveStock,
  previewProductPriceUpdate,
  receiveLot,
  setConsumption,
  stockByBranch,
  stockValuation,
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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function inventoryRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/inventory/products", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      reply.send({ products: await listProducts(contexto(request), query.branchId) });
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
        categoryId?: string;
        supplier?: string;
        storageConditions?: string;
      };
      if (!body?.code || !body?.name) {
        throw new DomainError("VALIDATION_FAILED", "code y name son obligatorios");
      }
      reply.code(201).send(
        await createProduct(contexto(request), {
          code: body.code,
          name: body.name,
          ...(body.unit ? { unit: body.unit } : {}),
          ...(body.cost
            ? { costMinor: parse(body.cost, monedaDelTenant(request.headers)).amount }
            : {}),
          ...(body.price
            ? { priceMinor: parse(body.price, monedaDelTenant(request.headers)).amount }
            : {}),
          ...(body.minStock !== undefined ? { minStock: body.minStock } : {}),
          ...(body.categoryId ? { categoryId: body.categoryId } : {}),
          ...(body.supplier ? { supplier: body.supplier } : {}),
          ...(body.storageConditions ? { storageConditions: body.storageConditions } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Activa o desactiva un insumo (INV-01): inactivo, no se puede consumir ni comprar. */
  app.post("/v1/inventory/products/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await deactivateProduct(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/products/:id/activate", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await activateProduct(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Disponibilidad de un producto por sucursal (CAT-02). */
  app.post("/v1/inventory/products/:id/branches", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { branchId?: string };
      if (!body?.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      await enableProductBranch(contexto(request), { productId: id, branchId: body.branchId });
      reply.code(201).send({ productId: id, branchId: body.branchId });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/products/:id/branches", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ branchIds: await listProductBranches(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/inventory/products/:id/branches/:branchId", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const { id, branchId } = request.params as { id: string; branchId: string };
      await disableProductBranch(contexto(request), { productId: id, branchId });
      reply.code(204).send();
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

  /** Ingreso de stock por lote, con vencimiento y aviso previo configurable (INV-05). */
  app.post("/v1/inventory/lots", async (request, reply) => {
    try {
      await requirePermission("inventory.movement.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        productId?: string;
        code?: string;
        quantity?: number;
        expiresAt?: string;
        noticeDays?: number;
        supplierId?: string;
        unitCost?: string;
        invoiceNumber?: string;
      };
      if (
        !body?.branchId ||
        !body?.productId ||
        !body?.code ||
        body.quantity === undefined ||
        !body.expiresAt
      ) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del lote");
      }
      reply.code(201).send(
        await receiveLot(contexto(request), {
          branchId: body.branchId,
          productId: body.productId,
          code: body.code,
          quantity: body.quantity,
          expiresAt: body.expiresAt,
          ...(body.noticeDays !== undefined ? { noticeDays: body.noticeDays } : {}),
          ...(body.supplierId ? { supplierId: body.supplierId } : {}),
          ...(body.unitCost !== undefined
            ? { unitCostMinor: parse(body.unitCost, monedaDelTenant(request.headers)).amount }
            : {}),
          ...(body.invoiceNumber ? { invoiceNumber: body.invoiceNumber } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/products/:id/lots", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const query = request.query as { branchId?: string };
      reply.send({ lots: await listLots(contexto(request), id, query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Maestra de proveedores (INV-07/HU-132). */
  app.post("/v1/inventory/suppliers", async (request, reply) => {
    try {
      await requirePermission("inventory.supplier.write")(request as AuthedRequest, reply);
      const body = request.body as {
        name?: string;
        address?: string;
        phone?: string;
        email?: string;
        contact?: string;
        condition?: string;
      };
      if (!body?.name) throw new DomainError("VALIDATION_FAILED", "name es obligatorio");
      reply.code(201).send(
        await createSupplier(contexto(request), {
          name: body.name,
          ...(body.address ? { address: body.address } : {}),
          ...(body.phone ? { phone: body.phone } : {}),
          ...(body.email ? { email: body.email } : {}),
          ...(body.contact ? { contact: body.contact } : {}),
          ...(body.condition ? { condition: body.condition } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/inventory/suppliers", async (request, reply) => {
    try {
      reply.send({ suppliers: await listSuppliers(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Valorizado de stock por lote (INV-08/HU-132): cada lote a su propio costo, sin promediar. */
  app.get("/v1/inventory/stock/branch/:branchId/valuation", async (request, reply) => {
    try {
      const { branchId } = request.params as { branchId: string };
      reply.send(await stockValuation(contexto(request), branchId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Consumo manual de un lote. `allowExpired` exige además el permiso sensible dedicado: la
   * decisión de autorizar un lote vencido se resuelve en la ruta, igual que el resto de las
   * excepciones de permiso del proyecto (ver `plans.consumption.override`, HU-098).
   */
  app.post("/v1/inventory/lots/:id/consume", async (request, reply) => {
    try {
      await requirePermission("inventory.movement.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        quantity?: number;
        reason?: string;
        allowExpired?: boolean;
        expiredReason?: string;
      };
      if (body?.quantity === undefined) {
        throw new DomainError("VALIDATION_FAILED", "quantity es obligatoria");
      }
      if (body.allowExpired) {
        await requirePermission("inventory.lot.consume.override")(request as AuthedRequest, reply);
      }
      reply.send(
        await consumeLot(contexto(request), {
          lotId: id,
          quantity: body.quantity,
          ...(body.reason ? { reason: body.reason } : {}),
          ...(body.allowExpired !== undefined ? { allowExpired: body.allowExpired } : {}),
          ...(body.expiredReason ? { expiredReason: body.expiredReason } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  type ProductPriceUpdateBody = {
    categoryId?: string;
    adjustment?: { kind?: string; amount?: string; value?: number };
    rounding?: string;
  };

  function ajusteDesdeBody(
    body: ProductPriceUpdateBody,
    moneda: CurrencyCode,
  ): { adjustment: AdjustmentInput; rounding: RoundingMode; categoryId?: string } {
    if (body.adjustment?.kind !== "fixed" && body.adjustment?.kind !== "percent") {
      throw new DomainError("VALIDATION_FAILED", "el tipo de ajuste debe ser fixed o percent");
    }
    const adjustment: AdjustmentInput =
      body.adjustment.kind === "fixed"
        ? { kind: "fixed", amountMinor: parse(body.adjustment.amount ?? "0", moneda).amount }
        : { kind: "percent", value: body.adjustment.value ?? 0 };
    return {
      adjustment,
      rounding: (body.rounding ?? "none") as RoundingMode,
      ...(body.categoryId ? { categoryId: body.categoryId } : {}),
    };
  }

  /** Vista previa de la actualización masiva de precios de productos (CAT-06): no escribe nada. */
  app.post("/v1/inventory/price-updates/preview", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const moneda = monedaDelTenant(request.headers);
      const { adjustment, rounding, categoryId } = ajusteDesdeBody(
        request.body as ProductPriceUpdateBody,
        moneda,
      );
      reply.send(
        await previewProductPriceUpdate(
          contexto(request),
          { ...(categoryId ? { categoryId } : {}) },
          adjustment,
          rounding,
          moneda,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/inventory/price-updates/apply", async (request, reply) => {
    try {
      await requirePermission("inventory.product.write")(request as AuthedRequest, reply);
      const moneda = monedaDelTenant(request.headers);
      const { adjustment, rounding, categoryId } = ajusteDesdeBody(
        request.body as ProductPriceUpdateBody,
        moneda,
      );
      reply.send(
        await applyProductPriceUpdate(
          contexto(request),
          { ...(categoryId ? { categoryId } : {}) },
          adjustment,
          rounding,
          moneda,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });
}
