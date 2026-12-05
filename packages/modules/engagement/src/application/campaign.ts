/**
 * Casos de uso de campañas (RET-05).
 *
 * El envío real no se reimplementa: cada destinatario pasa por `enqueueMessage` de `comms`, la
 * misma puerta que usa un recordatorio de turno o una respuesta de la bandeja — así que hereda
 * gratis el consentimiento, la supresión y el horario, sin repetir esa lógica acá.
 */
import { withTenantTx } from "@aurea/db";
import { DomainError, uuidv7 } from "@aurea/kernel";
import { enqueueMessage } from "@aurea/module-comms";
import {
  assertChannel,
  assertName,
  assertSendable,
  type CampaignStatus,
} from "../domain/campaign.ts";
import type { EngagementContext } from "./segment.ts";
import { segmentPatientIds } from "./segment.ts";

export interface CreateCampaignInput {
  name: string;
  segmentId: string;
  channel: string;
  templateCode: string;
  scheduledAt?: string;
}

export async function createCampaign(
  context: EngagementContext,
  input: CreateCampaignInput,
): Promise<{ campaignId: string }> {
  assertName(input.name);
  assertChannel(input.channel);
  if (!input.templateCode?.trim()) {
    throw new DomainError("VALIDATION_FAILED", "la campaña necesita una plantilla");
  }

  return withTenantTx(context, async (tx) => {
    const segmento = await tx.query("SELECT 1 FROM engagement.segment WHERE id = $1 AND active", [
      input.segmentId,
    ]);
    if (!segmento.rows[0]) {
      throw new DomainError("NOT_FOUND", "el segmento no existe o está inactivo", {
        segmentId: input.segmentId,
      });
    }

    const plantilla = await tx.query(
      "SELECT 1 FROM comms.template WHERE code = $1 AND channel = $2 AND active",
      [input.templateCode, input.channel],
    );
    if (!plantilla.rows[0]) {
      throw new DomainError("NOT_FOUND", "no existe esa plantilla para ese canal", {
        templateCode: input.templateCode,
        channel: input.channel,
      });
    }

    const id = uuidv7();
    await tx.query(
      `INSERT INTO engagement.campaign
         (tenant_id, id, name, segment_id, channel, template_code, scheduled_at, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        context.tenantId,
        id,
        input.name.trim(),
        input.segmentId,
        input.channel,
        input.templateCode.trim(),
        input.scheduledAt ?? null,
        context.userId ?? null,
      ],
    );
    return { campaignId: id };
  });
}

export interface CampaignSummary {
  id: string;
  name: string;
  segmentId: string;
  channel: string;
  templateCode: string;
  scheduledAt: string | null;
  status: CampaignStatus;
  launchedAt: string | null;
}

export async function listCampaigns(context: EngagementContext): Promise<CampaignSummary[]> {
  return withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, name, segment_id, channel, template_code, scheduled_at, status, launched_at
         FROM engagement.campaign ORDER BY created_at DESC`,
    );
    return rows.map((r: Record<string, unknown>) => ({
      id: r.id as string,
      name: r.name as string,
      segmentId: r.segment_id as string,
      channel: r.channel as string,
      templateCode: r.template_code as string,
      scheduledAt: r.scheduled_at ? new Date(r.scheduled_at as string).toISOString() : null,
      status: r.status as CampaignStatus,
      launchedAt: r.launched_at ? new Date(r.launched_at as string).toISOString() : null,
    }));
  });
}

/**
 * Lanza la campaña: fija la lista de destinatarios al segmento tal como está ahora (no sigue
 * creciendo después) y encola un mensaje por cada uno. Un destinatario que falla al encolar
 * (p. ej. la cuota de mensajes del mes se agotó a mitad de camino) no frena a los demás.
 */
export async function sendCampaign(
  context: EngagementContext,
  campaignId: string,
): Promise<{ campaignId: string; recipients: number; failed: number }> {
  const campania = await withTenantTx(context, async (tx) => {
    const { rows } = await tx.query(
      `UPDATE engagement.campaign SET status = 'sending', version = version + 1
        WHERE id = $1 AND status = 'draft'
        RETURNING id, segment_id, channel, template_code, scheduled_at, status`,
      [campaignId],
    );
    if (rows[0]) return rows[0];

    const existente = await tx.query("SELECT status FROM engagement.campaign WHERE id = $1", [
      campaignId,
    ]);
    if (!existente.rows[0]) {
      throw new DomainError("NOT_FOUND", "la campaña no existe", { campaignId });
    }
    assertSendable(existente.rows[0].status as CampaignStatus);
    throw new DomainError("CONFLICT", "no se pudo marcar la campaña como enviándose");
  });

  const destinatarios = await segmentPatientIds(context, campania.segment_id as string);

  let enviados = 0;
  let fallidos = 0;
  for (const destinatario of destinatarios) {
    try {
      const resultado = await enqueueMessage(context, {
        patientId: destinatario.patientId,
        channel: campania.channel as "email" | "sms" | "whatsapp",
        templateCode: campania.template_code as string,
        vars: { nombre: destinatario.fullName.split(" ")[0] ?? "" },
        ...(campania.scheduled_at
          ? { scheduledAt: new Date(campania.scheduled_at as string).toISOString() }
          : {}),
      });
      await withTenantTx(context, async (tx) => {
        await tx.query(
          `INSERT INTO engagement.campaign_recipient (tenant_id, id, campaign_id, patient_id, message_id)
           VALUES ($1,$2,$3,$4,$5)`,
          [context.tenantId, uuidv7(), campaignId, destinatario.patientId, resultado.messageId],
        );
      });
      enviados += 1;
    } catch {
      fallidos += 1;
    }
  }

  await withTenantTx(context, async (tx) => {
    await tx.query(
      `UPDATE engagement.campaign SET status = 'sent', launched_at = now(), updated_at = now(),
              version = version + 1
        WHERE id = $1`,
      [campaignId],
    );
  });

  return { campaignId, recipients: enviados, failed: fallidos };
}

export interface CampaignMetrics {
  campaignId: string;
  recipients: number;
  byStatus: Record<string, number>;
  responses: number;
}

/** Nunca un contador aparte: siempre una consulta contra los mensajes reales que generó. */
export async function campaignMetrics(
  context: EngagementContext,
  campaignId: string,
): Promise<CampaignMetrics> {
  return withTenantTx(context, async (tx) => {
    const campania = await tx.query(
      "SELECT id, launched_at FROM engagement.campaign WHERE id = $1",
      [campaignId],
    );
    const fila = campania.rows[0];
    if (!fila) throw new DomainError("NOT_FOUND", "la campaña no existe", { campaignId });

    const { rows: porEstado } = await tx.query(
      `SELECT m.status, count(*)::int AS n
         FROM engagement.campaign_recipient cr
         JOIN comms.message m ON m.id = cr.message_id
        WHERE cr.campaign_id = $1
        GROUP BY m.status`,
      [campaignId],
    );
    const byStatus: Record<string, number> = {};
    let recipients = 0;
    for (const fila2 of porEstado) {
      byStatus[fila2.status as string] = fila2.n as number;
      recipients += fila2.n as number;
    }

    const { rows: respuestas } = await tx.query(
      `SELECT count(DISTINCT cr.patient_id)::int AS n
         FROM engagement.campaign_recipient cr
         JOIN comms.inbound_message im ON im.patient_id = cr.patient_id
        WHERE cr.campaign_id = $1 AND im.received_at >= COALESCE($2, '-infinity'::timestamptz)`,
      [campaignId, fila.launched_at],
    );

    return { campaignId, recipients, byStatus, responses: respuestas[0].n as number };
  });
}
