/**
 * Casos de uso de comunicación.
 */

import { publishEvent, type Tx, withPlatformTx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { record } from "@aurea/module-audit";
import { assertCanAdd } from "@aurea/module-billing";
import { assertPatientInCartera } from "@aurea/module-crm";
import {
  adjustForQuietHours,
  type Channel,
  type MessageKind,
  nextAttemptAt,
  renderTemplate,
  shouldRetry,
  shouldSend,
} from "../domain/message.ts";
import { getMessagePort } from "./port.ts";

export interface CommsContext {
  tenantId: TenantId;
  userId?: UserId;
}

export async function createTemplate(
  context: CommsContext,
  input: {
    code: string;
    channel: Channel;
    kind?: MessageKind;
    subject?: string;
    body: string;
  },
): Promise<{ templateId: string }> {
  if (!input.code?.trim() || !input.body?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la plantilla necesita código y cuerpo");
  }
  return withTenantTx(context, async (tx) => {
    const id = uuidv7();
    await tx.query(
      `INSERT INTO comms.template (tenant_id, id, code, channel, kind, subject, body, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.code.trim(),
        input.channel,
        input.kind ?? "transactional",
        input.subject ?? null,
        input.body,
        context.userId ?? null,
      ],
    );
    return { templateId: id };
  });
}

export async function listTemplates(
  context: CommsContext,
  options: { includeInactive?: boolean } = {},
) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, code, channel, kind, subject, body, active
         FROM comms.template
        WHERE ($1::boolean OR active)
        ORDER BY code`,
      [options.includeInactive ?? false],
    );
    return rows;
  });
}

/**
 * Edición general de una plantilla (HU-151): `kind`, `subject` y `body` — no `code` ni `channel`,
 * que identifican la plantilla (`enqueueMessage` la busca por esa clave) y no se renombran una vez
 * creada, mismo criterio que `code` en `catalog.updateService` (HU-150). Todos los campos son
 * opcionales — se valida y se pisa solo lo que se manda.
 */
export async function updateTemplate(
  context: CommsContext,
  input: {
    templateId: string;
    kind?: MessageKind;
    subject?: string | null;
    body?: string;
  },
): Promise<{ templateId: string }> {
  if (input.body !== undefined && !input.body.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la plantilla necesita un cuerpo");
  }

  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT kind, subject, body FROM comms.template WHERE id = $1",
      [input.templateId],
    );
    const anterior = rows[0];
    if (!anterior) {
      throw new DomainError("NOT_FOUND", "la plantilla no existe", {
        templateId: input.templateId,
      });
    }

    const nuevo = {
      kind: input.kind ?? anterior.kind,
      subject: input.subject !== undefined ? input.subject : anterior.subject,
      body: input.body !== undefined ? input.body : anterior.body,
    };

    await tx.query(
      `UPDATE comms.template
          SET kind = $2, subject = $3, body = $4, updated_by = $5, updated_at = now(),
              version = version + 1
        WHERE id = $1`,
      [input.templateId, nuevo.kind, nuevo.subject ?? null, nuevo.body, context.userId ?? null],
    );

    await record(tx, context, {
      action: "comms.template.updated",
      entityType: "comms.template",
      entityId: input.templateId,
      detail: {
        before: { kind: anterior.kind, subject: anterior.subject, body: anterior.body },
        after: nuevo,
      },
    });

    return { templateId: input.templateId };
  });
}

/**
 * Da de baja o reactiva una plantilla (HU-151): no la borra, solo deja de ofrecerla — igual
 * criterio que `listTemplates` (filtra por `active` salvo `includeInactive`) y que
 * `catalog.changeServiceStatus`. Una plantilla dada de baja ya no la encuentra `enqueueMessage`
 * (busca `WHERE ... AND active`), así que un mensaje que la referencie falla con `NOT_FOUND` en
 * vez de mandarse con contenido descontinuado.
 */
export async function changeTemplateStatus(
  context: CommsContext,
  templateId: string,
  active: boolean,
): Promise<{ templateId: string; active: boolean }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "UPDATE comms.template SET active = $2, updated_by = $3, updated_at = now(), version = version + 1 WHERE id = $1 RETURNING active",
      [templateId, active, context.userId ?? null],
    );
    if (!rows[0]) {
      throw new DomainError("NOT_FOUND", "la plantilla no existe", { templateId });
    }

    await record(tx, context, {
      action: "comms.template.status.changed",
      entityType: "comms.template",
      entityId: templateId,
      detail: { active },
    });

    return { templateId, active };
  });
}

/**
 * Encola un mensaje.
 *
 * Nunca envía en el momento: resuelve la plantilla (o usa el `body` directo, para una respuesta
 * puntual de un hilo que no tiene por qué tener una plantilla preaprobada detrás — `COM-08`,
 * `HU-061`), verifica consentimiento y horario, y deja el mensaje en cola. Si no corresponde
 * enviarlo, lo guarda como **suprimido con motivo**, que es información valiosa: prueba que el
 * sistema decidió no molestar.
 */
export async function enqueueMessage(
  context: CommsContext,
  input: {
    patientId: string;
    channel: Channel;
    templateCode?: string;
    body?: string;
    subject?: string;
    vars?: Record<string, string>;
    kind?: MessageKind;
    to?: string;
    scheduledAt?: string;
    appointmentId?: string;
  },
  restrictToOwner?: string,
): Promise<{ messageId: string; status: string; reason?: string | undefined }> {
  if (!input.templateCode && !input.body?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "hace falta templateCode o body");
  }
  await assertPatientInCartera(context, input.patientId, restrictToOwner);
  await assertCanAdd(context, "messages_month");
  return withTenantTx(context, async (tx) => {
    let kindElegido: MessageKind;
    let render: { subject?: string; body: string };
    let templateCodeGuardado: string | null;

    if (input.templateCode) {
      const plantilla = await tx.query(
        "SELECT id, channel, kind, subject, body FROM comms.template WHERE code = $1 AND channel = $2 AND active LIMIT 1",
        [input.templateCode, input.channel],
      );
      const fila = plantilla.rows[0];
      if (!fila) {
        throw new DomainError("NOT_FOUND", "no existe la plantilla", {
          code: input.templateCode,
          channel: input.channel,
        });
      }
      kindElegido = (input.kind ?? fila.kind) as MessageKind;
      render = renderTemplate({ subject: fila.subject, body: fila.body }, input.vars ?? {});
      templateCodeGuardado = input.templateCode;
    } else {
      kindElegido = input.kind ?? "transactional";
      render = { body: input.body as string, ...(input.subject ? { subject: input.subject } : {}) };
      templateCodeGuardado = null;
    }

    const paciente = await tx.query("SELECT status, email, phone FROM crm.patient WHERE id = $1", [
      input.patientId,
    ]);
    const persona = paciente.rows[0];
    if (!persona)
      throw new DomainError("NOT_FOUND", "el cliente no existe", { patientId: input.patientId });

    const consentimientos = await tx.query(
      "SELECT kind, granted FROM crm.consent WHERE patient_id = $1",
      [input.patientId],
    );
    const mapa: Record<string, boolean> = {};
    for (const consentimiento of consentimientos.rows) {
      mapa[consentimiento.kind] = consentimiento.granted;
    }

    const decision = shouldSend({
      patientStatus: persona.status,
      consents: mapa,
      kind: kindElegido,
      channel: input.channel,
    });

    const destino =
      input.to ??
      (input.channel === "email" ? (persona.email as string) : (persona.phone as string));

    // HU-056: un rebote duro informado por el proveedor (webhook de entrega) suprime la
    // dirección para siempre — no tiene sentido seguir intentándole a un número o correo que ya
    // sabemos que no llega.
    const suprimida = destino
      ? await tx.query(
          "SELECT 1 FROM comms.suppression WHERE tenant_id = $1 AND channel = $2 AND to_address = $3",
          [context.tenantId, input.channel, destino],
        )
      : { rows: [] };
    const rebotada = (suprimida.rows.length ?? 0) > 0;

    const messageId = uuidv7();

    if (!decision.send || rebotada) {
      const motivo = rebotada
        ? "dirección con rebote duro, no se vuelve a intentar"
        : (decision.reason ?? "sin consentimiento");
      await tx.query(
        `INSERT INTO comms.message
           (tenant_id, id, channel, kind, patient_id, template_code, to_address, subject, body,
            status, suppression_reason, appointment_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'suppressed',$10,$11,$12)`,
        [
          context.tenantId,
          messageId,
          input.channel,
          kindElegido,
          input.patientId,
          templateCodeGuardado,
          destino ?? "",
          render.subject ?? null,
          render.body,
          motivo,
          input.appointmentId ?? null,
          context.userId ?? null,
        ],
      );
      await tx.query(
        `INSERT INTO comms.message_event (tenant_id, message_id, event, detail, created_by)
         VALUES ($1,$2,'suppressed',$3,$4)`,
        [context.tenantId, messageId, motivo, context.userId ?? null],
      );
      return { messageId, status: "suppressed", reason: motivo };
    }

    if (!destino) {
      throw new DomainError("VALIDATION_FAILED", "el cliente no tiene un destino para ese canal", {
        channel: input.channel,
      });
    }

    const programado = adjustForQuietHours(
      input.scheduledAt ? new Date(input.scheduledAt) : new Date(),
      kindElegido,
    );

    await tx.query(
      `INSERT INTO comms.message
         (tenant_id, id, channel, kind, patient_id, template_code, to_address, subject, body,
          status, scheduled_at, appointment_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'queued',$10,$11,$12)`,
      [
        context.tenantId,
        messageId,
        input.channel,
        kindElegido,
        input.patientId,
        templateCodeGuardado,
        destino,
        render.subject ?? null,
        render.body,
        programado.toISOString(),
        input.appointmentId ?? null,
        context.userId ?? null,
      ],
    );

    await tx.query(
      `INSERT INTO comms.message_event (tenant_id, message_id, event, created_by) VALUES ($1,$2,'queued',$3)`,
      [context.tenantId, messageId, context.userId ?? null],
    );

    await publishEvent(
      tx,
      createEvent({
        type: "comms.message.queued",
        tenantId: context.tenantId,
        payload: {
          messageId,
          channel: input.channel,
          kind: kindElegido,
          scheduledAt: programado.toISOString(),
        },
      }),
    );

    return { messageId, status: "queued" };
  });
}

/**
 * Despacha los mensajes en cola cuyo momento llegó.
 * Se llama desde el trabajador; devuelve cuántos se enviaron y cuántos fallaron.
 */
export async function dispatchDue(context: CommsContext, limit = 20) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, channel, to_address, subject, body, attempts
         FROM comms.message
        WHERE status = 'queued' AND scheduled_at <= now()
        ORDER BY scheduled_at
        LIMIT $1
        FOR UPDATE SKIP LOCKED`,
      [limit],
    );

    let enviados = 0;
    let fallidos = 0;

    for (const fila of rows) {
      await tx.query(
        "UPDATE comms.message SET status = 'sending', version = version + 1 WHERE id = $1",
        [fila.id],
      );

      try {
        const resultado = await getMessagePort().send({
          channel: fila.channel,
          to: fila.to_address,
          ...(fila.subject ? { subject: fila.subject } : {}),
          body: fila.body,
        });

        await tx.query(
          `UPDATE comms.message
              SET status = 'sent', sent_at = now(), provider_id = $2, attempts = attempts + 1,
                  updated_at = now(), version = version + 1
            WHERE id = $1`,
          [fila.id, resultado.providerId],
        );
        await tx.query(
          `INSERT INTO comms.message_event (tenant_id, message_id, event) VALUES ($1,$2,'sent')`,
          [context.tenantId, fila.id],
        );
        enviados += 1;
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : String(error);
        const intentos = Number(fila.attempts) + 1;
        const reintentar = shouldRetry(intentos, mensaje);

        if (reintentar) {
          await tx.query(
            `UPDATE comms.message
                SET status = 'queued', attempts = $2, last_error = $3, scheduled_at = $4,
                    updated_at = now(), version = version + 1
              WHERE id = $1`,
            [fila.id, intentos, mensaje, nextAttemptAt(intentos)],
          );
        } else {
          await tx.query(
            `UPDATE comms.message
                SET status = 'failed', attempts = $2, last_error = $3, updated_at = now(), version = version + 1
              WHERE id = $1`,
            [fila.id, intentos, mensaje],
          );
          await tx.query(
            `INSERT INTO comms.message_event (tenant_id, message_id, event, detail) VALUES ($1,$2,'failed',$3)`,
            [context.tenantId, fila.id, mensaje],
          );
        }
        fallidos += 1;
      }
    }

    return { taken: rows.length, sent: enviados, failed: fallidos };
  });
}

/** Programa el recordatorio de un turno. */
export async function scheduleAppointmentReminder(
  context: CommsContext,
  input: { appointmentId: string; templateCode?: string; hoursBefore?: number },
  restrictToOwner?: string,
): Promise<{ messageId: string; status: string }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT a.id, a.starts_at, a.patient_id, p.full_name, p.email, s.name AS service_name
         FROM scheduling.appointment a
         JOIN crm.patient p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         JOIN catalog.service s ON s.tenant_id = a.tenant_id AND s.id = a.service_id
        WHERE a.id = $1`,
      [input.appointmentId],
    );
    const turno = rows[0];
    if (!turno)
      throw new DomainError("NOT_FOUND", "el turno no existe", {
        appointmentId: input.appointmentId,
      });

    const horas = input.hoursBefore ?? 24;
    const cuando = new Date(new Date(turno.starts_at).getTime() - horas * 3600_000);
    const fecha = new Date(turno.starts_at).toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
    });

    return enqueueMessage(
      context,
      {
        patientId: turno.patient_id,
        channel: "email",
        templateCode: input.templateCode ?? "recordatorio-turno",
        vars: {
          nombre: String(turno.full_name).split(" ")[0] ?? "",
          fecha,
          tratamiento: turno.service_name,
        },
        kind: "transactional",
        scheduledAt: cuando.toISOString(),
        appointmentId: input.appointmentId,
      },
      restrictToOwner,
    );
  });
}

/**
 * Cancela los recordatorios que todavía están en cola para un turno.
 * La llama el trabajador cuando el turno se cancela (HU-055); no es destructivo, solo cambia el
 * estado — la bitácora de cada mensaje queda con el evento `cancelled`.
 */
export async function cancelAppointmentReminders(
  context: CommsContext,
  appointmentId: string,
): Promise<{ appointmentId: string; cancelled: number }> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE comms.message
          SET status = 'cancelled', updated_at = now(), version = version + 1
        WHERE appointment_id = $1 AND status = 'queued'
        RETURNING id`,
      [appointmentId],
    );
    for (const fila of rows) {
      await tx.query(
        `INSERT INTO comms.message_event (tenant_id, message_id, event) VALUES ($1,$2,'cancelled')`,
        [context.tenantId, fila.id],
      );
    }
    return { appointmentId, cancelled: rows.length };
  });
}

/** Mensajes creados en un período, de cualquier canal (PLT-09, HU-090). */
export async function countMessagesSent(
  context: CommsContext,
  from: string,
  to: string,
): Promise<number> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT count(*)::int AS n FROM comms.message
        WHERE created_at >= $1::timestamptz AND created_at < ($2::date + 1)`,
      [from, to],
    );
    return rows[0].n;
  });
}

/** Historial de mensajes de un cliente. */
export async function messageHistory(context: CommsContext, patientId: string, limit = 50) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, channel, kind, template_code, status, subject, sent_at, scheduled_at,
              attempts, last_error, suppression_reason, created_at
         FROM comms.message WHERE patient_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [patientId, Math.min(limit, 200)],
    );
    return rows;
  });
}

/** Bitácora de un mensaje. */
export async function messageTrail(context: CommsContext, messageId: string) {
  return withTenantTx(context, async (tx: Tx) => {
    const { rows } = await tx.query(
      "SELECT event, detail, created_at FROM comms.message_event WHERE message_id = $1 ORDER BY created_at",
      [messageId],
    );
    return rows;
  });
}

/** Mensajes con destinatario paciente, para el barrido de retención: candidatos a purgar. */
export async function patientMessages(
  context: CommsContext,
): Promise<{ id: string; patientId: string; lastActivity: string }[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, patient_id, created_at::date::text AS last_activity
         FROM comms.message WHERE patient_id IS NOT NULL`,
    );
    return rows.map((row: { id: string; patient_id: string; last_activity: string }) => ({
      id: row.id,
      patientId: row.patient_id,
      lastActivity: row.last_activity,
    }));
  });
}

/**
 * Purga un mensaje (RET, minimización de datos): a diferencia de un documento, un mensaje no
 * tiene historial legal que conservar, así que acá sí se borra la fila, junto con su bitácora.
 */
export async function purgeMessage(
  context: CommsContext,
  messageId: string,
): Promise<{ messageId: string; purged: true }> {
  return withTenantTx(context, async (tx) => {
    await tx.query("DELETE FROM comms.message_event WHERE message_id = $1", [messageId]);
    const { rowCount } = await tx.query("DELETE FROM comms.message WHERE id = $1", [messageId]);
    if (rowCount === 0) {
      throw new DomainError("NOT_FOUND", "el mensaje no existe", { messageId });
    }
    return { messageId, purged: true as const };
  });
}

const ESTADOS_TWILIO_ENTREGADOS = new Set(["delivered", "read"]);
const ESTADOS_TWILIO_REBOTADOS = new Set(["undelivered", "failed"]);

/**
 * Procesa el aviso de estado de Twilio (HU-055/HU-056, COM-07): resuelve el negocio igual que el
 * webhook de Mercado Pago, buscando por `provider_id` en una transacción de plataforma, porque
 * Twilio no manda ninguna cabecera de tenant.
 *
 * Simplificación anotada como supuesto en `HU-056`: cualquier estado "undelivered" o "failed"
 * posterior al envío se trata como rebote duro y suprime la dirección para siempre — no se
 * distingue por `ErrorCode` (Twilio tiene decenas, y una lista a mano quedaría vieja enseguida).
 * Una supresión de más la deshace quien la mire; reintentar para siempre a una dirección muerta
 * es el error que sale más caro.
 */
export async function handleTwilioStatusCallback(payload: {
  MessageSid?: string;
  MessageStatus?: string;
}): Promise<void> {
  const { MessageSid: providerId, MessageStatus: estado } = payload;
  if (!providerId || !estado) return;

  const mensaje = await withPlatformTx(async (tx) => {
    const { rows } = await tx.query(
      "SELECT tenant_id, id, channel, to_address FROM comms.message WHERE provider_id = $1",
      [providerId],
    );
    return rows[0] ?? null;
  });
  if (!mensaje) return; // no es un mensaje nuestro

  const tenantId = mensaje.tenant_id as TenantId;

  if (ESTADOS_TWILIO_ENTREGADOS.has(estado)) {
    await withTenantTx({ tenantId }, async (tx) => {
      await tx.query(
        `UPDATE comms.message SET status = 'delivered', updated_at = now(), version = version + 1
          WHERE id = $1 AND status = 'sent'`,
        [mensaje.id],
      );
      await tx.query(
        `INSERT INTO comms.message_event (tenant_id, message_id, event) VALUES ($1,$2,'delivered')`,
        [tenantId, mensaje.id],
      );
    });
    return;
  }

  if (ESTADOS_TWILIO_REBOTADOS.has(estado)) {
    await withTenantTx({ tenantId }, async (tx) => {
      await tx.query(
        `UPDATE comms.message SET status = 'bounced', updated_at = now(), version = version + 1
          WHERE id = $1 AND status IN ('sent', 'sending')`,
        [mensaje.id],
      );
      await tx.query(
        `INSERT INTO comms.message_event (tenant_id, message_id, event, detail) VALUES ($1,$2,'bounced',$3)`,
        [tenantId, mensaje.id, estado],
      );
      await tx.query(
        `INSERT INTO comms.suppression (tenant_id, channel, to_address, reason)
         VALUES ($1,$2,$3,'rebote informado por el proveedor')
         ON CONFLICT (tenant_id, channel, to_address) DO NOTHING`,
        [tenantId, mensaje.channel, mensaje.to_address],
      );
    });
  }
  // otros estados (queued, sending, sent): ya los refleja dispatchDue, no hay nada que actualizar
}
