import { changeProfessionalStatus, createProfessional } from "../application/professionals.ts";
/**
 * Rutas de agenda.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  agendaForDay,
  availability,
  changeAppointmentStatus,
  createAppointment,
  rescheduleAppointment,
  type SchedulingContext,
} from "../application/appointment.ts";
import type { AppointmentStatus } from "../domain/appointment.ts";

function contexto(request: FastifyRequest): SchedulingContext {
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

export async function schedulingRoutes(app: FastifyInstance): Promise<void> {
  /** Alta de profesional: sin esto un centro nuevo no puede dar turnos. */
  app.post("/v1/scheduling/professionals", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const body = request.body as { fullName?: string; branchId?: string; specialty?: string };
      if (!body?.fullName || !body?.branchId) {
        throw new DomainError("VALIDATION_FAILED", "nombre y sucursal son obligatorios");
      }
      reply.code(201).send(
        await createProfessional(contexto(request), {
          fullName: body.fullName,
          branchId: body.branchId,
          ...(body.specialty ? { specialty: body.specialty } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Alta o baja: la baja no borra, solo deja de ofrecerlo. */
  app.patch("/v1/scheduling/professionals/:id", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { active?: boolean };
      if (typeof body?.active !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "active es obligatorio");
      }
      reply.send(await changeProfessionalStatus(contexto(request), id, body.active));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/appointments", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        patientId?: string;
        serviceId?: string;
        professionalId?: string;
        resourceId?: string;
        startsAt?: string;
        durationMinutes?: number;
      };
      if (
        !body?.branchId ||
        !body?.patientId ||
        !body?.serviceId ||
        !body?.professionalId ||
        !body?.startsAt
      ) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos del turno");
      }
      reply.code(201).send(
        await createAppointment(contexto(request), {
          branchId: body.branchId,
          patientId: body.patientId,
          serviceId: body.serviceId,
          professionalId: body.professionalId,
          ...(body.resourceId ? { resourceId: body.resourceId } : {}),
          startsAt: body.startsAt,
          durationMinutes: Number(body.durationMinutes ?? 60),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/agenda", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string; day?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "branchId es obligatorio");
      const day = query.day ?? new Date().toISOString().slice(0, 10);
      reply.send({
        appointments: await agendaForDay(contexto(request), { branchId: query.branchId, day }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/appointments/:id/status", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { status?: AppointmentStatus; reason?: string };
      if (!body?.status) throw new DomainError("VALIDATION_FAILED", "status es obligatorio");
      reply.send(await changeAppointmentStatus(contexto(request), id, body.status, body.reason));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/appointments/:id/reschedule", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { startsAt?: string; durationMinutes?: number; reason?: string };
      if (!body?.startsAt) throw new DomainError("VALIDATION_FAILED", "startsAt es obligatorio");
      reply.send(
        await rescheduleAppointment(contexto(request), id, {
          startsAt: body.startsAt,
          durationMinutes: Number(body.durationMinutes ?? 60),
          ...(body.reason ? { reason: body.reason } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/availability", async (request, reply) => {
    try {
      const query = request.query as {
        professionalId?: string;
        dayStart?: string;
        dayEnd?: string;
        durationMinutes?: string;
      };
      if (!query.professionalId || !query.dayStart || !query.dayEnd) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "professionalId, dayStart y dayEnd son obligatorios",
        );
      }
      reply.send({
        slots: await availability(contexto(request), {
          professionalId: query.professionalId,
          dayStart: query.dayStart,
          dayEnd: query.dayEnd,
          durationMinutes: Number(query.durationMinutes ?? 60),
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });
}
