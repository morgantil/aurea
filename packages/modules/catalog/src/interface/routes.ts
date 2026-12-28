/**
 * Rutas de catálogo.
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
import {
  applyPriceUpdate,
  type CatalogContext,
  changeServiceStatus,
  createCategory,
  createPackage,
  createService,
  disableServiceBranch,
  enableServiceBranch,
  getPackage,
  listCategories,
  listPackages,
  listServiceBranches,
  listServices,
  previewPriceUpdate,
  setPrice,
  updatePackage,
  updateService,
  updateServiceCosts,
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

type CostsBody = {
  costProfessionalFixed?: string;
  costProfessionalPercent?: number;
  commissionFixed?: string;
  commissionPercent?: number;
};

/** Costos y comisiones de procedimiento (HU-130, CAT-07): los campos `$` son monto, no texto. */
function costosDesdeBody(body: CostsBody, moneda: CurrencyCode) {
  return {
    ...(body.costProfessionalFixed !== undefined
      ? { costProfessionalFixedMinor: parse(body.costProfessionalFixed, moneda).amount }
      : {}),
    ...(body.costProfessionalPercent !== undefined
      ? { costProfessionalPercent: body.costProfessionalPercent }
      : {}),
    ...(body.commissionFixed !== undefined
      ? { commissionFixedMinor: parse(body.commissionFixed, moneda).amount }
      : {}),
    ...(body.commissionPercent !== undefined ? { commissionPercent: body.commissionPercent } : {}),
  };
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
      } & CostsBody;
      const moneda = monedaDelTenant(request.headers);
      const precio = body?.price ? parse(body.price, moneda).amount : undefined;
      const resultado = await createService(contexto(request), {
        code: body?.code ?? "",
        name: body?.name ?? "",
        durationMinutes: Number(body?.durationMinutes ?? 0),
        ...(body?.categoryId ? { categoryId: body.categoryId } : {}),
        ...(precio !== undefined ? { priceMinor: precio } : {}),
        ...(body?.branchId ? { branchId: body.branchId } : {}),
        ...costosDesdeBody(body ?? {}, moneda),
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Costos y comisiones de procedimiento (HU-130, CAT-07): sin versión, se pisan. */
  app.patch("/v1/catalog/services/:id/costs", async (request, reply) => {
    try {
      await requirePermission("catalog.service.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as CostsBody;
      await updateServiceCosts(contexto(request), {
        serviceId: id,
        ...costosDesdeBody(body ?? {}, monedaDelTenant(request.headers)),
      });
      reply.code(204).send();
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Edición general del procedimiento (HU-150) o alta/baja si se manda `active` — mismo patrón
   * que `scheduling.professionals/:id`: un solo endpoint, el body decide qué caso es.
   */
  app.patch("/v1/catalog/services/:id", async (request, reply) => {
    try {
      await requirePermission("catalog.service.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        active?: boolean;
        name?: string;
        durationMinutes?: number;
        categoryId?: string | null;
      };
      if (typeof body?.active === "boolean") {
        reply.send(await changeServiceStatus(contexto(request), id, body.active));
        return;
      }
      const { active: _active, ...edicion } = body ?? {};
      if (Object.keys(edicion).length === 0) {
        throw new DomainError("VALIDATION_FAILED", "nada para cambiar");
      }
      reply.send(
        await updateService(contexto(request), {
          serviceId: id,
          ...(edicion.name !== undefined ? { name: edicion.name } : {}),
          ...(edicion.durationMinutes !== undefined
            ? { durationMinutes: Number(edicion.durationMinutes) }
            : {}),
          ...(edicion.categoryId !== undefined ? { categoryId: edicion.categoryId } : {}),
        }),
      );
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

  type PackageItemBody = {
    serviceId?: string;
    productId?: string;
    quantity: number;
    unitPrice?: string;
  };

  function itemsDesdeBody(items: PackageItemBody[] | undefined, moneda: CurrencyCode) {
    return (items ?? []).map((item) => ({
      ...(item.serviceId ? { serviceId: item.serviceId } : {}),
      ...(item.productId ? { productId: item.productId } : {}),
      quantity: item.quantity,
      ...(item.unitPrice !== undefined
        ? { unitPriceMinor: parse(item.unitPrice, moneda).amount }
        : {}),
    }));
  }

  app.post("/v1/catalog/packages", async (request, reply) => {
    try {
      await requirePermission("catalog.package.write")(request as AuthedRequest, reply);
      const body = request.body as {
        code?: string;
        name?: string;
        price?: string;
        validFrom?: string;
        validTo?: string | null;
        detail?: string | null;
        items?: PackageItemBody[];
      };
      if (!body?.price) throw new DomainError("VALIDATION_FAILED", "price es obligatorio");
      const moneda = monedaDelTenant(request.headers);
      const resultado = await createPackage(contexto(request), {
        code: body.code ?? "",
        name: body.name ?? "",
        priceMinor: parse(body.price, moneda).amount,
        items: itemsDesdeBody(body.items, moneda),
        ...(body.validFrom ? { validFrom: body.validFrom } : {}),
        ...(body.validTo !== undefined ? { validTo: body.validTo } : {}),
        ...(body.detail !== undefined ? { detail: body.detail } : {}),
      });
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Listado y detalle de protocolos/paquetes (CAT-03): sin permiso, mismo criterio que servicios. */
  app.get("/v1/catalog/packages", async (request, reply) => {
    try {
      reply.send({ packages: await listPackages(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/catalog/packages/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await getPackage(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/catalog/packages/:id", async (request, reply) => {
    try {
      await requirePermission("catalog.package.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        name?: string;
        price?: string;
        validFrom?: string;
        validTo?: string | null;
        detail?: string | null;
        items?: PackageItemBody[];
      };
      if (!body?.price) throw new DomainError("VALIDATION_FAILED", "price es obligatorio");
      const moneda = monedaDelTenant(request.headers);
      await updatePackage(contexto(request), id, {
        name: body.name ?? "",
        priceMinor: parse(body.price, moneda).amount,
        items: itemsDesdeBody(body.items, moneda),
        ...(body.validFrom ? { validFrom: body.validFrom } : {}),
        ...(body.validTo !== undefined ? { validTo: body.validTo } : {}),
        ...(body.detail !== undefined ? { detail: body.detail } : {}),
      });
      reply.code(200).send({ id });
    } catch (error) {
      fallo(reply, error);
    }
  });

  type PriceUpdateBody = {
    categoryId?: string;
    branchId?: string;
    adjustment?: { kind?: string; amount?: string; value?: number };
    rounding?: string;
  };

  function ajusteDesdeBody(
    body: PriceUpdateBody,
    moneda: CurrencyCode,
  ): {
    adjustment: AdjustmentInput;
    rounding: RoundingMode;
    filters: { categoryId?: string; branchId?: string };
  } {
    if (body.adjustment?.kind !== "fixed" && body.adjustment?.kind !== "percent") {
      throw new DomainError("VALIDATION_FAILED", "el tipo de ajuste debe ser fixed o percent");
    }
    const adjustment: AdjustmentInput =
      body.adjustment.kind === "fixed"
        ? { kind: "fixed", amountMinor: parse(body.adjustment.amount ?? "0", moneda).amount }
        : { kind: "percent", value: body.adjustment.value ?? 0 };
    const rounding = (body.rounding ?? "none") as RoundingMode;
    return {
      adjustment,
      rounding,
      filters: {
        ...(body.categoryId ? { categoryId: body.categoryId } : {}),
        ...(body.branchId ? { branchId: body.branchId } : {}),
      },
    };
  }

  /** Vista previa de la actualización masiva de precios de servicios (CAT-06): no escribe nada. */
  app.post("/v1/catalog/price-updates/preview", async (request, reply) => {
    try {
      await requirePermission("catalog.price.write")(request as AuthedRequest, reply);
      const moneda = monedaDelTenant(request.headers);
      const { adjustment, rounding, filters } = ajusteDesdeBody(
        request.body as PriceUpdateBody,
        moneda,
      );
      reply.send(await previewPriceUpdate(contexto(request), filters, adjustment, rounding));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/catalog/price-updates/apply", async (request, reply) => {
    try {
      await requirePermission("catalog.price.write")(request as AuthedRequest, reply);
      const moneda = monedaDelTenant(request.headers);
      const { adjustment, rounding, filters } = ajusteDesdeBody(
        request.body as PriceUpdateBody,
        moneda,
      );
      reply.send(await applyPriceUpdate(contexto(request), filters, adjustment, rounding));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
