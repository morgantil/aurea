/**
 * Rutas de ventas.
 */

import {
  DomainError,
  monedaDelTenant,
  parse,
  type TenantId,
  toProblem,
  type UserId,
} from "@aurea/kernel";
import { type AuthedRequest, authorizeForUser, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  addQuoteLine,
  authorizeQuote,
  cancelSale,
  convertQuote,
  createQuote,
  duplicateQuote,
  getDiscountCap,
  getDiscountCapForRole,
  getQuote,
  listQuotes,
  listSaleReturns,
  listSales,
  returnSale,
  type SalesContext,
  salesForPatient,
  sendQuoteByEmail,
  setDiscountCap,
  setDiscountCapForRole,
} from "../application/quote.ts";
import type { QuoteLine } from "../domain/quote.ts";

function contexto(request: FastifyRequest): SalesContext {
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

export async function salesRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/sales/quotes", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const body = request.body as {
        branchId?: string;
        patientId?: string;
        validUntil?: string;
        advisorId?: string;
        origin?: string;
      };
      if (!body?.branchId || !body?.patientId) {
        throw new DomainError("VALIDATION_FAILED", "branchId y patientId son obligatorios");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await createQuote(
          contexto(request),
          {
            branchId: body.branchId,
            patientId: body.patientId,
            ...(body.validUntil ? { validUntil: body.validUntil } : {}),
            ...(body.advisorId ? { advisorId: body.advisorId } : {}),
            ...(body.origin ? { origin: body.origin } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/sales/quotes/:id/lines", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const body = request.body as {
        kind?: QuoteLine["kind"];
        description?: string;
        quantity?: number;
        unitPrice?: string;
        serviceId?: string;
        reason?: string;
      };
      if (!body?.description || !body?.unitPrice) {
        throw new DomainError("VALIDATION_FAILED", "description y unitPrice son obligatorios");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const iamUserId = authed.iamUserId;
      // CA-03: la excepción al tope se verifica como un hecho, no como un gate de toda la ruta —
      // solo importa si la línea es un descuento que de verdad lo supera.
      const hasOverride = iamUserId
        ? (
            await authorizeForUser(
              { tenantId: contexto(request).tenantId },
              iamUserId,
              "sales.discount.override",
            )
          ).allowed
        : false;
      reply.code(201).send(
        await addQuoteLine(
          contexto(request),
          id,
          {
            kind: body.kind ?? "service",
            description: body.description,
            quantity: Number(body.quantity ?? 1),
            unitMinor: parse(body.unitPrice, monedaDelTenant(request.headers)).amount,
            ...(body.serviceId ? { serviceId: body.serviceId } : {}),
            ...(body.reason ? { reason: body.reason } : {}),
          },
          { hasOverride },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** CA-03: desatasca un presupuesto que quedó pendiente por un descuento sobre el tope. */
  app.post("/v1/sales/quotes/:id/authorize", async (request, reply) => {
    try {
      await requirePermission("sales.discount.override")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await authorizeQuote(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/sales/discount-policy", async (request, reply) => {
    try {
      await requirePermission("sales.discount.policy.write")(request as AuthedRequest, reply);
      reply.send(await getDiscountCap(contexto(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/sales/discount-policy", async (request, reply) => {
    try {
      await requirePermission("sales.discount.policy.write")(request as AuthedRequest, reply);
      const body = request.body as { capPercent?: number };
      if (body?.capPercent === undefined) {
        throw new DomainError("VALIDATION_FAILED", "capPercent es obligatorio");
      }
      reply.send(await setDiscountCap(contexto(request), Number(body.capPercent)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Tope de descuento por rol (VTA-04): gana sobre el del negocio si es más alto. */
  app.get("/v1/sales/discount-policy/roles/:roleId", async (request, reply) => {
    try {
      await requirePermission("sales.discount.policy.write")(request as AuthedRequest, reply);
      const { roleId } = request.params as { roleId: string };
      reply.send(await getDiscountCapForRole(contexto(request), roleId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.put("/v1/sales/discount-policy/roles/:roleId", async (request, reply) => {
    try {
      await requirePermission("sales.discount.policy.write")(request as AuthedRequest, reply);
      const { roleId } = request.params as { roleId: string };
      const body = request.body as { capPercent?: number };
      if (body?.capPercent === undefined) {
        throw new DomainError("VALIDATION_FAILED", "capPercent es obligatorio");
      }
      reply.send(
        await setDiscountCapForRole(contexto(request), {
          roleId,
          capPercent: Number(body.capPercent),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/sales/quotes/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await getQuote(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** VTA-12, relevado en vivo contra SIAP: "Duplicar" crea un borrador nuevo, mismas líneas. */
  app.post("/v1/sales/quotes/:id/duplicate", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(await duplicateQuote(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** VTA-13, relevado en vivo contra SIAP: "E-Mail" envía el presupuesto al cliente. */
  app.post("/v1/sales/quotes/:id/send-email", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await sendQuoteByEmail(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/sales/quotes/:id/convert", async (request, reply) => {
    try {
      await requirePermission("sales.quote.convert")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(await convertQuote(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/sales/sales/:id/cancel", async (request, reply) => {
    try {
      await requirePermission("sales.sale.cancel")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await cancelSale(contexto(request), id, body?.reason ?? "", restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** VTA-11: devolución total o parcial, sin tocar la venta original. */
  app.post("/v1/sales/sales/:id/returns", async (request, reply) => {
    try {
      await requirePermission("sales.sale.return")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const { id } = request.params as { id: string };
      const body = request.body as { amountMinor?: string; reason?: string };
      if (!body?.amountMinor || !body?.reason) {
        throw new DomainError("VALIDATION_FAILED", "amountMinor y reason son obligatorios");
      }
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply
        .code(201)
        .send(
          await returnSale(
            contexto(request),
            id,
            { amountMinor: BigInt(body.amountMinor), reason: body.reason },
            restrictToOwner,
          ),
        );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/sales/sales/:id/returns", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ returns: await listSaleReturns(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** VTA-14: listado general de presupuestos, con filtros y el total de lo filtrado. */
  app.get("/v1/sales/quotes", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const query = request.query as {
        status?: string;
        from?: string;
        to?: string;
        branchId?: string;
        advisorId?: string;
        patientId?: string;
        limit?: string;
      };
      reply.send(
        await listQuotes(
          contexto(request),
          {
            ...(query.status ? { status: query.status } : {}),
            ...(query.from ? { from: query.from } : {}),
            ...(query.to ? { to: query.to } : {}),
            ...(query.branchId ? { branchId: query.branchId } : {}),
            ...(query.advisorId ? { advisorId: query.advisorId } : {}),
            ...(query.patientId ? { patientId: query.patientId } : {}),
            ...(query.limit ? { limit: Number(query.limit) } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** VTA-14: listado general de ventas, con filtros y el total de lo filtrado. */
  app.get("/v1/sales/sales", async (request, reply) => {
    try {
      await requirePermission("sales.quote.create")(request as AuthedRequest, reply);
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const query = request.query as {
        status?: string;
        from?: string;
        to?: string;
        branchId?: string;
        advisorId?: string;
        patientId?: string;
        limit?: string;
      };
      reply.send(
        await listSales(
          contexto(request),
          {
            ...(query.status ? { status: query.status } : {}),
            ...(query.from ? { from: query.from } : {}),
            ...(query.to ? { to: query.to } : {}),
            ...(query.branchId ? { branchId: query.branchId } : {}),
            ...(query.advisorId ? { advisorId: query.advisorId } : {}),
            ...(query.patientId ? { patientId: query.patientId } : {}),
            ...(query.limit ? { limit: Number(query.limit) } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/sales/patients/:id/sales", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ sales: await salesForPatient(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
