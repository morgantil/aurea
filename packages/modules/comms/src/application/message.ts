/**
 * Casos de uso de comunicación.
 */

import { publishEvent, type Tx, withTenantTx } from "@aurea/db";
import { createEvent, DomainError, type TenantId, type UserId, uuidv7 } from "@aurea/kernel";
import { assertCanAdd } from "@aurea/module-billing";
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

export async function listTemplates(context: CommsContext) {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      "SELECT id, code, channel, kind, subject, body, active FROM comms.template WHERE active ORDER BY code",
    );
    return rows;
  });
}

/**
 * Encola un mensaje.
 *
 * Nunca envía en el momento: resuelve la plantilla, verifica consentimiento y horario, y deja el
 * mensaje en cola. Si no corresponde enviarlo, lo guarda como **suprimido con motivo**, que es
 * información valiosa: prueba que el sistema decidió no molestar.
 */
export async function enqueueMessage(
  context: CommsContext,
  input: {
    patientId: string;
    channel: Channel;
    templateCode: string;
    vars?: Record<string, string>;
    kind?: MessageKind;
    to?: string;
    scheduledAt?: string;
    appointmentId?: string;
  },
): Promise<{ messageId: string; status: string; reason?: string | undefined }> {
  await assertCanAdd(context, "messages_month");
  return withTenantTx(context, async (tx) => {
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

    const kindElegido = (input.kind ?? fila.kind) as MessageKind;
    const render = renderTemplate({ subject: fila.subject, body: fila.body }, input.vars ?? {});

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

    const messageId = uuidv7();

    if (!decision.send) {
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
          input.templateCode,
          destino ?? "",
          render.subject ?? null,
          render.body,
          decision.reason ?? "sin consentimiento",
          input.appointmentId ?? null,
          context.userId ?? null,
        ],
      );
      await tx.query(
        `INSERT INTO comms.message_event (tenant_id, message_id, event, detail, created_by)
         VALUES ($1,$2,'suppressed',$3,$4)`,
        [context.tenantId, messageId, decision.reason ?? null, context.userId ?? null],
      );
      return { messageId, status: "suppressed", reason: decision.reason };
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
        input.templateCode,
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

    return enqueueMessage(context, {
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
    });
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
