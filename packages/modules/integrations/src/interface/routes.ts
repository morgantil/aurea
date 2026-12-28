/**
 * Rutas de integraciones.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { applyPatientImport, previewPatientImport } from "../application/import.ts";
import {
  chargeSale,
  connect,
  disconnect,
  handleWebhook,
  type IntegrationContext,
  issueFiscal,
  listConnections,
  sendWhatsApp,
  syncAppointment,
  syncHistory,
} from "../application/integration.ts";
import {
  createWebhookSubscription,
  deactivateWebhookSubscription,
  listWebhookDeliveries,
  listWebhookSubscriptions,
} from "../application/webhook.ts";

function contexto(request: FastifyRequest): IntegrationContext {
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

export async function integrationsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/integrations", async (request, reply) => {
    try {
      await requirePermission("integrations.connection.read")(request as AuthedRequest, reply);
      reply.send({ connections: await listConnections(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations", async (request, reply) => {
    try {
      await requirePermission("integrations.connection.write")(request as AuthedRequest, reply);
      const body = request.body as {
        provider?: string;
        config?: Record<string, string>;
        credentialsRef?: string;
      };
      if (!body?.provider || !body?.config || !body?.credentialsRef) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "provider, config y credentialsRef son obligatorios",
        );
      }
      reply.code(201).send(
        await connect(contexto(request), {
          provider: body.provider,
          config: body.config,
          credentialsRef: body.credentialsRef,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/integrations/:provider", async (request, reply) => {
    try {
      await requirePermission("integrations.connection.write")(request as AuthedRequest, reply);
      const { provider } = request.params as { provider: string };
      reply.send(await disconnect(contexto(request), provider));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/calendar/appointments/:id", async (request, reply) => {
    try {
      await requirePermission("integrations.operate")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await syncAppointment(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/payments/sales/:id/charge", async (request, reply) => {
    try {
      await requirePermission("integrations.operate")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.code(201).send(await chargeSale(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/whatsapp/send", async (request, reply) => {
    try {
      await requirePermission("integrations.operate")(request as AuthedRequest, reply);
      const body = request.body as {
        to?: string;
        template?: string;
        variables?: Record<string, string>;
      };
      if (!body?.to || !body?.template) {
        throw new DomainError("VALIDATION_FAILED", "to y template son obligatorios");
      }
      reply.code(201).send(
        await sendWhatsApp(contexto(request), {
          to: body.to,
          template: body.template,
          variables: body.variables ?? {},
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/fiscal/sales/:id/invoice", async (request, reply) => {
    try {
      await requirePermission("integrations.operate")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.code(201).send(await issueFiscal(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/webhooks/:provider", async (request, reply) => {
    try {
      const { provider } = request.params as { provider: string };
      const body = request.body as { eventId?: string; payload?: Record<string, unknown> };
      const firma = request.headers["x-signature"];
      if (!body?.eventId || !body?.payload || typeof firma !== "string") {
        throw new DomainError("VALIDATION_FAILED", "eventId, payload y firma son obligatorios");
      }
      reply.send(
        await handleWebhook(contexto(request), {
          provider,
          eventId: body.eventId,
          payload: body.payload,
          signature: firma,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/integrations/history", async (request, reply) => {
    try {
      await requirePermission("integrations.connection.read")(request as AuthedRequest, reply);
      const query = request.query as { limit?: string };
      reply.send({
        entries: await syncHistory(contexto(request), query.limit ? Number(query.limit) : 50),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/integrations/webhooks/subscriptions", async (request, reply) => {
    try {
      await requirePermission("integrations.webhook.read")(request as AuthedRequest, reply);
      reply.send({ subscriptions: await listWebhookSubscriptions(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/webhooks/subscriptions", async (request, reply) => {
    try {
      await requirePermission("integrations.webhook.write")(request as AuthedRequest, reply);
      const body = request.body as { url?: string; eventTypes?: string[] };
      if (!body?.url || !body?.eventTypes) {
        throw new DomainError("VALIDATION_FAILED", "url y eventTypes son obligatorios");
      }
      reply.code(201).send(
        await createWebhookSubscription(contexto(request), {
          url: body.url,
          eventTypes: body.eventTypes,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/webhooks/subscriptions/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("integrations.webhook.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      await deactivateWebhookSubscription(contexto(request), id);
      reply.send({ subscriptionId: id, active: false });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/integrations/webhooks/subscriptions/:id/deliveries", async (request, reply) => {
    try {
      await requirePermission("integrations.webhook.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const query = request.query as { limit?: string; cursor?: string };
      reply.send(
        await listWebhookDeliveries(contexto(request), id, {
          ...(query.limit ? { limit: Number(query.limit) } : {}),
          ...(query.cursor ? { cursor: query.cursor } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/imports/patients/preview", async (request, reply) => {
    try {
      await requirePermission("integrations.import.write")(request as AuthedRequest, reply);
      const body = request.body as { csv?: string };
      if (!body?.csv) {
        throw new DomainError("VALIDATION_FAILED", "csv es obligatorio");
      }
      reply.send(previewPatientImport(body.csv));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/integrations/imports/patients/apply", async (request, reply) => {
    try {
      await requirePermission("integrations.import.write")(request as AuthedRequest, reply);
      const body = request.body as { csv?: string };
      if (!body?.csv) {
        throw new DomainError("VALIDATION_FAILED", "csv es obligatorio");
      }
      reply.send(await applyPatientImport(contexto(request), body.csv));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
