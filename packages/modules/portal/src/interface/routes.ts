/**
 * Rutas del portal del paciente.
 *
 * Autenticación propia: `Authorization: Bearer <token del portal>`. No usa cabecera de negocio —
 * el token resuelve negocio y paciente.
 */

import { DomainError, toProblem } from "@aurea/kernel";
import type { ConsentKind } from "@aurea/module-crm";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import { createBalancePayment } from "@aurea/module-payments";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  appointments,
  authenticate,
  book,
  bookableServices,
  cancel,
  consentDocument,
  consentDocuments,
  issueToken,
  myConsents,
  myDocumentLink,
  myDocuments,
  myPhotos,
  type PortalSession,
  profile,
  reschedule,
  revokeToken,
  signConsent,
  updateMyConsent,
} from "../application/portal.ts";
import { setup } from "../application/setup.ts";

function fallo(reply: FastifyReply, error: unknown): void {
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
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
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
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
          restrictToOwner,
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
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await revokeToken({ tenantId: tenantId as never }, id, restrictToOwner));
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

  // ---------------------------------------------------------------- POR-05: consentimientos

  app.get("/v1/portal/consent-documents", async (request, reply) => {
    try {
      reply.send({ consentDocuments: await consentDocuments(await sesion(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/portal/consent-documents/:kind", async (request, reply) => {
    try {
      const { kind } = request.params as { kind: string };
      reply.send(await consentDocument(await sesion(request), kind));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/consent-documents/:kind/sign", async (request, reply) => {
    try {
      const { kind } = request.params as { kind: string };
      reply.code(201).send(await signConsent(await sesion(request), kind, request.ip));
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- POR-06: documentos y recetas

  app.get("/v1/portal/documents", async (request, reply) => {
    try {
      reply.send({ documents: await myDocuments(await sesion(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/portal/documents/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send(await myDocumentLink(await sesion(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- POR-07: fotos compartidas

  app.get("/v1/portal/photos", async (request, reply) => {
    try {
      reply.send({ photos: await myPhotos(await sesion(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- POR-08: preferencias de contacto

  app.get("/v1/portal/consents", async (request, reply) => {
    try {
      reply.send({ consents: await myConsents(await sesion(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/portal/consents", async (request, reply) => {
    try {
      const body = request.body as { kind?: ConsentKind; granted?: boolean };
      if (!body?.kind || body.granted === undefined) {
        throw new DomainError("VALIDATION_FAILED", "kind y granted son obligatorios");
      }
      reply.send(await updateMyConsent(await sesion(request), body.kind, body.granted));
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- POR-04: pago del saldo

  app.post("/v1/portal/payments", async (request, reply) => {
    try {
      const sesionActual = await sesion(request);
      reply
        .code(201)
        .send(
          await createBalancePayment(
            { tenantId: sesionActual.tenantId },
            { patientId: sesionActual.patientId },
          ),
        );
    } catch (error) {
      fallo(reply, error);
    }
  });
}
