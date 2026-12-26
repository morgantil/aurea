import {
  deactivateCancellationPolicy,
  listCancellationPolicies,
  setCancellationPolicy,
} from "../application/cancellation-policy.ts";
import {
  callNext,
  checkIn,
  completeCheckin,
  publicQueue,
  waitingRoom,
} from "../application/checkin.ts";
import {
  changeProfessionalStatus,
  createProfessional,
  updateProfessional,
} from "../application/professionals.ts";
import { createResource, listResources, type ResourceKind } from "../application/resources.ts";
/**
 * Rutas de agenda.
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
  agendaForDay,
  availability,
  cancelSeries,
  cancelWaitlistEntry,
  changeAppointmentStatus,
  createAppointment,
  createAppointmentSeries,
  createBlock,
  createHoliday,
  createScheduleException,
  disableService,
  enableService,
  joinWaitlist,
  listBlocks,
  listBusinessHours,
  listEnabledServices,
  listHolidays,
  listScheduleExceptions,
  listSeriesAppointments,
  listUnassignedAppointments,
  listWaitlist,
  rescheduleAppointment,
  type SchedulingContext,
  setBusinessHours,
  waitlistMatches,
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
  // PLT-09, ADR-020: el error original queda disponible para la observabilidad
  // (registrarObservabilidad), que decide si vale la pena registrarlo (status >= 500).
  (reply as { error?: unknown }).error = error;
  const problema = toProblem(error, { production: process.env.NODE_ENV === "production" });
  reply.code(problema.status).type("application/problem+json").send(problema);
}

export async function schedulingRoutes(app: FastifyInstance): Promise<void> {
  /** Alta de profesional: sin esto un centro nuevo no puede dar turnos. */
  app.post("/v1/scheduling/professionals", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const body = request.body as {
        fullName?: string;
        branchId?: string;
        specialty?: string;
        document?: string;
        licenseNumber?: string;
        hireDate?: string;
      };
      if (!body?.fullName || !body?.branchId) {
        throw new DomainError("VALIDATION_FAILED", "nombre y sucursal son obligatorios");
      }
      reply.code(201).send(
        await createProfessional(contexto(request), {
          fullName: body.fullName,
          branchId: body.branchId,
          ...(body.specialty ? { specialty: body.specialty } : {}),
          ...(body.document ? { document: body.document } : {}),
          ...(body.licenseNumber ? { licenseNumber: body.licenseNumber } : {}),
          ...(body.hireDate ? { hireDate: body.hireDate } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Alta o baja (la baja no borra, solo deja de ofrecerlo y desvincula sus turnos, RRH-08), o
   * edición del legajo (RRH-01) si no se manda `active`.
   */
  app.patch("/v1/scheduling/professionals/:id", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        active?: boolean;
        fullName?: string;
        specialty?: string;
        document?: string;
        licenseNumber?: string;
        hireDate?: string;
      };
      if (typeof body?.active === "boolean") {
        reply.send(await changeProfessionalStatus(contexto(request), id, body.active));
        return;
      }
      const { active: _active, ...legajo } = body ?? {};
      if (Object.keys(legajo).length === 0) {
        throw new DomainError("VALIDATION_FAILED", "nada para cambiar");
      }
      reply.send(await updateProfessional(contexto(request), id, legajo));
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
        resourceIds?: string[];
        startsAt?: string;
        durationMinutes?: number;
        overbookReason?: string;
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
      const contexto_ = contexto(request);
      const iamUserId = (request as AuthedRequest).iamUserId;
      // el sobrecupo y la excepción de servicio se verifican como un hecho, no como un gate de
      // toda la ruta: solo importan si de verdad hay un conflicto, y eso lo decide `createAppointment`
      const [sobrecupo, excepcionServicio] = iamUserId
        ? await Promise.all([
            authorizeForUser({ tenantId: contexto_.tenantId }, iamUserId, "scheduling.overbook"),
            authorizeForUser(
              { tenantId: contexto_.tenantId },
              iamUserId,
              "scheduling.service_override",
            ),
          ])
        : [{ allowed: false }, { allowed: false }];
      const restrictToOwner =
        (request as AuthedRequest).iamEffectiveScope === "cartera" ? iamUserId : undefined;
      reply.code(201).send(
        await createAppointment(
          contexto_,
          {
            branchId: body.branchId,
            patientId: body.patientId,
            serviceId: body.serviceId,
            professionalId: body.professionalId,
            ...(body.resourceId ? { resourceId: body.resourceId } : {}),
            ...(body.resourceIds ? { resourceIds: body.resourceIds } : {}),
            startsAt: body.startsAt,
            durationMinutes: Number(body.durationMinutes ?? 60),
            ...(body.overbookReason ? { overbookReason: body.overbookReason } : {}),
          },
          { allowOverbook: sobrecupo.allowed, allowServiceOverride: excepcionServicio.allowed },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- series de turnos (AGE-12, HU-041)

  app.post("/v1/scheduling/appointments/series", async (request, reply) => {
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
        intervalWeeks?: number;
        occurrences?: number;
      };
      if (
        !body?.branchId ||
        !body?.patientId ||
        !body?.serviceId ||
        !body?.professionalId ||
        !body?.startsAt ||
        !body?.occurrences
      ) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos de la serie");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await createAppointmentSeries(
          contexto(request),
          {
            branchId: body.branchId,
            patientId: body.patientId,
            serviceId: body.serviceId,
            professionalId: body.professionalId,
            ...(body.resourceId ? { resourceId: body.resourceId } : {}),
            startsAt: body.startsAt,
            durationMinutes: Number(body.durationMinutes ?? 60),
            intervalWeeks: Number(body.intervalWeeks ?? 1),
            occurrences: Number(body.occurrences),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/appointments/series/:id", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ occurrences: await listSeriesAppointments(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/appointments/series/:id/cancel", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { reason?: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await cancelSeries(contexto(request), id, body?.reason, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- lista de espera (AGE-13, HU-042)

  app.post("/v1/scheduling/waitlist", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        patientId?: string;
        serviceId?: string;
        professionalId?: string;
        preferredWeekdays?: number[];
        preferredFrom?: string;
        preferredTo?: string;
      };
      if (
        !body?.branchId ||
        !body?.patientId ||
        !body?.serviceId ||
        !body?.preferredWeekdays ||
        !body?.preferredFrom ||
        !body?.preferredTo
      ) {
        throw new DomainError("VALIDATION_FAILED", "faltan datos de la anotación");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await joinWaitlist(
          contexto(request),
          {
            branchId: body.branchId,
            patientId: body.patientId,
            serviceId: body.serviceId,
            ...(body.professionalId ? { professionalId: body.professionalId } : {}),
            preferredWeekdays: body.preferredWeekdays,
            preferredFrom: body.preferredFrom,
            preferredTo: body.preferredTo,
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/waitlist", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({ entries: await listWaitlist(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/waitlist/matches", async (request, reply) => {
    try {
      const query = request.query as {
        branchId?: string;
        professionalId?: string;
        startsAt?: string;
        endsAt?: string;
      };
      if (!query.branchId || !query.startsAt || !query.endsAt) {
        throw new DomainError("VALIDATION_FAILED", "branchId, startsAt y endsAt son obligatorios");
      }
      reply.send({
        matches: await waitlistMatches(contexto(request), {
          branchId: query.branchId,
          ...(query.professionalId ? { professionalId: query.professionalId } : {}),
          startsAt: query.startsAt,
          endsAt: query.endsAt,
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/waitlist/:id/cancel", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(await cancelWaitlistEntry(contexto(request), id, restrictToOwner));
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- recursos (AGE-04, HU-049)

  /** Alta de un recurso (sala, camilla, equipo): sin esto no se puede agendar más de uno a la vez. */
  app.post("/v1/scheduling/resources", async (request, reply) => {
    try {
      await requirePermission("scheduling.resource.write")(request as AuthedRequest, reply);
      const body = request.body as { branchId?: string; name?: string; kind?: ResourceKind };
      if (!body?.branchId || !body?.name) {
        throw new DomainError("VALIDATION_FAILED", "branchId y name son obligatorios");
      }
      reply.code(201).send(
        await createResource(contexto(request), {
          branchId: body.branchId,
          name: body.name,
          ...(body.kind ? { kind: body.kind } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/resources", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({ resources: await listResources(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------------------------------- check-in y sala de espera (AGE-10/11, HU-051)

  app.post("/v1/scheduling/checkins", async (request, reply) => {
    try {
      await requirePermission("scheduling.checkin.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        patientId?: string;
        appointmentId?: string;
      };
      if (!body?.branchId || !body?.patientId) {
        throw new DomainError("VALIDATION_FAILED", "branchId y patientId son obligatorios");
      }
      reply.code(201).send(
        await checkIn(contexto(request), {
          branchId: body.branchId,
          patientId: body.patientId,
          ...(body.appointmentId ? { appointmentId: body.appointmentId } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Sala de espera de la sucursal, para el staff: con nombre del paciente. */
  app.get("/v1/scheduling/checkins", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({ entries: await waitingRoom(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/checkins/:id/call", async (request, reply) => {
    try {
      await requirePermission("scheduling.checkin.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await callNext(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/checkins/:id/complete", async (request, reply) => {
    try {
      await requirePermission("scheduling.checkin.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      reply.send(await completeCheckin(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Pantalla pública (AGE-11): sin sesión por diseño (ver `tieneAutenticacionPropia` en
   * `server.ts`). Solo números de turno, nunca el nombre del paciente.
   */
  app.get("/v1/scheduling/checkins/public", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send(await publicQueue(contexto(request), query.branchId));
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
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.send(
        await changeAppointmentStatus(
          contexto(request),
          id,
          body.status,
          body.reason,
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/appointments/:id/reschedule", async (request, reply) => {
    try {
      await requirePermission("scheduling.appointment.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        startsAt?: string;
        durationMinutes?: number;
        reason?: string;
        overbookReason?: string;
      };
      if (!body?.startsAt) throw new DomainError("VALIDATION_FAILED", "startsAt es obligatorio");
      const contexto_ = contexto(request);
      const iamUserId = (request as AuthedRequest).iamUserId;
      const sobrecupo = iamUserId
        ? await authorizeForUser({ tenantId: contexto_.tenantId }, iamUserId, "scheduling.overbook")
        : { allowed: false };
      const restrictToOwner =
        (request as AuthedRequest).iamEffectiveScope === "cartera" ? iamUserId : undefined;
      reply.send(
        await rescheduleAppointment(
          contexto_,
          id,
          {
            startsAt: body.startsAt,
            durationMinutes: Number(body.durationMinutes ?? 60),
            ...(body.reason ? { reason: body.reason } : {}),
            ...(body.overbookReason ? { overbookReason: body.overbookReason } : {}),
          },
          { allowOverbook: sobrecupo.allowed },
          restrictToOwner,
        ),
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

  app.post("/v1/scheduling/business-hours", async (request, reply) => {
    try {
      await requirePermission("scheduling.hours.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        weekday?: number;
        opensAt?: string;
        closesAt?: string;
        professionalId?: string;
      };
      if (!body?.branchId || body.weekday === undefined || !body?.opensAt || !body?.closesAt) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "branchId, weekday, opensAt y closesAt son obligatorios",
        );
      }
      reply.code(201).send(
        await setBusinessHours(contexto(request), {
          branchId: body.branchId,
          weekday: Number(body.weekday),
          opensAt: body.opensAt,
          closesAt: body.closesAt,
          ...(body.professionalId ? { professionalId: body.professionalId } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/business-hours", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string; professionalId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({
        businessHours: await listBusinessHours(
          contexto(request),
          query.branchId,
          query.professionalId,
        ),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/holidays", async (request, reply) => {
    try {
      await requirePermission("scheduling.block.write")(request as AuthedRequest, reply);
      const body = request.body as { branchId?: string; date?: string; name?: string };
      if (!body?.branchId || !body?.date || !body?.name) {
        throw new DomainError("VALIDATION_FAILED", "branchId, date y name son obligatorios");
      }
      reply.code(201).send(
        await createHoliday(contexto(request), {
          branchId: body.branchId,
          date: body.date,
          name: body.name,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/holidays", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({ holidays: await listHolidays(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/blocks", async (request, reply) => {
    try {
      await requirePermission("scheduling.block.write")(request as AuthedRequest, reply);
      const body = request.body as {
        branchId?: string;
        professionalId?: string;
        resourceId?: string;
        startsAt?: string;
        endsAt?: string;
        reason?: string;
      };
      if (!body?.branchId || !body?.startsAt || !body?.endsAt || !body?.reason) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "branchId, startsAt, endsAt y reason son obligatorios",
        );
      }
      reply.code(201).send(
        await createBlock(contexto(request), {
          branchId: body.branchId,
          ...(body.professionalId ? { professionalId: body.professionalId } : {}),
          ...(body.resourceId ? { resourceId: body.resourceId } : {}),
          startsAt: body.startsAt,
          endsAt: body.endsAt,
          reason: body.reason,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/blocks", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({ blocks: await listBlocks(contexto(request), query.branchId) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  // -------------------------------------------------------- servicios habilitados (HU-030)

  app.post("/v1/scheduling/professionals/:id/services", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { serviceId?: string };
      if (!body?.serviceId) throw new DomainError("VALIDATION_FAILED", "serviceId es obligatorio");
      reply.code(201).send(await enableService(contexto(request), id, body.serviceId));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.delete("/v1/scheduling/professionals/:id/services/:serviceId", async (request, reply) => {
    try {
      await requirePermission("scheduling.professional.write")(request as AuthedRequest, reply);
      const { id, serviceId } = request.params as { id: string; serviceId: string };
      await disableService(contexto(request), id, serviceId);
      reply.send({ professionalId: id, serviceId });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/professionals/:id/services", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ services: await listEnabledServices(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/appointments/unassigned", async (request, reply) => {
    try {
      const query = request.query as { branchId?: string };
      if (!query.branchId) throw new DomainError("VALIDATION_FAILED", "indicá ?branchId=");
      reply.send({
        appointments: await listUnassignedAppointments(contexto(request), query.branchId),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  // ---------------------------------------- horario propio y excepciones (HU-032), RRH-08

  app.post("/v1/scheduling/schedule-exceptions", async (request, reply) => {
    try {
      await requirePermission("scheduling.hours.write")(request as AuthedRequest, reply);
      const body = request.body as {
        professionalId?: string;
        date?: string;
        opensAt?: string;
        closesAt?: string;
        closed?: boolean;
      };
      if (!body?.professionalId || !body?.date) {
        throw new DomainError("VALIDATION_FAILED", "professionalId y date son obligatorios");
      }
      reply.code(201).send(
        await createScheduleException(contexto(request), {
          professionalId: body.professionalId,
          date: body.date,
          ...(body.opensAt ? { opensAt: body.opensAt } : {}),
          ...(body.closesAt ? { closesAt: body.closesAt } : {}),
          ...(body.closed !== undefined ? { closed: body.closed } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/schedule-exceptions", async (request, reply) => {
    try {
      const query = request.query as { professionalId?: string };
      if (!query.professionalId)
        throw new DomainError("VALIDATION_FAILED", "indicá ?professionalId=");
      reply.send({
        exceptions: await listScheduleExceptions(contexto(request), query.professionalId),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Política de cancelación (AGE-15, HU-091): plazo mínimo y penalidad, general o por servicio. */
  app.post("/v1/scheduling/cancellation-policies", async (request, reply) => {
    try {
      await requirePermission("scheduling.cancellation_policy.write")(
        request as AuthedRequest,
        reply,
      );
      const body = request.body as {
        minimumNoticeHours?: number;
        penalty?: string;
        serviceId?: string;
      };
      if (body?.minimumNoticeHours === undefined || !body?.penalty) {
        throw new DomainError("VALIDATION_FAILED", "minimumNoticeHours y penalty son obligatorios");
      }
      reply.code(201).send(
        await setCancellationPolicy(contexto(request), {
          minimumNoticeHours: body.minimumNoticeHours,
          penaltyMinor: parse(body.penalty, monedaDelTenant(request.headers)).amount,
          ...(body.serviceId ? { serviceId: body.serviceId } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/scheduling/cancellation-policies", async (request, reply) => {
    try {
      await requirePermission("scheduling.cancellation_policy.write")(
        request as AuthedRequest,
        reply,
      );
      reply.send({ policies: await listCancellationPolicies(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/scheduling/cancellation-policies/:id/deactivate", async (request, reply) => {
    try {
      await requirePermission("scheduling.cancellation_policy.write")(
        request as AuthedRequest,
        reply,
      );
      const { id } = request.params as { id: string };
      reply.send(await deactivateCancellationPolicy(contexto(request), id));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
