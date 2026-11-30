/**
 * Rutas del portal del paciente.
 *
 * Autenticación propia: `Authorization: Bearer <token del portal>`. No usa cabecera de negocio —
 * el token resuelve negocio y paciente.
 */

import { DomainError, toProblem } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  appointments,
  authenticate,
  book,
  bookableServices,
  cancel,
  issueToken,
  type PortalSession,
  profile,
  reschedule,
  revokeToken,
} from "../application/portal.ts";
import { setup } from "../application/setup.ts";

function fallo(reply: FastifyReply, error: unknown): void {
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

async function sesion(request: FastifyRequest): Promise<PortalSession> {
  const cabecera = request.headers.authorization;
  if (typeof cabecera !== "string" || !cabecera.startsWith("Bearer ")) {
    throw new DomainError("UNAUTHENTICATED", "falta el enlace de acceso");
  }
  return authenticate(cabecera.slice(7).trim());
}

export async function portalRoutes(app: FastifyInstance): Promise<void> {
  /** Emisión del enlace. Es una ruta administrativa: la llama el consultorio, no el paciente. */
  app.post("/v1/portal/tokens", async (request, reply) => {
    try {
      await requirePermission("portal.token.write")(request as AuthedRequest, reply);
      const tenantId = request.headers["x-tenant-id"];
      if (typeof tenantId !== "string" || !tenantId) {
        throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
      }
      const body = request.body as {
        patientId?: string;
        purpose?: "session" | "booking" | "payment";
      };
      if (!body?.patientId) throw new DomainError("VALIDATION_FAILED", "patientId es obligatorio");
      const userId = request.headers["x-user-id"];
      reply.code(201).send(
        await issueToken(
          {
            tenantId: tenantId as never,
            ...(typeof userId === "string" && userId ? { userId: userId as never } : {}),
          },
          {
            patientId: body.patientId,
            ...(body.purpose ? { purpose: body.purpose } : {}),
          },
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/tokens/:id/revoke", async (request, reply) => {
    try {
      await requirePermission("portal.token.write")(request as AuthedRequest, reply);
      const tenantId = request.headers["x-tenant-id"];
      if (typeof tenantId !== "string" || !tenantId) {
        throw new DomainError("UNAUTHENTICATED", "falta x-tenant-id");
      }
      const { id } = request.params as { id: string };
      reply.send(await revokeToken({ tenantId: tenantId as never }, id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Todo lo necesario para reservar, en una sola llamada. */
  app.get("/v1/portal/setup", async (request, reply) => {
    try {
      reply.send(await setup(await sesion(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/portal/me", async (request, reply) => {
    try {
      reply.send(await profile(await sesion(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/portal/appointments", async (request, reply) => {
    try {
      reply.send(await appointments(await sesion(request)));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/portal/services", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      reply.send({ services: await bookableServices(await sesion(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/appointments", async (request, reply) => {
    try {
      const body = request.body as {
        branchId?: string;
        serviceId?: string;
        professionalId?: string;
        startsAt?: string;
      };
      if (!body?.branchId || !body?.serviceId || !body?.professionalId || !body?.startsAt) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del turno");
      }
      reply.code(201).send(
        await book(await sesion(request), {
          branchId: body.branchId,
          serviceId: body.serviceId,
          professionalId: body.professionalId,
          startsAt: body.startsAt,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/appointments/:id/cancel", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      reply.send(await cancel(await sesion(request), id, body?.reason ?? ""));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/appointments/:id/reschedule", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const body = request.body as { startsAt?: string };
      if (!body?.startsAt) {
        throw new DomainError("VALIDATION_FAILED", "startsAt es obligatorio");
      }
      reply.send(await reschedule(await sesion(request), id, body.startsAt));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
