/**
 * Rutas de campañas (RET-05).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  campaignMetrics,
  createCampaign,
  listCampaigns,
  sendCampaign,
} from "../application/campaign.ts";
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

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function campaignRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/engagement/campaigns", async (request, reply) => {
    try {
      await requirePermission("engagement.campaign.read")(request as AuthedRequest, reply);
      reply.send({ campaigns: await listCampaigns(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/campaigns", async (request, reply) => {
    try {
      await requirePermission("engagement.campaign.write")(request as AuthedRequest, reply);
      const body = request.body as {
        name?: string;
        segmentId?: string;
        channel?: string;
        templateCode?: string;
        scheduledAt?: string;
      };
      if (!body?.name || !body?.segmentId || !body?.channel || !body?.templateCode) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "name, segmentId, channel y templateCode son obligatorios",
        );
      }
      reply.code(201).send(
        await createCampaign(contexto(request), {
          name: body.name,
          segmentId: body.segmentId,
          channel: body.channel,
          templateCode: body.templateCode,
          ...(body.scheduledAt ? { scheduledAt: body.scheduledAt } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/engagement/campaigns/:id/send", async (request, reply) => {
    try {
      await requirePermission("engagement.campaign.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await sendCampaign(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/engagement/campaigns/:id/metrics", async (request, reply) => {
    try {
      await requirePermission("engagement.campaign.read")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await campaignMetrics(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
