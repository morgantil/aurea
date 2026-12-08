/**
 * Rutas del catálogo de planes (PLN-01).
 */
import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createPlanDefinition,
  listPlanDefinitions,
  type PlanDefinitionInput,
  updatePlanDefinition,
} from "../application/catalog.ts";
import type { PlansContext } from "../application/plan.ts";

function contexto(request: FastifyRequest): PlansContext {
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

type DefinitionBody = {
  name?: string;
  totalUnits?: number;
  validityDays?: number;
  branchIds?: string[];
  allowsTransfer?: boolean;
  unitValueMinor?: string;
};

function toInput(body: DefinitionBody): Partial<PlanDefinitionInput> {
  return {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.totalUnits !== undefined ? { totalUnits: body.totalUnits } : {}),
    ...(body.validityDays !== undefined ? { validityDays: body.validityDays } : {}),
    ...(body.branchIds !== undefined ? { branchIds: body.branchIds } : {}),
    ...(body.allowsTransfer !== undefined ? { allowsTransfer: body.allowsTransfer } : {}),
    ...(body.unitValueMinor !== undefined ? { unitValueMinor: BigInt(body.unitValueMinor) } : {}),
  };
}

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/plans/catalog", async (request, reply) => {
    try {
      await requirePermission("plans.catalog.read")(request as AuthedRequest, reply);
      reply.send({ definitions: await listPlanDefinitions(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/plans/catalog", async (request, reply) => {
    try {
      await requirePermission("plans.catalog.write")(request as AuthedRequest, reply);
      const body = request.body as DefinitionBody;
      const input = toInput(body);
      if (!input.name || input.totalUnits === undefined) {
        throw new DomainError("VALIDATION_FAILED", "name y totalUnits son obligatorios");
      }
      reply
        .code(201)
        .send(await createPlanDefinition(contexto(request), input as PlanDefinitionInput));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.patch("/v1/plans/catalog/:id", async (request, reply) => {
    try {
      await requirePermission("plans.catalog.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as DefinitionBody & { active?: boolean };
      const patch = toInput(body);
      reply.send(
        await updatePlanDefinition(contexto(request), id, {
          ...patch,
          ...(body.active !== undefined ? { active: body.active } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });
}
