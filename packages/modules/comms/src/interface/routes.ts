/**
 * Rutas de comunicación.
 */

import { DomainError, type TenantId, toProblem, type UserId } from "@aurea/kernel";
import { type AuthedRequest, requirePermission } from "@aurea/module-iam";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createAutomationRule,
  listAutomationRules,
  setAutomationRuleActive,
} from "../application/automation.ts";
import { conversationThread, handleTwilioInboundMessage } from "../application/inbox.ts";
import {
  type CommsContext,
  changeTemplateStatus,
  createTemplate,
  dispatchDue,
  enqueueMessage,
  handleTwilioStatusCallback,
  listTemplates,
  messageHistory,
  messageTrail,
  scheduleAppointmentReminder,
  updateTemplate,
} from "../application/message.ts";
import { verifyTwilioSignature } from "../application/twilio-signature.ts";
import type { Channel, MessageKind } from "../domain/message.ts";

function contexto(request: FastifyRequest): CommsContext {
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

export async function commsRoutes(app: FastifyInstance): Promise<void> {
  // Twilio manda form-urlencoded, no JSON. El parser queda encapsulado a este plugin (Fastify no
  // lo propaga a otras rutas de la API).
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, cuerpo, done) => {
      try {
        done(null, Object.fromEntries(new URLSearchParams(cuerpo as string)));
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );

  // Webhook de Twilio: lo llama el proveedor con firma, no un usuario con rol — exento en
  // check-authz, igual que el de Mercado Pago.
  app.post("/v1/comms/webhooks/twilio/status", async (request, reply) => {
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const firma = request.headers["x-twilio-signature"];
    const parametros = (request.body ?? {}) as Record<string, string>;
    const url = `${process.env.API_PUBLIC_URL ?? ""}/v1/comms/webhooks/twilio/status`;

    if (
      !authToken ||
      typeof firma !== "string" ||
      !verifyTwilioSignature(authToken, url, parametros, firma)
    ) {
      reply.code(403).send();
      return;
    }

    try {
      await handleTwilioStatusCallback(parametros);
    } catch (error) {
      console.error("error procesando el estado de un mensaje de Twilio", error);
    }
    reply.code(204).send();
  });

  // Mensaje entrante (COM-08, HU-061): mismo esquema de autenticación que el de estado — sin
  // sesión, firma de Twilio verificada en la ruta.
  app.post("/v1/comms/webhooks/twilio/inbound", async (request, reply) => {
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const firma = request.headers["x-twilio-signature"];
    const parametros = (request.body ?? {}) as Record<string, string>;
    const url = `${process.env.API_PUBLIC_URL ?? ""}/v1/comms/webhooks/twilio/inbound`;

    if (
      !authToken ||
      typeof firma !== "string" ||
      !verifyTwilioSignature(authToken, url, parametros, firma)
    ) {
      reply.code(403).send();
      return;
    }

    try {
      await handleTwilioInboundMessage(parametros);
    } catch (error) {
      console.error("error procesando un mensaje entrante de Twilio", error);
    }
    reply.code(204).send();
  });

  app.get("/v1/comms/conversations/:patientId/:channel", async (request, reply) => {
    try {
      const { patientId, channel } = request.params as { patientId: string; channel: Channel };
      reply.send({ thread: await conversationThread(contexto(request), { patientId, channel }) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/conversations/:patientId/:channel/reply", async (request, reply) => {
    try {
      await requirePermission("comms.message.send")(request as AuthedRequest, reply);
      const { patientId, channel } = request.params as { patientId: string; channel: Channel };
      const body = request.body as { body?: string };
      if (!body?.body?.trim()) {
        throw new DomainError("VALIDATION_FAILED", "body es obligatorio");
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply
        .code(201)
        .send(
          await enqueueMessage(
            contexto(request),
            { patientId, channel, body: body.body },
            restrictToOwner,
          ),
        );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/comms/templates", async (request, reply) => {
    try {
      const query = request.query as { includeInactive?: string };
      reply.send({
        templates: await listTemplates(contexto(request), {
          ...(query.includeInactive === "true" ? { includeInactive: true } : {}),
        }),
      });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/templates", async (request, reply) => {
    try {
      await requirePermission("comms.template.write")(request as AuthedRequest, reply);
      const body = request.body as {
        code?: string;
        channel?: Channel;
        kind?: MessageKind;
        subject?: string;
        body?: string;
      };
      if (!body?.code || !body?.channel || !body?.body) {
        throw new DomainError("VALIDATION_FAILED", "code, channel y body son obligatorios");
      }
      reply.code(201).send(
        await createTemplate(contexto(request), {
          code: body.code,
          channel: body.channel,
          ...(body.kind ? { kind: body.kind } : {}),
          ...(body.subject ? { subject: body.subject } : {}),
          body: body.body,
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  /**
   * Edición general de una plantilla (HU-151) o alta/baja si se manda `active` — mismo patrón
   * que `catalog.service/:id` (HU-150) y `scheduling.professionals/:id`: un solo endpoint, el
   * body decide qué caso es.
   */
  app.patch("/v1/comms/templates/:id", async (request, reply) => {
    try {
      await requirePermission("comms.template.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as {
        active?: boolean;
        kind?: MessageKind;
        subject?: string | null;
        body?: string;
      };
      if (typeof body?.active === "boolean") {
        reply.send(await changeTemplateStatus(contexto(request), id, body.active));
        return;
      }
      const { active: _active, ...edicion } = body ?? {};
      if (Object.keys(edicion).length === 0) {
        throw new DomainError("VALIDATION_FAILED", "nada para cambiar");
      }
      reply.send(
        await updateTemplate(contexto(request), {
          templateId: id,
          ...(edicion.kind !== undefined ? { kind: edicion.kind } : {}),
          ...(edicion.subject !== undefined ? { subject: edicion.subject } : {}),
          ...(edicion.body !== undefined ? { body: edicion.body } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/messages", async (request, reply) => {
    try {
      await requirePermission("comms.message.send")(request as AuthedRequest, reply);
      const body = request.body as {
        patientId?: string;
        channel?: Channel;
        templateCode?: string;
        vars?: Record<string, string>;
        kind?: MessageKind;
        to?: string;
        scheduledAt?: string;
      };
      if (!body?.patientId || !body?.channel || !body?.templateCode) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "patientId, channel y templateCode son obligatorios",
        );
      }
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      const resultado = await enqueueMessage(
        contexto(request),
        {
          patientId: body.patientId,
          channel: body.channel,
          templateCode: body.templateCode,
          ...(body.vars ? { vars: body.vars } : {}),
          ...(body.kind ? { kind: body.kind } : {}),
          ...(body.to ? { to: body.to } : {}),
          ...(body.scheduledAt ? { scheduledAt: body.scheduledAt } : {}),
        },
        restrictToOwner,
      );
      reply.code(201).send(resultado);
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/dispatch", async (request, reply) => {
    try {
      await requirePermission("comms.message.send")(request as AuthedRequest, reply);
      const body = request.body as { limit?: number };
      reply.send(await dispatchDue(contexto(request), body?.limit ?? 20));
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/appointments/:id/reminder", async (request, reply) => {
    try {
      await requirePermission("comms.message.send")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { templateCode?: string; hoursBefore?: number };
      const authed = request as AuthedRequest;
      const restrictToOwner = authed.iamEffectiveScope === "cartera" ? authed.iamUserId : undefined;
      reply.code(201).send(
        await scheduleAppointmentReminder(
          contexto(request),
          {
            appointmentId: id,
            ...(body?.templateCode ? { templateCode: body.templateCode } : {}),
            ...(body?.hoursBefore !== undefined ? { hoursBefore: body.hoursBefore } : {}),
          },
          restrictToOwner,
        ),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/comms/patients/:id/messages", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ messages: await messageHistory(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/comms/messages/:id/trail", async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      reply.send({ events: await messageTrail(contexto(request), id) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  /** Automatizaciones por evento (COM-03, HU-092): regla compuesta por evento, condición y acción. */
  app.post("/v1/comms/automation-rules", async (request, reply) => {
    try {
      await requirePermission("comms.automation_rule.write")(request as AuthedRequest, reply);
      const body = request.body as {
        name?: string;
        eventType?: string;
        channel?: Channel;
        templateCode?: string;
        conditionField?: string;
        conditionEquals?: string;
      };
      if (!body?.name || !body?.eventType || !body?.channel || !body?.templateCode) {
        throw new DomainError(
          "VALIDATION_FAILED",
          "name, eventType, channel y templateCode son obligatorios",
        );
      }
      reply.code(201).send(
        await createAutomationRule(contexto(request), {
          name: body.name,
          eventType: body.eventType,
          channel: body.channel,
          templateCode: body.templateCode,
          ...(body.conditionField ? { conditionField: body.conditionField } : {}),
          ...(body.conditionEquals ? { conditionEquals: body.conditionEquals } : {}),
        }),
      );
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.get("/v1/comms/automation-rules", async (request, reply) => {
    try {
      await requirePermission("comms.automation_rule.write")(request as AuthedRequest, reply);
      reply.send({ rules: await listAutomationRules(contexto(request)) });
    } catch (error) {
      fallo(reply, error);
    }
  });

  app.post("/v1/comms/automation-rules/:id/active", async (request, reply) => {
    try {
      await requirePermission("comms.automation_rule.write")(request as AuthedRequest, reply);
      const { id } = request.params as { id: string };
      const body = request.body as { active?: boolean };
      if (typeof body?.active !== "boolean") {
        throw new DomainError("VALIDATION_FAILED", "active debe ser true o false");
      }
      reply.send(await setAutomationRuleActive(contexto(request), id, body.active));
    } catch (error) {
      fallo(reply, error);
    }
  });
}
